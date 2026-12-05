"use client";
import { useCallback, useEffect, useState } from "react";
import HeaderNav, { type AppTab } from "@/components/HeaderNav";
import InspectionStudio from "@/components/InspectionStudio";
import HistoryPanel from "@/components/HistoryPanel";
import MetricsDashboard from "@/components/MetricsDashboard";
import ArchitectureView from "@/components/ArchitectureView";
import { loadModel, type ModelStatus } from "@/lib/detector";
import type { InspectionRecord, TrainingStats } from "@/lib/types";

const HISTORY_KEY = "roadscan_ai_history_v1";

export default function Home() {
  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [modelStatus, setModelStatus] = useState<ModelStatus>("idle");
  const [stats, setStats] = useState<TrainingStats | null>(null);
  const [history, setHistory] = useState<InspectionRecord[]>([]);

  useEffect(() => {
    loadModel(setModelStatus).catch(() => setModelStatus("error"));
    fetch("/api/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && !j.error) setStats(j);
      })
      .catch(() => {});

    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setHistory(parsed);
      }
    } catch {
      // Ignorer erreur localStorage
    }
  }, []);

  const persistHistory = useCallback((items: InspectionRecord[]) => {
    setHistory(items);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 40)));
    } catch {
      // Quota localStorage éventuel
    }
  }, []);

  const handleAddHistory = useCallback(
    (rec: InspectionRecord) => {
      setHistory((prev) => {
        const next = [rec, ...prev].slice(0, 40);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          // Ignorer
        }
        return next;
      });
    },
    []
  );

  const handleDeleteHistory = useCallback(
    (id: string) => {
      persistHistory(history.filter((h) => h.id !== id));
    },
    [history, persistHistory]
  );

  const handleClearHistory = useCallback(() => {
    persistHistory([]);
  }, [persistHistory]);

  return (
    <div className="app-shell">
      <HeaderNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        modelStatus={modelStatus}
        historyCount={history.length}
        modelSizeMb={stats?.computed?.modelSizeMb}
      />

      <main className="main-container">
        {activeTab === "studio" && (
          <InspectionStudio onAddHistory={handleAddHistory} />
        )}
        {activeTab === "history" && (
          <HistoryPanel
            records={history}
            onDelete={handleDeleteHistory}
            onClear={handleClearHistory}
          />
        )}
        {activeTab === "metrics" && <MetricsDashboard stats={stats} />}
        {activeTab === "architecture" && <ArchitectureView />}
      </main>

      <footer className="app-footer no-print">
        <span>RoadScan AI · YOLOv8s ONNX + Next.js · Référentiel RDD2022 (5 classes)</span>
        <span>Inférence 100% locale dans le navigateur · Prêt pour Vercel Edge</span>
      </footer>
    </div>
  );
}
