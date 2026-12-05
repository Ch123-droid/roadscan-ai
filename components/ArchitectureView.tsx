"use client";
import { CLASSES } from "@/lib/detector";

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Acquisition Multi-Source",
    tech: "Image · Lot · Vidéo · WebRTC",
    desc: "Capture d'images terrain, campagnes multi-photos, extraction frame par frame de séquences dashcam et flux caméra direct.",
  },
  {
    step: "02",
    title: "Prétraitement Letterbox",
    tech: "Canvas 2D · 640×640 · NCHW",
    desc: "Redimensionnement homothétique avec padding gris (#727272), conversion RGB normalisée [0,1] et réorganisation en tenseur [1, 3, 640, 640].",
  },
  {
    step: "03",
    title: "Inférence Edge Client",
    tech: "YOLOv8s · ONNX Runtime Web (WASM)",
    desc: "Exécution locale du graphe best.onnx dans le navigateur : confidentialité totale des images et zéro surcharge serveur sur Vercel.",
  },
  {
    step: "04",
    title: "Décodage, SAHI & NMS",
    tech: "Sortie [1, 9, 8400] · Tuiles 2×2 · IoU",
    desc: "Extraction des 8400 prédictions, scan multi-échelle SAHI automatique si aucune détection globale n'apparaît, puis NMS global.",
  },
  {
    step: "05",
    title: "Scoring Métier REST",
    tech: "Next.js App Router · /api/analyze",
    desc: "Calcul du score pondéré 0–100, indice PCI estimé, niveau de criticité, priorité P1–P3 et plan de maintenance routière.",
  },
];

export default function ArchitectureView() {
  return (
    <div className="stack">
      <div className="card">
        <h2>Pipeline d'intelligence artificielle bout-en-bout</h2>
        <p className="sub">
          Architecture hybride Edge AI + API Métier conçue pour concilier performance temps réel, confidentialité et déploiement serverless Vercel.
        </p>

        <div className="pipeline-grid">
          {PIPELINE_STEPS.map((s) => (
            <div key={s.step} className="pipe-card">
              <div className="pipe-step">{s.step}</div>
              <h3>{s.title}</h3>
              <span className="pipe-tech">{s.tech}</span>
              <p>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="metrics-two-col">
        <div className="card">
          <h2>Taxonomie RDD2022 & Pondération métier</h2>
          <p className="sub">
            Alignement exact sur les 5 sorties du modèle <code>best.onnx</code> (ordre des indices 0 à 4).
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Pathologie</th>
                <th>Sévérité</th>
                <th>Poids w</th>
              </tr>
            </thead>
            <tbody>
              {CLASSES.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="det-badge" style={{ background: `${c.color}25`, color: c.color }}>
                      {c.id}
                    </span>
                  </td>
                  <td>
                    <b>{c.label}</b>
                    <div className="td-sub">{c.description}</div>
                  </td>
                  <td>{c.severity}</td>
                  <td>
                    <b>{c.weight.toFixed(1)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h2>Modèle mathématique du diagnostic & Sécurité</h2>
          <div className="formula-box">
            <small>Score de dégradation (borné à 100)</small>
            <code>Score = min(100, round(12 × Σ w_c × conf_i × (1 + 10 × S_rel,i)))</code>
            <small>Indice d'état de chaussée estimé</small>
            <code>PCI_est = max(0, 100 − Score)</code>
          </div>

          <ul className="arch-list">
            <li>
              <b>Niveaux de criticité :</b> Saine (0), Acceptable (1–39), Dégradée (40–69), Critique (70–100).
            </li>
            <li>
              <b>Confidentialité & Edge Computing :</b> aucune image brute n'est téléversée vers le serveur ; seules les coordonnées JSON des détections transitent vers <code>/api/analyze</code>.
            </li>
            <li>
              <b>Scalabilité Vercel :</b> les poids ONNX (<code>public/models/best.onnx</code>) sont servis en CDN statique avec cache HTTP immutable, contournant les limites de taille des fonctions serverless.
            </li>
            <li>
              <b>Validation API :</b> contrôle strict des dimensions, types et bornes sur <code>POST /api/analyze</code>.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
