import { NextResponse } from "next/server";
import { CLASSES } from "@/lib/detector";
import type { ClassBreakdownItem, DiagnosticReport } from "@/lib/types";

type IncomingDet = {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  cls: number;
};

// Rôle : transformer les détections brutes en diagnostic exploitable (interprétation métier & PCI)
export async function POST(req: Request) {
  let payload: { dets?: IncomingDet[]; width?: number; height?: number };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
  }

  const { dets = [], width, height } = payload;
  if (!Number.isFinite(width) || !Number.isFinite(height) || !width || !height || width <= 0 || height <= 0) {
    return NextResponse.json({ error: "Dimensions d'image invalides ou manquantes" }, { status: 400 });
  }
  if (!Array.isArray(dets) || dets.length > 500) {
    return NextResponse.json({ error: "Liste de détections invalide" }, { status: 400 });
  }

  const counts: Record<string, number> = {};
  const scoreSums: Record<string, number> = {};
  const areaSums: Record<string, number> = {};

  let raw = 0;
  let totalArea = 0;
  let totalConf = 0;
  let validCount = 0;
  const imgArea = width * height;

  for (const d of dets) {
    const c = CLASSES[d.cls];
    if (!c) continue;
    const score = Math.max(0, Math.min(1, Number(d.score) || 0));
    const w = Math.max(0, Number(d.w) || 0);
    const h = Math.max(0, Number(d.h) || 0);
    const ratio = Math.min(1, (w * h) / imgArea);

    counts[c.id] = (counts[c.id] || 0) + 1;
    scoreSums[c.id] = (scoreSums[c.id] || 0) + score;
    areaSums[c.id] = (areaSums[c.id] || 0) + ratio;

    totalArea += ratio;
    totalConf += score;
    validCount += 1;
    raw += c.weight * score * (1 + 10 * ratio);
  }

  const score = Math.min(100, Math.round(raw * 12));
  const pciEstimate = Math.max(0, 100 - score);
  const level: DiagnosticReport["level"] =
    score >= 70 ? "Critique" : score >= 40 ? "Dégradée" : score > 0 ? "Acceptable" : "Saine";

  const priority: DiagnosticReport["priority"] =
    score >= 70 || (counts.D40 && counts.D40 >= 2)
      ? "P1 · Intervention urgente"
      : score >= 40 || Boolean(counts.D40) || Boolean(counts.D20)
        ? "P2 · Maintenance planifiée"
        : score > 0
          ? "P3 · Traitement préventif"
          : "Surveillance standard";

  const classBreakdown: ClassBreakdownItem[] = CLASSES.filter((c) => counts[c.id] > 0)
    .map((c) => ({
      id: c.id,
      label: c.label,
      color: c.color,
      severity: c.severity,
      count: counts[c.id],
      avgConfidence: +((scoreSums[c.id] / counts[c.id]) * 100).toFixed(1),
      areaPct: +(areaSums[c.id] * 100).toFixed(2),
    }))
    .sort((a, b) => b.count - a.count);

  const reco: string[] = [
    counts.D40
      ? `${counts.D40} nid(s)-de-poule (D40) : intervention d'urgence (fraisage localisé et rebouchage à l'enrobé à chaud) sous 48h à 7 jours.`
      : "",
    counts.D20
      ? `${counts.D20} zone(s) de faïençage crocodile (D20) : fatigue structurelle avancée, programmer une reprise de la couche de roulement.`
      : "",
    counts.D00 || counts.D10
      ? `${(counts.D00 || 0) + (counts.D10 || 0)} fissure(s) linéaire(s) (${[
          counts.D00 ? `${counts.D00} D00` : "",
          counts.D10 ? `${counts.D10} D10` : "",
        ]
          .filter(Boolean)
          .join(", ")}) : pontage / colmatage préventif au bitume élastomère pour bloquer les infiltrations d'eau.`
      : "",
    counts.D44
      ? `${counts.D44} marquage(s) usé(s) (D44) : réfection de la signalisation horizontale (peinture routière rétro-réfléchissante) pour la sécurité des usagers.`
      : "",
    !validCount
      ? "Aucune dégradation critique détectée au seuil actuel : maintenir la surveillance périodique programmée."
      : "",
  ].filter(Boolean);

  const report: DiagnosticReport = {
    score,
    pciEstimate,
    level,
    priority,
    counts,
    total: validCount,
    areaPct: +Math.min(100, totalArea * 100).toFixed(2),
    avgConfidence: validCount ? +((totalConf / validCount) * 100).toFixed(1) : 0,
    classBreakdown,
    reco,
    analyzedAt: new Date().toISOString(),
  };

  return NextResponse.json(report);
}
