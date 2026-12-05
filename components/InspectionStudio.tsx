"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CLASSES,
  Det,
  applyNms,
  detect,
  detectMultiScale,
  drawDetectionsOnCanvas,
} from "@/lib/detector";
import type { DiagnosticReport, InspectionRecord } from "@/lib/types";

type StudioMode = "single" | "batch" | "video" | "camera";

type SampleItem = {
  id: string;
  title: string;
  subtitle: string;
  src: string;
};

const SAMPLES: SampleItem[] = [
  {
    id: "pothole",
    title: "Nid-de-poule urbain",
    subtitle: "Dégradation sévère · D40 / D20",
    src: "/samples/pothole.jpg",
  },
  {
    id: "cracks",
    title: "Faïençage & Fissures",
    subtitle: "Fatigue structurelle · D20 / D10",
    src: "/samples/cracks.jpg",
  },
  {
    id: "crosswalk",
    title: "Passage piéton usé",
    subtitle: "Marquage & fissures · D44",
    src: "/samples/crosswalk.jpg",
  },
];

type BatchItem = {
  id: string;
  name: string;
  fileUrl: string;
  width: number;
  height: number;
  dets: Det[];
  inferenceMs: number;
  report: DiagnosticReport;
};

type VideoFrameResult = {
  timeSec: number;
  dets: Det[];
  counts: Record<string, number>;
  score: number;
  thumbnail: string;
};

type Props = {
  onAddHistory: (record: InspectionRecord) => void;
};

function makeThumbnail(src: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement): string {
  try {
    const c = document.createElement("canvas");
    const w =
      src instanceof HTMLImageElement
        ? src.naturalWidth
        : src instanceof HTMLVideoElement
          ? src.videoWidth
          : src.width;
    const h =
      src instanceof HTMLImageElement
        ? src.naturalHeight
        : src instanceof HTMLVideoElement
          ? src.videoHeight
          : src.height;
    if (!w || !h) return "";
    const tw = 180;
    const th = Math.max(1, Math.round((h / w) * tw));
    c.width = tw;
    c.height = th;
    c.getContext("2d")?.drawImage(src, 0, 0, tw, th);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  }
}

async function analyzeOnServer(dets: Det[], width: number, height: number): Promise<DiagnosticReport> {
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dets, width, height }),
  });
  if (!res.ok) {
    throw new Error(`Erreur API (${res.status})`);
  }
  return res.json();
}

