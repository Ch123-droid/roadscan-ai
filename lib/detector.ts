// Pipeline d'inférence client ONNX Runtime Web :
// Letterbox 640x640 -> Normalisation [0,1] NCHW -> YOLOv8s (best.onnx) -> Décodage [1, 9, 8400] -> NMS (+ SAHI Multi-échelle)

export type RoadClass = {
  index: number;
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  weight: number;
  severity: "Faible" | "Modérée" | "Élevée" | "Critique";
};

// Ordre EXACT issu des métadonnées de public/models/best.onnx :
// {0: 'D10', 1: 'D00', 2: 'D20', 3: 'D44', 4: 'D40'}
export const CLASSES: RoadClass[] = [
  {
    index: 0,
    id: "D10",
    label: "Fissure transversale",
    shortLabel: "Transversale",
    description: "Fissure perpendiculaire à l'axe de la chaussée, souvent liée aux cycles thermiques.",
    color: "#a78bfa",
    weight: 1.2,
    severity: "Modérée",
  },
  {
    index: 1,
    id: "D00",
    label: "Fissure longitudinale",
    shortLabel: "Longitudinale",
    description: "Fissure parallèle à l'axe de la route, souvent en trace de roue ou joint d'enrobé.",
    color: "#38bdf8",
    weight: 1.0,
    severity: "Faible",
  },
  {
    index: 2,
    id: "D20",
    label: "Faïençage (crocodile)",
    shortLabel: "Faïençage",
    description: "Réseau maillé de fissures interconnectées traduisant une fatigue structurelle.",
    color: "#fbbf24",
    weight: 2.0,
    severity: "Élevée",
  },
  {
    index: 3,
    id: "D44",
    label: "Passage piéton usé",
    shortLabel: "Marquage usé",
    description: "Dégradation ou effacement du marquage horizontal (passage piéton / bande blanche).",
    color: "#34d399",
    weight: 1.4,
    severity: "Modérée",
  },
  {
    index: 4,
    id: "D40",
    label: "Nid-de-poule",
    shortLabel: "Nid-de-poule",
    description: "Cavité localisée dans la couche de roulement présentant un risque direct pour la sécurité.",
    color: "#f43f5e",
    weight: 3.0,
    severity: "Critique",
  },
];

export const CLASS_BY_ID: Record<string, RoadClass> = Object.fromEntries(
  CLASSES.map((c) => [c.id, c])
);

export type Det = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  cls: number;
  areaRatio: number;
};

export type DetectResult = {
  detections: Det[];
  rawCandidates: Det[];
  inferenceMs: number;
  preprocessMs: number;
  width: number;
  height: number;
  usedSahi?: boolean;
};

const MODEL_INPUT_SIZE = 640; // imgsz de l'entraînement YOLOv8s
const MIN_RAW_SCORE = 0.08; // Seuil plancher conservé en mémoire pour filtrage instantané des sliders
let sessionPromise: Promise<any> | null = null;
let sessionInstance: any = null;
let ortModule: any = null;

export type ModelStatus = "idle" | "loading" | "ready" | "error";

export function isModelReady(): boolean {
  return Boolean(sessionInstance);
}

export async function loadModel(onStatus?: (s: ModelStatus) => void): Promise<void> {
  if (sessionInstance) {
    onStatus?.("ready");
    return;
  }
  if (!sessionPromise) {
    onStatus?.("loading");
    sessionPromise = (async () => {
      try {
        ortModule = await import("onnxruntime-web");
        ortModule.env.wasm.wasmPaths =
          "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
        ortModule.env.wasm.numThreads = 1;
        sessionInstance = await ortModule.InferenceSession.create(
          "/models/best.onnx",
          {
            executionProviders: ["wasm"],
            graphOptimizationLevel: "all",
          }
        );
        onStatus?.("ready");
        return sessionInstance;
      } catch (err) {
        sessionPromise = null;
        onStatus?.("error");
        throw err;
      }
    })();
  }
  await sessionPromise;
  onStatus?.("ready");
}

const iou = (a: Det, b: Det): number => {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter + 1e-9);
};

export function applyNms(detections: Det[], conf: number, nmsT: number): Det[] {
  const filtered = detections.filter((d) => d.score >= conf).sort((a, b) => b.score - a.score);
  const keep: Det[] = [];
  for (const cand of filtered) {
    if (!keep.some((k) => k.cls === cand.cls && iou(k, cand) > nmsT)) {
      keep.push(cand);
    }
  }
  return keep;
}

