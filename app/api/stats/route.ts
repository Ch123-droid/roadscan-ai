import { NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";

// Rôle : exposer les métriques d'entraînement (results.json) et métadonnées modèle au dashboard
export async function GET() {
  try {
    const raw = await readFile(path.join(process.cwd(), "data/results.json"), "utf8");
    const data = JSON.parse(raw);

    const p = Number(data?.test?.precision || 0);
    const r = Number(data?.test?.recall || 0);
    const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;

    const mapCurve: number[] = Array.isArray(data?.curves?.map50) ? data.curves.map50 : [];
    const lossCurve: number[] = Array.isArray(data?.curves?.box_loss) ? data.curves.box_loss : [];

    let bestEpochMap50 = 0;
    let bestEpoch = 0;
    mapCurve.forEach((v, idx) => {
      if (v > bestEpochMap50) {
        bestEpochMap50 = v;
        bestEpoch = idx + 1;
      }
    });

    const minBoxLoss = lossCurve.length ? Math.min(...lossCurve) : 0;

    let modelSizeMb = 42.7;
    try {
      const modelStat = await stat(path.join(process.cwd(), "public/models/best.onnx"));
      modelSizeMb = +(modelStat.size / (1024 * 1024)).toFixed(1);
    } catch {
      // Fallback conservateur si non accessible
    }

    return NextResponse.json(
      {
        ...data,
        computed: {
          f1,
          bestEpochMap50,
          bestEpoch,
          minBoxLoss,
          modelSizeMb,
        },
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        },
      }
    );
  } catch {
    return NextResponse.json({ error: "data/results.json introuvable" }, { status: 404 });
  }
}
