"use client";
import type { ModelStatus } from "@/lib/detector";

export type AppTab = "studio" | "history" | "metrics" | "architecture";

type Props = {
  activeTab: AppTab;
  onChangeTab: (t: AppTab) => void;
  modelStatus: ModelStatus;
  historyCount: number;
  modelSizeMb?: number;
};

const TABS: { id: AppTab; label: string; subtitle: string }[] = [
  { id: "studio", label: "Studio d'inspection", subtitle: "Image · Lot · Vidéo · Caméra" },
  { id: "history", label: "Historique", subtitle: "Suivi & export campagne" },
  { id: "metrics", label: "Métriques IA", subtitle: "YOLOv8s · RDD2022" },
  { id: "architecture", label: "Architecture", subtitle: "Pipeline & Soutenance" },
];

export default function HeaderNav({
  activeTab,
  onChangeTab,
  modelStatus,
  historyCount,
  modelSizeMb = 42.7,
}: Props) {
  const statusInfo =
    modelStatus === "ready"
      ? { dot: "#34d399", text: `YOLOv8s ONNX prêt · ${modelSizeMb} Mo · Edge WASM` }
      : modelStatus === "loading"
        ? { dot: "#fbbf24", text: "Chargement du modèle ONNX…" }
        : modelStatus === "error"
          ? { dot: "#f43f5e", text: "Erreur de chargement ONNX" }
          : { dot: "#38bdf8", text: "Moteur ONNX en attente" };

  return (
    <header className="topbar no-print">
      <div className="topbar-inner">
        <div className="brand" onClick={() => onChangeTab("studio")} role="button" tabIndex={0}>
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M4 19L9 5h6l5 14" />
              <path d="M12 7v3m0 3v3" strokeDasharray="2 2" />
              <rect x="6" y="10" width="12" height="7" rx="1.5" stroke="#38bdf8" strokeWidth="1.6" />
            </svg>
          </div>
          <div>
            <div className="brand-name">
              Road<span>Scan</span> AI
            </div>
            <div className="brand-sub">Inspection routière intelligente · RDD2022</div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Navigation principale">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`nav-tab ${activeTab === t.id ? "active" : ""}`}
              onClick={() => onChangeTab(t.id)}
            >
              <span className="nav-tab-title">
                {t.label}
                {t.id === "history" && historyCount > 0 && (
                  <span className="nav-badge">{historyCount}</span>
                )}
              </span>
              <span className="nav-tab-sub">{t.subtitle}</span>
            </button>
          ))}
        </nav>

        <div className="model-pill" title="Inférence locale exécutée directement dans le navigateur via WebAssembly">
          <span className="status-dot" style={{ background: statusInfo.dot }} />
          <span>{statusInfo.text}</span>
        </div>
      </div>
    </header>
  );
}