function getSourceDimensions(
  src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
): { width: number; height: number } {
  if (src instanceof HTMLImageElement) {
    return { width: src.naturalWidth, height: src.naturalHeight };
  }
  if (src instanceof HTMLVideoElement) {
    return { width: src.videoWidth, height: src.videoHeight };
  }
  return { width: src.width, height: src.height };
}

let reusableLetterboxCanvas: HTMLCanvasElement | null = null;

async function runSinglePass(
  src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  fullWidth: number,
  fullHeight: number,
  minScore: number,
  tag: string
): Promise<{ candidates: Det[]; preprocessMs: number; inferenceMs: number }> {
  const t0 = performance.now();
  if (!reusableLetterboxCanvas) {
    reusableLetterboxCanvas = document.createElement("canvas");
    reusableLetterboxCanvas.width = MODEL_INPUT_SIZE;
    reusableLetterboxCanvas.height = MODEL_INPUT_SIZE;
  }
  const ctx = reusableLetterboxCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#727272";
  ctx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);

  const ratio = Math.min(MODEL_INPUT_SIZE / sw, MODEL_INPUT_SIZE / sh);
  const dx = (MODEL_INPUT_SIZE - sw * ratio) / 2;
  const dy = (MODEL_INPUT_SIZE - sh * ratio) / 2;
  ctx.drawImage(src, sx, sy, sw, sh, dx, dy, sw * ratio, sh * ratio);

  const pixels = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data;
  const planeSize = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
  const inputTensorData = new Float32Array(3 * planeSize);
  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    inputTensorData[i] = pixels[p] / 255;
    inputTensorData[planeSize + i] = pixels[p + 1] / 255;
    inputTensorData[2 * planeSize + i] = pixels[p + 2] / 255;
  }
  const t1 = performance.now();

  const out = await sessionInstance.run({
    [sessionInstance.inputNames[0]]: new ortModule.Tensor(
      "float32",
      inputTensorData,
      [1, 3, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE]
    ),
  });
  const t2 = performance.now();

  const output = out[sessionInstance.outputNames[0]];
  const [, attrs, numBoxes] = output.dims as [number, number, number];
  const data = output.data as Float32Array;

  const candidates: Det[] = [];
  const fullArea = fullWidth * fullHeight;
  for (let i = 0; i < numBoxes; i++) {
    let bestScore = 0;
    let bestCls = 0;
    for (let k = 4; k < attrs; k++) {
      const s = data[k * numBoxes + i];
      if (s > bestScore) {
        bestScore = s;
        bestCls = k - 4;
      }
    }
    if (bestScore < minScore) continue;

    const w = Math.max(1, data[2 * numBoxes + i] / ratio);
    const h = Math.max(1, data[3 * numBoxes + i] / ratio);
    const localX = (data[i] - dx) / ratio - w / 2;
    const localY = (data[numBoxes + i] - dy) / ratio - h / 2;

    const x = Math.max(0, Math.min(fullWidth - 1, sx + localX));
    const y = Math.max(0, Math.min(fullHeight - 1, sy + localY));
    const clippedW = Math.min(w, fullWidth - x);
    const clippedH = Math.min(h, fullHeight - y);

    candidates.push({
      id: `det-${tag}-${i}-${bestCls}`,
      x,
      y,
      w: clippedW,
      h: clippedH,
      score: bestScore,
      cls: bestCls,
      areaRatio: (clippedW * clippedH) / fullArea,
    });
  }

  return {
    candidates,
    preprocessMs: Math.round(t1 - t0),
    inferenceMs: Math.round(t2 - t1),
  };
}

export async function detect(
  src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  conf = 0.25,
  nmsT = 0.45,
  captureRawFloor = false
): Promise<DetectResult> {
  await loadModel();
  const { width, height } = getSourceDimensions(src);
  if (!width || !height) {
    return { detections: [], rawCandidates: [], inferenceMs: 0, preprocessMs: 0, width: 0, height: 0 };
  }

  const floor = captureRawFloor ? Math.min(conf, MIN_RAW_SCORE) : conf;
  const pass = await runSinglePass(src, 0, 0, width, height, width, height, floor, "full");
  const rawCandidates = applyNms(pass.candidates, floor, nmsT);
  const detections = applyNms(rawCandidates, conf, nmsT);

  return {
    detections,
    rawCandidates,
    preprocessMs: pass.preprocessMs,
    inferenceMs: pass.inferenceMs,
    width,
    height,
    usedSahi: false,
  };
}

