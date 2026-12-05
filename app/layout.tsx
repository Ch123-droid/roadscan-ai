import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "RoadScan AI — Détection & Diagnostic des Dégradations Routières",
  description:
    "Plateforme d'inspection routière intelligente : YOLOv8s ONNX côté navigateur, analyse d'images, lots, vidéos dashcam et caméra temps réel sur le référentiel RDD2022.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
