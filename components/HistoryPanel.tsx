"use client";
import { useMemo, useState } from "react";
import type { InspectionRecord } from "@/lib/types";

type Props = {
  records: InspectionRecord[];
  onClear: () => void;
  onDelete: (id: string) => void;
};

export default function HistoryPanel({ records, onClear, onDelete }: Props) {
  const [filterLevel, setFilterLevel] = useState<string>("ALL");

  const filtered = useMemo(() => {
    if (filterLevel === "ALL") return records;
    return records.filter((r) => r.report.level === filterLevel);
  }, [records, filterLevel]);

  const summary = useMemo(() => {
    if (!records.length) return null;
    const avgScore = Math.round(records.reduce((s, r) => s + r.report.score, 0) / records.length);
    const totalDefects = records.reduce((s, r) => s + r.report.total, 0);
    const crit = records.filter((r) => r.report.level === "Critique").length;
    const avgMs = Math.round(records.reduce((s, r) => s + r.inferenceMs, 0) / records.length);
    return { avgScore, totalDefects, crit, avgMs };
  }, [records]);

  const exportCsv = () => {
    if (!records.length) return;
    const header = "Date,Source,Type,Score,PCI,Niveau,Priorite,Defauts,Surface_Pct,Latence_ms,D10,D00,D20,D44,D40";
    const rows = records.map((r) =>
      [
        `"${r.report.analyzedAt}"`,
        `"${r.name.replace(/"/g, '""')}"`,
        r.sourceType,
        r.report.score,
        r.report.pciEstimate,
        r.report.level,
        `"${r.report.priority}"`,
        r.report.total,
        r.report.areaPct,
        r.inferenceMs,
        r.report.counts.D10 || 0,
        r.report.counts.D00 || 0,
        r.report.counts.D20 || 0,
        r.report.counts.D44 || 0,
        r.report.counts.D40 || 0,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `roadscan-historique-${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <div>
            <h2>Historique des inspections ({records.length})</h2>
            <p className="sub">
              Journal local conservé dans votre navigateur pour comparer les tronçons inspectés et exporter la campagne.
            </p>
          </div>
          <div className="head-actions">
            <select
              className="filter-select"
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value)}
              aria-label="Filtrer par niveau"
            >
              <option value="ALL">Tous les niveaux</option>
              <option value="Critique">Critique</option>
              <option value="Dégradée">Dégradée</option>
              <option value="Acceptable">Acceptable</option>
              <option value="Saine">Saine</option>
            </select>
            {records.length > 0 && (
              <>
                <button type="button" className="btn-secondary" onClick={exportCsv}>
                  Exporter CSV
                </button>
                <button type="button" className="btn-ghost-sm" onClick={onClear}>
                  Vider
                </button>
              </>
            )}
          </div>
        </div>

        {summary && (
          <div className="kpis-row">
            <div className="kpi-card">
              <small>Score moyen</small>
              <b>{summary.avgScore}/100</b>
            </div>
            <div className="kpi-card">
              <small>Total défauts détectés</small>
              <b>{summary.totalDefects}</b>
            </div>
            <div className="kpi-card">
              <small>Chaussées critiques</small>
              <b style={{ color: summary.crit > 0 ? "#f43f5e" : "#34d399" }}>{summary.crit}</b>
            </div>
            <div className="kpi-card">
              <small>Temps inférence moy.</small>
              <b>{summary.avgMs} ms</b>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <p className="mut center-note">
            Aucune inspection enregistrée pour le moment. Lancez une analyse dans le Studio pour alimenter ce journal.
          </p>
        ) : (
          <div className="history-grid">
            {filtered.map((r) => (
              <article key={r.id} className="history-card">
                <div className="hc-thumb">
                  {r.thumbnail ? (
                    <img src={r.thumbnail} alt={r.name} />
                  ) : (
                    <div className="hc-placeholder">Aperçu</div>
                  )}
                  <span className={`lvl-pill lvl-${r.report.level.toLowerCase()}`}>
                    {r.report.level}
                  </span>
                </div>
                <div className="hc-body">
                  <div className="hc-title" title={r.name}>
                    {r.name}
                  </div>
                  <div className="hc-meta">
                    <span>Score <b>{r.report.score}</b>/100</span>
                    <span>{r.report.total} défaut(s)</span>
                    <span>{r.inferenceMs} ms</span>
                  </div>
                  <div className="hc-sub">
                    {new Date(r.report.analyzedAt).toLocaleString("fr-FR")} · {r.width}×{r.height}
                  </div>
                  <div className="hc-actions">
                    <span className="hc-prio">{r.report.priority}</span>
                    <button
                      type="button"
                      className="btn-link danger"
                      onClick={() => onDelete(r.id)}
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