// Inférence SAHI (Slicing Aided Hyper Inference) : vue globale + grille 2x2 de tuiles chevauchantes
// Permet de détecter des fissures/nids-de-poule sur des images hautes résolutions, portraits ou plans larges.
export async function detectMultiScale(
  src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  conf = 0.25,
  nmsT = 0.45,
  onProgress?: (done: number, total: number) => void,
  initialFullPass?: DetectResult
): Promise<DetectResult> {
  await loadModel();
  const { width, height } = getSourceDimensions(src);
  if (!width || !height) {
    return { detections: [], rawCandidates: [], inferenceMs: 0, preprocessMs: 0, width: 0, height: 0, usedSahi: true };
  }

  const floor = Math.min(conf, MIN_RAW_SCORE);
  const tw = Math.round(width * 0.6);
  const th = Math.round(height * 0.6);
  const ox = Math.round(width * 0.4);
  const oy = Math.round(height * 0.4);

  const tiles = [
    { tag: "tl", sx: 0, sy: 0, sw: tw, sh: th },
    { tag: "tr", sx: ox, sy: 0, sw: width - ox, sh: th },
    { tag: "bl", sx: 0, sy: oy, sw: tw, sh: height - oy },
    { tag: "br", sx: ox, sy: oy, sw: width - ox, sh: height - oy },
  ];

  const totalSteps = initialFullPass ? tiles.length : tiles.length + 1;
  let stepDone = 0;

  let allCandidates: Det[] = [];
  let totalPre = 0;
  let totalInf = 0;

  if (initialFullPass) {
    allCandidates = [...initialFullPass.rawCandidates];
    totalPre += initialFullPass.preprocessMs;
    totalInf += initialFullPass.inferenceMs;
  } else {
    const full = await runSinglePass(src, 0, 0, width, height, width, height, floor, "full");
    allCandidates.push(...full.candidates);
    totalPre += full.preprocessMs;
    totalInf += full.inferenceMs;
    stepDone += 1;
    onProgress?.(stepDone, totalSteps);
  }

  for (const t of tiles) {
    const res = await runSinglePass(src, t.sx, t.sy, t.sw, t.sh, width, height, floor, t.tag);
    allCandidates.push(...res.candidates);
    totalPre += res.preprocessMs;
    totalInf += res.inferenceMs;
    stepDone += 1;
    onProgress?.(stepDone, totalSteps);
  }

  const rawCandidates = applyNms(allCandidates, floor, nmsT);
  const detections = applyNms(rawCandidates, conf, nmsT);

  return {
    detections,
    rawCandidates,
    preprocessMs: totalPre,
    inferenceMs: totalInf,
    width,
    height,
    usedSahi: true,
  };
}

export function drawDetectionsOnCanvas(
  canvas: HTMLCanvasElement,
  src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  detections: Det[],
  options?: {
    showBoxes?: boolean;
    activeClassIds?: Set<string>;
    highlightedId?: string | null;
  }
) {
  const { width, height } = getSourceDimensions(src);
  if (!width || !height) return;
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, width, height);
  g.drawImage(src, 0, 0, width, height);

  if (options?.showBoxes === false) return;

  const baseLw = Math.max(2, Math.round(Math.max(width, height) / 260));
  const fontSize = Math.max(12, Math.round(baseLw * 5.2));
  g.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

  for (const d of detections) {
    const cls = CLASSES[d.cls];
    if (!cls) continue;
    if (options?.activeClassIds && !options.activeClassIds.has(cls.id)) continue;

    const isHighlighted = options?.highlightedId === d.id;
    const isDimmed = Boolean(options?.highlightedId && !isHighlighted);

    g.save();
    g.globalAlpha = isDimmed ? 0.35 : 1;

    g.fillStyle = `${cls.color}${isHighlighted ? "38" : "18"}`;
    g.fillRect(d.x, d.y, d.w, d.h);

    g.lineWidth = isHighlighted ? baseLw * 1.8 : baseLw;
    g.strokeStyle = cls.color;
    g.strokeRect(d.x, d.y, d.w, d.h);

    const labelText = `${cls.id} · ${(d.score * 100).toFixed(0)}%`;
    const textWidth = g.measureText(labelText).width;
    const padX = Math.max(6, Math.round(fontSize * 0.45));
    const pillH = Math.round(fontSize * 1.45);
    const pillW = textWidth + padX * 2;
    const pillY = d.y - pillH >= 0 ? d.y - pillH : d.y;
    const pillX = Math.max(0, Math.min(width - pillW, d.x));

    g.fillStyle = cls.color;
    g.fillRect(pillX, pillY, pillW, pillH);

    g.fillStyle = "#05080f";
    g.textBaseline = "middle";
    g.fillText(labelText, pillX + padX, pillY + pillH / 2 + 1);
    g.restore();
  }
}
