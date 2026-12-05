"use client";
import { useState } from "react";
import { CLASS_BY_ID } from "@/lib/detector";
import type { TrainingStats } from "@/lib/types";

type Props = {
  stats: TrainingStats | null;
};

export default function MetricsDashboard({ stats }: Props) {
  const [hoverEpoch, setHoverEpoch] = useState<number | null>(null);

  if (!stats) {
    return (
      <div className="card">
        <p className="mut">Chargement des métriques d'entraînement depuis /api/stats…</p>
      </div>
    );
  }

  const mapCurve = stats.curves?.map50 || [];
  const lossCurve = stats.curves?.box_loss || [];
  const epochsCount = Math.max(mapCurve.length, lossCurve.length, stats.epochs || 40);

  // Dimensions SVG pour la courbe d'entraînement
  const W = 720;
  const H = 250;
  const PAD_L = 48;
  const PAD_R = 48;
  const PAD_T = 20;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const mapMax = 0.6;
  const lossMin = 1.6;
  const lossMax = 2.5;

  const xFor = (idx: number) =>
    PAD_L + (epochsCount > 1 ? (idx / (epochsCount - 1)) * plotW : 0);
  const yMap = (v: number) => PAD_T + plotH - (Math.min(mapMax, Math.max(0, v)) / mapMax) * plotH;
  const yLoss = (v: number) =>
    PAD_T + plotH - ((Math.min(lossMax, Math.max(lossMin, v)) - lossMin) / (lossMax - lossMin)) * plotH;

  const mapPath = mapCurve
    .map((v, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yMap(v).toFixed(1)}`)
    .join(" ");

  const mapAreaPath =
    mapCurve.length > 0
      ? `${mapPath} L${xFor(mapCurve.length - 1).toFixed(1)},${(PAD_T + plotH).toFixed(1)} L${xFor(0).toFixed(1)},${(PAD_T + plotH).toFixed(1)} Z`
      : "";

  const lossPath = lossCurve
    .map((v, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yLoss(v).toFixed(1)}`)
    .join(" ");

  const activeIdx = hoverEpoch !== null ? hoverEpoch : Math.max(0, mapCurve.length - 1);
  const activeMap = mapCurve[activeIdx];
  const activeLoss = lossCurve[activeIdx];

  return (
    <div className="stack">
      {/* KPIs globaux */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2>Évaluation du modèle {stats.model} sur RDD2022</h2>
            <p className="sub">
              Métriques réelles issues de <code>data/results.json</code> · Jeu de test : {stats.dataset?.test ?? 800} images · Résolution {stats.imgsz}×{stats.imgsz} px.
            </p>
          </div>
          <div className="countries-wrap">
            {(stats.countries || []).map((c) => (
              <span key={c} className="country-chip">
                {c.replace("_", " ")}
              </span>
            ))}
          </div>
        </div>

        <div className="kpis-row">
          <div className="kpi-card">
            <small>mAP@0.50 (Test)</small>
            <b>{(stats.test.map50 * 100).toFixed(1)}%</b>
          </div>
          <div className="kpi-card">
            <small>mAP@0.50:0.95</small>
            <b>{(stats.test.map5095 * 100).toFixed(1)}%</b>
          </div>
          <div className="kpi-card">
            <small>Précision</small>
            <b>{(stats.test.precision * 100).toFixed(1)}%</b>
          </div>
          <div className="kpi-card">
            <small>Rappel (Recall)</small>
            <b>{(stats.test.recall * 100).toFixed(1)}%</b>
          </div>
          <div className="kpi-card">
            <small>F1-Score</small>
            <b>{((stats.computed?.f1 || 0) * 100).toFixed(1)}%</b>
          </div>
          <div className="kpi-card">
            <small>Poids ONNX</small>
            <b>{stats.computed?.modelSizeMb ?? 42.7} Mo</b>
          </div>
        </div>
      </div>

      <div className="metrics-two-col">
        {/* Courbes d'entraînement SVG interactives */}
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Courbes d'entraînement ({stats.epochs} epochs)</h2>
              <p className="sub">
                Pic validation mAP@0.5 : <b>{((stats.computed?.bestEpochMap50 || 0) * 100).toFixed(1)}%</b> (epoch {stats.computed?.bestEpoch}) · Box Loss min : <b>{stats.computed?.minBoxLoss?.toFixed(3)}</b>
              </p>
            </div>
            <div className="chart-legend">
              <span><i style={{ background: "#38bdf8" }} /> mAP@0.5</span>
              <span><i style={{ background: "#f43f5e" }} /> Box Loss</span>
            </div>
          </div>

          <div className="svg-chart-wrap">
            <svg viewBox={`0 0 ${W} ${H}`} className="training-svg" role="img" aria-label="Courbes mAP50 et Box Loss sur 40 epochs">
              <defs>
                <linearGradient id="mapGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Grille horizontale */}
              {[0, 0.15, 0.3, 0.45, 0.6].map((v) => (
                <g key={v}>
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={yMap(v)}
                    y2={yMap(v)}
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                  />
                  <text x={PAD_L - 8} y={yMap(v) + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {(v * 100).toFixed(0)}%
                  </text>
                </g>
              ))}

              {/* Axe droit Box Loss */}
              {[1.6, 1.9, 2.2, 2.5].map((v) => (
                <text key={v} x={W - PAD_R + 8} y={yLoss(v) + 4} textAnchor="start" fontSize="10" fill="#fb7185">
                  {v.toFixed(1)}
                </text>
              ))}

              {/* Labels X */}
              {[0, 9, 19, 29, 39].map((idx) => (
                <text key={idx} x={xFor(idx)} y={H - 10} textAnchor="middle" fontSize="10" fill="#64748b">
                  E{idx + 1}
                </text>
              ))}

              {mapAreaPath && <path d={mapAreaPath} fill="url(#mapGrad)" />}
              {mapPath && <path d={mapPath} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinejoin="round" />}
              {lossPath && <path d={lossPath} fill="none" stroke="#f43f5e" strokeWidth="2.2" strokeDasharray="5 3" strokeLinejoin="round" />}

              {/* Ligne verticale active */}
              {mapCurve[activeIdx] !== undefined && (
                <>
                  <line
                    x1={xFor(activeIdx)}
                    x2={xFor(activeIdx)}
                    y1={PAD_T}
                    y2={PAD_T + plotH}
                    stroke="#94a3b8"
                    strokeOpacity="0.45"
                  />
                  <circle cx={xFor(activeIdx)} cy={yMap(activeMap)} r="4.5" fill="#38bdf8" stroke="#05080f" strokeWidth="2" />
                  {activeLoss !== undefined && (
                    <circle cx={xFor(activeIdx)} cy={yLoss(activeLoss)} r="4.5" fill="#f43f5e" stroke="#05080f" strokeWidth="2" />
                  )}
                </>
              )}

              {/* Zones interactives par epoch */}
              {mapCurve.map((_, i) => (
                <rect
                  key={i}
                  x={xFor(i) - plotW / epochsCount / 2}
                  y={PAD_T}
                  width={plotW / epochsCount}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverEpoch(i)}
                  onMouseLeave={() => setHoverEpoch(null)}
                />
              ))}
            </svg>
            <div className="chart-readout">
              <span>Epoch <b>{activeIdx + 1}</b> / {epochsCount}</span>
              <span>mAP@0.5 : <b style={{ color: "#38bdf8" }}>{activeMap !== undefined ? `${(activeMap * 100).toFixed(2)}%` : "—"}</b></span>
              <span>Box Loss : <b style={{ color: "#f43f5e" }}>{activeLoss !== undefined ? activeLoss.toFixed(4) : "—"}</b></span>
            </div>
          </div>
        </div>

        {/* Performance par classe */}
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Performance par classe (AP@50 & AP@50:95)</h2>
              <p className="sub">Précision moyenne sur les 5 classes RDD2022 du jeu de test.</p>
            </div>
          </div>

          <div className="per-class-list">
            {[...(stats.per_class || [])]
              .sort((a, b) => b.ap50 - a.ap50)
              .map((pc) => {
                const meta = CLASS_BY_ID[pc.code];
                const color = meta?.color || "#38bdf8";
                return (
                  <div key={pc.code} className="pc-row">
                    <div className="pc-head">
                      <span>
                        <b style={{ color }}>{pc.code}</b> · {pc.label}
                      </span>
                      <span className="pc-vals">
                        AP50 <b>{(pc.ap50 * 100).toFixed(1)}%</b> · AP <span>{(pc.ap * 100).toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="pc-track">
                      <div className="pc-bar-ap50" style={{ width: `${pc.ap50 * 100}%`, background: color }} />
                      <div className="pc-bar-ap" style={{ width: `${pc.ap * 100}%` }} />
                    </div>
                  </div>
                );
              })}
          </div>

          {stats.video && (
            <div className="video-bench">
              <h3>Validation sur séquence vidéo (benchmark)</h3>
              <p className="mut">
                {stats.video.frames} frames extraites ·{" "}
                {Object.entries(stats.video.detections)
                  .filter(([, count]) => count > 0)
                  .map(([code, count]) => `${count}× ${code}`)
                  .join(", ") || "Aucune détection"}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
