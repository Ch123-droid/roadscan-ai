# RoadScan AI — Plateforme d'Inspection Routière Intelligente

Application web complète de détection et de diagnostic des dégradations de chaussée basée sur **YOLOv8s** (entraîné sur **RDD2022**), **ONNX Runtime Web (WASM)** et **Next.js 14 (App Router)**.

---

## Fonctionnalités principales

1. **Studio d'inspection multi-modes** (`components/InspectionStudio.tsx`) :
   - **Image unique** : glisser-déposer, parcourir, coller (`Ctrl+V`) et **3 exemples intégrés en 1 clic** (`public/samples/`).
   - **Campagne / Lot multi-images** : analyse séquentielle avec barre de progression, score moyen du tronçon, classement par criticité et export CSV.
   - **Vidéo Dashcam (MP4 / WebM)** : extraction de frames à cadence configurable (`0.5`, `1`, `2` img/s) et timeline interactive.
   - **Caméra en direct** : flux temps réel (`getUserMedia`) avec FPS, latence `ms` et capture instantanée vers un diagnostic complet.
   - **Contrôles avancés** : seuil de confiance, seuil NMS IoU, filtrage interactif par classe, surbrillance d'une détection au survol/clic, et exports **PNG annoté**, **Rapport JSON**, **Impression / PDF**.

2. **Taxonomie exacte alignée sur `best.onnx`** (`lib/detector.ts`) :
   - `0` : `D10` — Fissure transversale (poids `1.2`)
   - `1` : `D00` — Fissure longitudinale (poids `1.0`)
   - `2` : `D20` — Faïençage / Fissure crocodile (poids `2.0`)
   - `3` : `D44` — Passage piéton usé (poids `1.4`)
   - `4` : `D40` — Nid-de-poule (poids `3.0`)

3. **Historique de campagne** (`components/HistoryPanel.tsx`) :
   - Sauvegarde locale (`localStorage`), filtrage par criticité et export CSV global.

4. **Dashboard Métriques IA** (`components/MetricsDashboard.tsx`) :
   - Exploitation visuelle de `data/results.json` : KPIs (`mAP@0.50`, `mAP@0.50:0.95`, `Précision`, `Rappel`, `F1-Score`), courbe SVG interactive sur 40 epochs (`mAP@0.5` et `Box Loss`), barres comparatives AP par classe et couverture géographique RDD2022 (5 pays).

5. **Vue Architecture & Soutenance** (`components/ArchitectureView.tsx`) :
   - Pipeline complet en 5 étapes, formule mathématique du score de sévérité et indice PCI estimé, volet sécurité & edge computing.

---

## Lancement en local

```bash
npm install
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000).

Pour tester le build de production :

```bash
npm run build
npm run start
```

---

## Déploiement sur Vercel

L'inférence ONNX s'exécute **100 % côté client dans le navigateur** (WebAssembly), ce qui garantit :
- aucune limite de taille de payload serverless (les images ne sont jamais envoyées au serveur),
- confidentialité des données d'inspection,
- compatibilité directe avec le plan gratuit **Vercel**.

Le fichier `vercel.json` configure le cache HTTP CDN pour `/models/best.onnx` (`42.7 Mo`) et `/samples/*`.

### Option A — Via Vercel CLI (le plus rapide)

```bash
npm i -g vercel
vercel login
vercel --prod
```

*(À exécuter dans le dossier `roadscan/` qui contient `package.json` et `vercel.json`.)*

### Option B — Via GitHub + Vercel Dashboard

1. Initialisez le dépôt dans `roadscan/` et poussez sur GitHub :
   ```bash
   git init
   git add .
   git commit -m "RoadScan AI - Application complete"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/roadscan-ai.git
   git push -u origin main
   ```
   *(Note : `public/models/best.onnx` pèse ~42,7 Mo, donc < 100 Mo : il passe sur GitHub sans Git LFS.)*
2. Sur [vercel.com](https://vercel.com) → **Add New Project** → importez votre dépôt GitHub → Framework **Next.js** → **Deploy**.