export default function InspectionStudio({ onAddHistory }: Props) {
  const [mode, setMode] = useState<StudioMode>("single");

  // Paramètres IA partagés
  const [conf, setConf] = useState(0.22);
  const [nmsT, setNmsT] = useState(0.45);
  const [useSahi, setUseSahi] = useState(false);
  const [showBoxes, setShowBoxes] = useState(true);
  const [activeClasses, setActiveClasses] = useState<Set<string>>(() => new Set(CLASSES.map((c) => c.id)));

  // Mode Image unique
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [imgName, setImgName] = useState<string>("");
  const [sourceType, setSourceType] = useState<"image" | "sample">("image");
  const [rawCandidates, setRawCandidates] = useState<Det[]>([]);
  const [dets, setDets] = useState<Det[]>([]);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [inferenceMs, setInferenceMs] = useState<number | null>(null);
  const [usedSahi, setUsedSahi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("Inférence YOLOv8s ONNX en cours…");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Mode Lot (Batch)
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchResults, setBatchResults] = useState<BatchItem[]>([]);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<BatchItem | null>(null);
  const batchCanvasRef = useRef<HTMLCanvasElement>(null);

  // Mode Vidéo
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string>("");
  const [videoFps, setVideoFps] = useState<number>(1);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState<{ done: number; total: number } | null>(null);
  const [videoFrames, setVideoFrames] = useState<VideoFrameResult[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Mode Caméra Live
  const [camActive, setCamActive] = useState(false);
  const [camFps, setCamFps] = useState<number>(0);
  const [camLatency, setCamLatency] = useState<number>(0);
  const [camDetsCount, setCamDetsCount] = useState<number>(0);
  const [camError, setCamError] = useState<string | null>(null);
  const camVideoRef = useRef<HTMLVideoElement>(null);
  const camCanvasRef = useRef<HTMLCanvasElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const camLoopRef = useRef<boolean>(false);

  // Redessin canvas image unique dès qu'une option visuelle change
  useEffect(() => {
    if (!img || !canvasRef.current) return;
    drawDetectionsOnCanvas(canvasRef.current, img, dets, {
      showBoxes,
      activeClassIds: activeClasses,
      highlightedId,
    });
  }, [img, dets, showBoxes, activeClasses, highlightedId]);

  // Filtrage instantané en mémoire quand le curseur conf ou nmsT change (sans relancer ONNX)
  useEffect(() => {
    if (!img || !report || rawCandidates.length === 0) return;
    const filtered = applyNms(rawCandidates, conf, nmsT);
    setDets(filtered);
    const timer = setTimeout(() => {
      analyzeOnServer(filtered, img.naturalWidth, img.naturalHeight)
        .then(setReport)
        .catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conf, nmsT]);

  // Redessin canvas lot sélectionné
  useEffect(() => {
    if (!selectedBatch || !batchCanvasRef.current) return;
    const im = new Image();
    im.onload = () => {
      if (batchCanvasRef.current) {
        drawDetectionsOnCanvas(batchCanvasRef.current, im, selectedBatch.dets, {
          showBoxes,
          activeClassIds: activeClasses,
        });
      }
    };
    im.src = selectedBatch.fileUrl;
  }, [selectedBatch, showBoxes, activeClasses]);

  const runImageAnalysis = useCallback(
    async (
      imageEl: HTMLImageElement,
      label: string,
      srcKind: "image" | "sample",
      forceSahi?: boolean
    ) => {
      setBusy(true);
      setErrorMsg(null);
      setHighlightedId(null);
      const sahiRequested = forceSahi ?? useSahi;

      try {
        let res;
        if (sahiRequested) {
          setBusyText("Scan multi-échelle SAHI (vue globale + 4 tuiles)…");
          res = await detectMultiScale(imageEl, conf, nmsT, (d, t) =>
            setBusyText(`Scan multi-échelle SAHI (${d}/${t})…`)
          );
        } else {
          setBusyText("Inférence YOLOv8s ONNX en cours…");
          res = await detect(imageEl, conf, nmsT, true);

          // Auto-SAHI intelligent si 0 détection sur l'image complète
          if (res.detections.length === 0) {
            setBusyText("0 détection globale → scan zoomé multi-tuiles SAHI…");
            res = await detectMultiScale(
              imageEl,
              conf,
              nmsT,
              (d, t) => setBusyText(`Scan multi-tuiles SAHI (${d}/${t})…`),
              res
            );
          }
        }

        setRawCandidates(res.rawCandidates);
        setDets(res.detections);
        setInferenceMs(res.inferenceMs);
        setUsedSahi(Boolean(res.usedSahi));

        const rep = await analyzeOnServer(res.detections, res.width, res.height);
        setReport(rep);
        onAddHistory({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: label,
          sourceType: srcKind,
          width: res.width,
          height: res.height,
          confThreshold: conf,
          nmsThreshold: nmsT,
          inferenceMs: res.inferenceMs,
          thumbnail: makeThumbnail(imageEl),
          report: rep,
        });
      } catch (e: any) {
        setErrorMsg(e?.message || "Erreur lors de l'inférence ONNX.");
      } finally {
        setBusy(false);
      }
    },
    [conf, nmsT, useSahi, onAddHistory]
  );

  const loadImageUrl = useCallback(
    (url: string, name: string, srcKind: "image" | "sample", autoRun = false) => {
      setErrorMsg(null);
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        setImg(im);
        setImgName(name);
        setSourceType(srcKind);
        setRawCandidates([]);
        setDets([]);
        setReport(null);
        setInferenceMs(null);
        setUsedSahi(false);
        setHighlightedId(null);
        if (autoRun) {
          runImageAnalysis(im, name, srcKind);
        }
      };
      im.onerror = () => setErrorMsg("Impossible de décoder cette image.");
      im.src = url;
    },
    [runImageAnalysis]
  );

  const handleFile = useCallback(
    (file?: File) => {
      if (!file || !file.type.startsWith("image/")) return;
      const url = URL.createObjectURL(file);
      loadImageUrl(url, file.name, "image", true);
    },
    [loadImageUrl]
  );

  // Support Ctrl+V (coller une capture d'écran)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (mode !== "single") return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of Array.from(items)) {
        if (it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) handleFile(f);
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [mode, handleFile]);

  const toggleClass = (id: string) => {
    setActiveClasses((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Exports (Image annotée, JSON, PDF/Impression)
  const downloadAnnotatedPng = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `roadscan-${(imgName || "inspection").replace(/\.[^.]+$/, "")}-annote.png`;
      a.click();
    }, "image/png");
  };

  const downloadJsonReport = () => {
    if (!report) return;
    const payload = {
      application: "RoadScan AI",
      model: "YOLOv8s (ONNX Runtime Web)",
      usedSahi,
      image: imgName,
      dimensions: img ? { width: img.naturalWidth, height: img.naturalHeight } : null,
      thresholds: { confidence: conf, nmsIou: nmsT },
      inferenceMs,
      report,
      detections: dets.map((d) => ({
        classId: CLASSES[d.cls]?.id,
        label: CLASSES[d.cls]?.label,
        confidence: +d.score.toFixed(4),
        bboxPx: { x: Math.round(d.x), y: Math.round(d.y), w: Math.round(d.w), h: Math.round(d.h) },
        areaPct: +(d.areaRatio * 100).toFixed(3),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `roadscan-rapport-${Date.now()}.json`;
    a.click();
  };

  // === MODE LOT (BATCH) ===
  const runBatch = async () => {
    if (!batchFiles.length) return;
    setBatchResults([]);
    setSelectedBatch(null);
    setBatchProgress({ done: 0, total: batchFiles.length });
    const items: BatchItem[] = [];

    for (let i = 0; i < batchFiles.length; i++) {
      const f = batchFiles[i];
      const url = URL.createObjectURL(f);
      const im = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      }).catch(() => null);

      if (im) {
        let res = await detect(im, conf, nmsT, true);
        if (res.detections.length === 0) {
          res = await detectMultiScale(im, conf, nmsT, undefined, res);
        }
        const rep = await analyzeOnServer(res.detections, res.width, res.height);
        const item: BatchItem = {
          id: `${i}-${f.name}`,
          name: f.name,
          fileUrl: url,
          width: res.width,
          height: res.height,
          dets: res.detections,
          inferenceMs: res.inferenceMs,
          report: rep,
        };
        items.push(item);
        onAddHistory({
          id: `batch-${Date.now()}-${i}`,
          name: f.name,
          sourceType: "batch",
          width: res.width,
          height: res.height,
          confThreshold: conf,
          nmsThreshold: nmsT,
          inferenceMs: res.inferenceMs,
          thumbnail: makeThumbnail(im),
          report: rep,
        });
      }
      setBatchProgress({ done: i + 1, total: batchFiles.length });
      setBatchResults([...items].sort((a, b) => b.report.score - a.report.score));
    }
    if (items.length) {
      setSelectedBatch([...items].sort((a, b) => b.report.score - a.report.score)[0]);
    }
    setBatchProgress(null);
  };

  const batchSummary = useMemo(() => {
    if (!batchResults.length) return null;
    const avgScore = Math.round(
      batchResults.reduce((s, x) => s + x.report.score, 0) / batchResults.length
    );
    const totalDefects = batchResults.reduce((s, x) => s + x.report.total, 0);
    const criticalCount = batchResults.filter((x) => x.report.level === "Critique").length;
    const avgMs = Math.round(
      batchResults.reduce((s, x) => s + x.inferenceMs, 0) / batchResults.length
    );
    return { avgScore, totalDefects, criticalCount, avgMs };
  }, [batchResults]);

  const exportBatchCsv = () => {
    if (!batchResults.length) return;
    const header = "Image,Score,Niveau,Priorite,Total_Defauts,Surface_Pct,Latence_ms,D10,D00,D20,D44,D40";
    const rows = batchResults.map((b) =>
      [
        `"${b.name.replace(/"/g, '""')}"`,
        b.report.score,
        b.report.level,
        `"${b.report.priority}"`,
        b.report.total,
        b.report.areaPct,
        b.inferenceMs,
        b.report.counts.D10 || 0,
        b.report.counts.D00 || 0,
        b.report.counts.D20 || 0,
        b.report.counts.D44 || 0,
        b.report.counts.D40 || 0,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `roadscan-campagne-${Date.now()}.csv`;
    a.click();
  };

  // === MODE VIDÉO ===
  const onVideoFile = (f?: File) => {
    if (!f || !f.type.startsWith("video/")) return;
    setVideoUrl(URL.createObjectURL(f));
    setVideoName(f.name);
    setVideoFrames([]);
    setVideoProgress(null);
  };

  const runVideoAnalysis = async () => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    setVideoBusy(true);
    setVideoFrames([]);

    if (!Number.isFinite(v.duration) || v.duration <= 0) {
      await new Promise<void>((res) => {
        v.onloadedmetadata = () => res();
      });
    }

    const duration = Math.min(v.duration, 60);
    const step = 1 / videoFps;
    const timestamps: number[] = [];
    for (let t = 0; t < duration; t += step) timestamps.push(+t.toFixed(2));
    if (!timestamps.length) timestamps.push(0);

    setVideoProgress({ done: 0, total: timestamps.length });
    const results: VideoFrameResult[] = [];

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      await new Promise<void>((res) => {
        const handler = () => {
          v.removeEventListener("seeked", handler);
          res();
        };
        v.addEventListener("seeked", handler);
        v.currentTime = ts;
      });

      const res = await detect(v, conf, nmsT);
      const counts: Record<string, number> = {};
      let raw = 0;
      for (const d of res.detections) {
        const c = CLASSES[d.cls];
        if (!c) continue;
        counts[c.id] = (counts[c.id] || 0) + 1;
        raw += c.weight * d.score * (1 + 10 * d.areaRatio);
      }
      const frameScore = Math.min(100, Math.round(raw * 12));

      const c = document.createElement("canvas");
      drawDetectionsOnCanvas(c, v, res.detections, { showBoxes: true });
      const thumb = makeThumbnail(c);

      results.push({
        timeSec: ts,
        dets: res.detections,
        counts,
        score: frameScore,
        thumbnail: thumb,
      });
      setVideoFrames([...results]);
      setVideoProgress({ done: i + 1, total: timestamps.length });
    }
    setVideoBusy(false);
    setVideoProgress(null);
  };

  // === MODE CAMÉRA LIVE ===
  const stopCamera = useCallback(() => {
    camLoopRef.current = false;
    setCamActive(false);
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (mode !== "camera") stopCamera();
    return () => stopCamera();
  }, [mode, stopCamera]);

  const startCamera = async () => {
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = stream;
        await camVideoRef.current.play();
      }
      setCamActive(true);
      camLoopRef.current = true;

      const loop = async () => {
        if (!camLoopRef.current) return;
        const v = camVideoRef.current;
        const c = camCanvasRef.current;
        if (v && c && v.readyState >= 2) {
          const tStart = performance.now();
          try {
            const res = await detect(v, conf, nmsT);
            drawDetectionsOnCanvas(c, v, res.detections, {
              showBoxes,
              activeClassIds: activeClasses,
            });
            const totalMs = Math.max(1, Math.round(performance.now() - tStart));
            setCamLatency(res.inferenceMs);
            setCamFps(+(1000 / totalMs).toFixed(1));
            setCamDetsCount(res.detections.length);
          } catch {
            // Ignorer frame transitoire
          }
        }
        if (camLoopRef.current) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    } catch {
      setCamError("Accès à la caméra refusé ou aucun périphérique vidéo détecté.");
      setCamActive(false);
    }
  };

  const captureCameraSnapshot = async () => {
    const v = camVideoRef.current;
    if (!v || v.readyState < 2) return;
    const snap = document.createElement("canvas");
    snap.width = v.videoWidth;
    snap.height = v.videoHeight;
    snap.getContext("2d")!.drawImage(v, 0, 0);
    const dataUrl = snap.toDataURL("image/jpeg", 0.92);
    stopCamera();
    setMode("single");
    loadImageUrl(dataUrl, `capture-camera-${new Date().toLocaleTimeString("fr-FR")}.jpg`, "image", true);
  };

  const scoreColor = report
    ? report.score >= 70
      ? "#f43f5e"
      : report.score >= 40
        ? "#fbbf24"
        : report.score > 0
          ? "#38bdf8"
          : "#34d399"
    : "#38bdf8";

  const visibleDets = useMemo(
    () => dets.filter((d) => activeClasses.has(CLASSES[d.cls]?.id)),
    [dets, activeClasses]
  );

  // Candidats détectés sous le seuil courant
  const subThresholdInfo = useMemo(() => {
    if (dets.length > 0 || rawCandidates.length === 0) return null;
    const maxScore = Math.max(...rawCandidates.map((c) => c.score));
    const suggested = Math.max(0.1, Math.floor(maxScore * 20) / 20 - 0.05);
    return {
      count: rawCandidates.length,
      maxScore,
      suggested: +Math.min(0.2, Math.max(0.1, suggested)).toFixed(2),
    };
  }, [dets.length, rawCandidates]);

  return (
    <div className="studio-wrap">
      {/* Barre d'introduction & modes */}
      <section className="studio-banner no-print">
        <div className="mode-pills" role="tablist" aria-label="Modes d'acquisition">
          {(
            [
              ["single", "Image unique", "Photo, glisser-déposer, Ctrl+V"],
              ["batch", "Lot / Campagne", "Multi-images & classement"],
              ["video", "Vidéo Dashcam", "Analyse image par image"],
              ["camera", "Caméra Live", "Flux temps réel WASM"],
            ] as const
          ).map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`mode-pill ${mode === id ? "active" : ""}`}
              onClick={() => setMode(id)}
            >
              <strong>{label}</strong>
              <span>{desc}</span>
            </button>
          ))}
        </div>

        {/* Légende interactive des 5 classes réelles RDD2022 */}
        <div className="class-filter-bar">
          <span className="filter-label">Classes RDD2022 :</span>
          {CLASSES.map((c) => {
            const active = activeClasses.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className={`class-pill ${active ? "on" : "off"}`}
                style={{ borderColor: c.color, color: active ? "#e2e8f0" : "#64748b" }}
                onClick={() => toggleClass(c.id)}
                title={`${c.label} (poids ${c.weight}) — Cliquer pour filtrer l'affichage`}
              >
                <i style={{ background: c.color }} />
                <b>{c.id}</b> {c.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      {/* === MODE 1 : IMAGE UNIQUE === */}
      {mode === "single" && (
        <div className="studio-grid">
          <div className="card studio-left">
            <div className="card-head no-print">
              <div>
                <h2>Studio de détection</h2>
                <p className="sub">
                  {imgName
                    ? `Fichier actif : ${imgName} (${img?.naturalWidth}×${img?.naturalHeight} px)`
                    : "Chargez une photo de chaussée ou testez un exemple en 1 clic."}
                </p>
              </div>
              <div className="head-actions">
                <label className="btn-ghost-sm">
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => handleFile(e.target.files?.[0])}
                  />
                  Parcourir
                </label>
                {img && (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => setShowBoxes((v) => !v)}
                  >
                    {showBoxes ? "Masquer boîtes" : "Afficher boîtes"}
                  </button>
                )}
              </div>
            </div>

            {/* Zone Canvas / Drop */}
            <label
              className={`dropzone ${dragActive ? "drag" : ""} ${img ? "has-img" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFile(e.dataTransfer.files[0]);
              }}
            >
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              {img ? (
                <canvas ref={canvasRef} />
              ) : (
                <div className="drop-empty">
                  <div className="drop-icon">⬆</div>
                  <strong>Glissez une photo de route ici</strong>
                  <span>ou cliquez pour parcourir · Coller depuis le presse-papiers (Ctrl+V)</span>
                </div>
              )}
              {busy && (
                <div className="busy-overlay">
                  <div className="spinner" />
                  <span>{busyText}</span>
                </div>
              )}
            </label>

            {errorMsg && <div className="alert-err">{errorMsg}</div>}

            {subThresholdInfo && !busy && (
              <div className="alert-warn no-print">
                <div>
                  <strong>{subThresholdInfo.count} anomalie(s) repérée(s) sous le seuil ({conf.toFixed(2)})</strong>
                  <p>
                    Score maximal détecté : <b>{(subThresholdInfo.maxScore * 100).toFixed(0)}%</b>. Les images hors vue dashcam (grand angle, portrait, effondrement) obtiennent souvent des scores entre 10 % et 24 %.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setConf(subThresholdInfo.suggested)}
                >
                  Appliquer seuil {subThresholdInfo.suggested.toFixed(2)}
                </button>
              </div>
            )}

            {/* Galerie d'exemples rapides */}
            <div className="samples-strip no-print">
              <span className="samples-label">Exemples intégrés :</span>
              <div className="samples-list">
                {SAMPLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="sample-btn"
                    disabled={busy}
                    onClick={() => loadImageUrl(s.src, `${s.title} (${s.id}.jpg)`, "sample", true)}
                  >
                    <img src={s.src} alt={s.title} />
                    <div>
                      <strong>{s.title}</strong>
                      <small>{s.subtitle}</small>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Paramètres & Bouton lancer */}
            <div className="controls-bar no-print">
              <div className="sliders">
                <label>
                  <span>
                    Confiance min : <b>{conf.toFixed(2)}</b>
                  </span>
                  <input
                    type="range"
                    min="0.08"
                    max="0.90"
                    step="0.02"
                    value={conf}
                    onChange={(e) => setConf(+e.target.value)}
                  />
                </label>
                <label>
                  <span>
                    Seuil NMS IoU : <b>{nmsT.toFixed(2)}</b>
                  </span>
                  <input
                    type="range"
                    min="0.20"
                    max="0.80"
                    step="0.05"
                    value={nmsT}
                    onChange={(e) => setNmsT(+e.target.value)}
                  />
                </label>
                <label className="sahi-toggle" title="Découpe l'image en 4 tuiles chevauchantes pour repérer les petites fissures ou images portrait/haute résolution">
                  <input
                    type="checkbox"
                    checked={useSahi}
                    onChange={(e) => setUseSahi(e.target.checked)}
                  />
                  <span>Haute précision (SAHI 5 passes)</span>
                </label>
              </div>
              <button
                type="button"
                className="btn-primary"
                disabled={!img || busy}
                onClick={() => img && runImageAnalysis(img, imgName || "inspection.jpg", sourceType)}
              >
                {busy ? "Analyse en cours…" : report ? "Ré-analyser l'image" : "Lancer l'analyse IA"}
              </button>
            </div>

            {/* Liste détaillée des détections */}
            {report && (
              <div className="det-table-wrap">
                <div className="det-table-head">
                  <h3>Détections localisées ({visibleDets.length})</h3>
                  {highlightedId && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setHighlightedId(null)}
                    >
                      Tout afficher
                    </button>
                  )}
                </div>
                {visibleDets.length === 0 ? (
                  <p className="mut">
                    Aucune détection au seuil {conf.toFixed(2)}. Note : YOLOv8s est entraîné sur des vues chaussée RDD2022 (`D00, D10, D20, D44, D40`).
                  </p>
                ) : (
                  <div className="det-list">
                    {visibleDets.map((d, idx) => {
                      const c = CLASSES[d.cls];
                      if (!c) return null;
                      const active = highlightedId === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          className={`det-row ${active ? "selected" : ""}`}
                          onMouseEnter={() => setHighlightedId(d.id)}
                          onMouseLeave={() => setHighlightedId(null)}
                          onClick={() => setHighlightedId(active ? null : d.id)}
                        >
                          <span className="det-idx">#{idx + 1}</span>
                          <span className="det-badge" style={{ background: `${c.color}25`, color: c.color }}>
                            {c.id}
                          </span>
                          <span className="det-name">{c.label}</span>
                          <span className="det-meta">
                            {Math.round(d.w)}×{Math.round(d.h)} px · {(d.areaRatio * 100).toFixed(2)}%
                          </span>
                          <span className="det-conf">{(d.score * 100).toFixed(1)}%</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Panneau Diagnostic */}
          <aside className="card studio-right">
            <div className="card-head">
              <h2>Diagnostic routier</h2>
              <div className="diag-chips">
                {usedSahi && <span className="sahi-chip">SAHI Multi-tuiles</span>}
                {inferenceMs !== null && <span className="latency-chip">{inferenceMs} ms</span>}
              </div>
            </div>

            {!report ? (
              <div className="diag-empty">
                <p>Sélectionnez un exemple ou importez une photo de route pour générer le diagnostic complet :</p>
                <ul>
                  <li>Score de sévérité pondéré (0–100)</li>
                  <li>Indice d'état PCI estimé</li>
                  <li>Scan multi-échelle SAHI automatique si besoin</li>
                  <li>Recommandations techniques & export PDF/JSON</li>
                </ul>
              </div>
            ) : (
              <>
                <div className="print-only print-meta">
                  <strong>Rapport RoadScan AI</strong> · {imgName} · {new Date(report.analyzedAt).toLocaleString("fr-FR")}
                </div>

                <div className="gauge-wrap">
                  <div
                    className="gauge"
                    style={{
                      background: `conic-gradient(${scoreColor} ${report.score * 3.6}deg, #1e293b 0deg)`,
                    }}
                  >
                    <div className="gauge-inner">
                      <b style={{ color: scoreColor }}>{report.score}</b>
                      <small>Sévérité /100</small>
                    </div>
                  </div>
                  <div className="diag-verdict">
                    <div className="verdict-level" style={{ color: scoreColor }}>
                      Chaussée {report.level}
                    </div>
                    <div className="priority-tag">{report.priority}</div>
                  </div>
                </div>

                <div className="mini-kpis">
                  <div>
                    <small>Indice PCI</small>
                    <b>{report.pciEstimate}/100</b>
                  </div>
                  <div>
                    <small>Défauts</small>
                    <b>{report.total}</b>
                  </div>
                  <div>
                    <small>Surface</small>
                    <b>{report.areaPct}%</b>
                  </div>
                  <div>
                    <small>Confiance moy.</small>
                    <b>{report.avgConfidence}%</b>
                  </div>
                </div>

                {report.classBreakdown.length > 0 && (
                  <div className="breakdown">
                    <h3>Répartition par pathologie</h3>
                    {report.classBreakdown.map((item) => (
                      <div key={item.id} className="bk-item">
                        <div className="bk-top">
                          <span>
                            <b style={{ color: item.color }}>{item.id}</b> · {item.label}
                          </span>
                          <span>
                            {item.count}× ({item.avgConfidence}%)
                          </span>
                        </div>
                        <div className="bk-bar">
                          <div
                            style={{
                              width: `${Math.min(100, Math.max(8, (item.count / Math.max(1, report.total)) * 100))}%`,
                              background: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="reco-box">
                  <h3>Plan d'action recommandé</h3>
                  <ul>
                    {report.reco.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div className="export-actions no-print">
                  <button type="button" className="btn-secondary" onClick={downloadAnnotatedPng}>
                    PNG annoté
                  </button>
                  <button type="button" className="btn-secondary" onClick={downloadJsonReport}>
                    Rapport JSON
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => window.print()}>
                    Imprimer / PDF
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* === MODE 2 : LOT / CAMPAGNE === */}
      {mode === "batch" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Analyse par lot — Campagne d'inspection de tronçon</h2>
              <p className="sub">
                Importez plusieurs images pour évaluer un tronçon complet, classer les zones critiques et exporter le tableau CSV.
              </p>
            </div>
            <div className="head-actions">
              <label className="btn-ghost-sm">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => setBatchFiles(Array.from(e.target.files || []))}
                />
                Sélectionner des images ({batchFiles.length})
              </label>
              <button
                type="button"
                className="btn-primary"
                disabled={!batchFiles.length || Boolean(batchProgress)}
                onClick={runBatch}
              >
                {batchProgress
                  ? `Analyse ${batchProgress.done}/${batchProgress.total}…`
                  : `Analyser le lot (${batchFiles.length})`}
              </button>
              {batchResults.length > 0 && (
                <button type="button" className="btn-secondary" onClick={exportBatchCsv}>
                  Exporter CSV
                </button>
              )}
            </div>
          </div>

          {batchProgress && (
            <div className="progress-bar">
              <div style={{ width: `${(batchProgress.done / batchProgress.total) * 100}%` }} />
            </div>
          )}

          {batchSummary && (
            <div className="kpis-row">
              <div className="kpi-card">
                <small>Score moyen du tronçon</small>
                <b>{batchSummary.avgScore}/100</b>
              </div>
              <div className="kpi-card">
                <small>Total dégradations</small>
                <b>{batchSummary.totalDefects}</b>
              </div>
              <div className="kpi-card">
                <small>Zones critiques</small>
                <b style={{ color: batchSummary.criticalCount > 0 ? "#f43f5e" : "#34d399" }}>
                  {batchSummary.criticalCount} / {batchResults.length}
                </b>
              </div>
              <div className="kpi-card">
                <small>Latence moyenne ONNX</small>
                <b>{batchSummary.avgMs} ms</b>
              </div>
            </div>
          )}

          {batchResults.length > 0 ? (
            <div className="batch-split">
              <div className="batch-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Image</th>
                      <th>Score</th>
                      <th>État</th>
                      <th>Défauts</th>
                      <th>Surface</th>
                      <th>ms</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchResults.map((item) => (
                      <tr
                        key={item.id}
                        className={selectedBatch?.id === item.id ? "active" : ""}
                        onClick={() => setSelectedBatch(item)}
                      >
                        <td className="td-name">{item.name}</td>
                        <td>
                          <b>{item.report.score}</b>/100
                        </td>
                        <td>
                          <span className={`lvl-pill lvl-${item.report.level.toLowerCase()}`}>
                            {item.report.level}
                          </span>
                        </td>
                        <td>{item.report.total}</td>
                        <td>{item.report.areaPct}%</td>
                        <td>{item.inferenceMs}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="batch-preview">
                {selectedBatch && (
                  <>
                    <div className="preview-head">
                      <strong>{selectedBatch.name}</strong>
                      <span>{selectedBatch.report.priority}</span>
                    </div>
                    <canvas ref={batchCanvasRef} className="preview-canvas" />
                    <ul className="preview-reco">
                      {selectedBatch.report.reco.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          ) : (
            <p className="mut center-note">
              Sélectionnez 2 images ou plus pour lancer une campagne comparative.
            </p>
          )}
        </div>
      )}

      {/* === MODE 3 : VIDÉO DASHCAM === */}
      {mode === "video" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Inspection Vidéo Dashcam (MP4 / WebM)</h2>
              <p className="sub">
                Échantillonnage automatique de frames côté client et détection chronologique des dégradations.
              </p>
            </div>
            <div className="head-actions">
              <label className="btn-ghost-sm">
                <input
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => onVideoFile(e.target.files?.[0])}
                />
                Charger une vidéo
              </label>
              <label className="fps-select">
                <span>Cadence :</span>
                <select value={videoFps} onChange={(e) => setVideoFps(+e.target.value)}>
                  <option value={0.5}>0.5 img/s</option>
                  <option value={1}>1 img/s</option>
                  <option value={2}>2 img/s</option>
                </select>
              </label>
              <button
                type="button"
                className="btn-primary"
                disabled={!videoUrl || videoBusy}
                onClick={runVideoAnalysis}
              >
                {videoBusy
                  ? `Analyse ${videoProgress?.done || 0}/${videoProgress?.total || 0}…`
                  : "Analyser la vidéo"}
              </button>
            </div>
          </div>

          {videoUrl ? (
            <div className="video-grid">
              <div className="video-player-box">
                <video ref={videoRef} src={videoUrl} controls playsInline muted />
                <small className="mut">Fichier : {videoName} (analyse plafonnée à 60 s pour fluidité WASM)</small>
              </div>
              <div className="video-timeline">
                <h3>Timeline des frames analysées ({videoFrames.length})</h3>
                {videoProgress && (
                  <div className="progress-bar">
                    <div style={{ width: `${(videoProgress.done / videoProgress.total) * 100}%` }} />
                  </div>
                )}
                <div className="timeline-grid">
                  {videoFrames.map((f, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="frame-card"
                      onClick={() => {
                        if (videoRef.current) videoRef.current.currentTime = f.timeSec;
                      }}
                    >
                      <img src={f.thumbnail} alt={`Frame ${f.timeSec}s`} />
                      <div className="frame-meta">
                        <b>{f.timeSec.toFixed(1)} s</b>
                        <span>Score {f.score}</span>
                      </div>
                      <small>{f.dets.length} défaut(s)</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="mut center-note">
              Chargez une séquence vidéo embarquée pour extraire automatiquement les frames critiques.
            </p>
          )}
        </div>
      )}

      {/* === MODE 4 : CAMÉRA LIVE === */}
      {mode === "camera" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Caméra en direct — Détection temps réel</h2>
              <p className="sub">
                Inférence continue via WebAssembly sans envoi réseau. Idéal pour démonstration sur smartphone ou webcam.
              </p>
            </div>
            <div className="head-actions">
              {!camActive ? (
                <button type="button" className="btn-primary" onClick={startCamera}>
                  Démarrer la caméra
                </button>
              ) : (
                <>
                  <button type="button" className="btn-secondary" onClick={captureCameraSnapshot}>
                    Capturer & diagnostiquer
                  </button>
                  <button type="button" className="btn-ghost-sm" onClick={stopCamera}>
                    Arrêter
                  </button>
                </>
              )}
            </div>
          </div>

          {camError && <div className="alert-err">{camError}</div>}

          <div className="cam-stage">
            <video ref={camVideoRef} muted playsInline style={{ display: "none" }} />
            <canvas ref={camCanvasRef} className="cam-canvas" />
            {!camActive && (
              <div className="cam-placeholder">
                Cliquez sur <b>Démarrer la caméra</b> pour activer l'analyse en direct.
              </div>
            )}
            {camActive && (
              <div className="cam-hud">
                <span>{camFps} FPS</span>
                <span>{camLatency} ms/frame</span>
                <span>{camDetsCount} détection(s)</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
