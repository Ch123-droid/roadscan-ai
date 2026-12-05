export type ClassBreakdownItem = {
  id: string;
  label: string;
  color: string;
  severity: string;
  count: number;
  avgConfidence: number;
  areaPct: number;
};

export type DiagnosticReport = {
  score: number;
  pciEstimate: number;
  level: "Saine" | "Acceptable" | "Dégradée" | "Critique";
  priority: "P1 · Intervention urgente" | "P2 · Maintenance planifiée" | "P3 · Traitement préventif" | "Surveillance standard";
  counts: Record<string, number>;
  total: number;
  areaPct: number;
  avgConfidence: number;
  classBreakdown: ClassBreakdownItem[];
  reco: string[];
  analyzedAt: string;
};

export type InspectionRecord = {
  id: string;
  name: string;
  sourceType: "image" | "sample" | "batch" | "video" | "camera";
  width: number;
  height: number;
  confThreshold: number;
  nmsThreshold: number;
  inferenceMs: number;
  thumbnail?: string;
  report: DiagnosticReport;
};

export type TrainingStats = {
  placeholder: boolean;
  model: string;
  imgsz: number;
  epochs: number;
  countries: string[];
  classes: { code: string; label: string }[];
  dataset: {
    train: number;
    val: number;
    test: number;
    boxes: Record<string, number>;
  };
  test: {
    map50: number;
    map5095: number;
    precision: number;
    recall: number;
  };
  per_class: {
    id: number;
    code: string;
    label: string;
    ap50: number;
    ap: number;
  }[];
  curves: {
    map50: number[];
    box_loss: number[];
  };
  video?: {
    frames: number;
    detections: Record<string, number>;
  };
  computed?: {
    f1: number;
    bestEpochMap50: number;
    bestEpoch: number;
    minBoxLoss: number;
    modelSizeMb: number;
  };
};
