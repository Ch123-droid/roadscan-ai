# RoadScan AI — Plateforme d'inspection routière intelligente

Dans le cadre du projet de **Développement d'Applications Intelligentes**, j'ai conçu et déployé **RoadScan AI**, une application web complète qui détecte et diagnostique automatiquement les dégradations de chaussée. Elle repose sur un modèle **YOLOv8s** que j'ai fine-tuné sur le dataset **RDD2022** (Road Damage Detection), exporté au format **ONNX** et exécuté dans le navigateur avec **ONNX Runtime Web (WASM)**. L'interface est développée avec **Next.js 14 (App Router)**.

---

## Fonctionnalités principales

### 1. Studio d'inspection multi-modes (`components/InspectionStudio.tsx`)

J'ai voulu que l'application couvre plusieurs situations d'usage réelles :

- **Image unique** : glisser-déposer, parcourir, coller (`Ctrl+V`), ou choisir l'un des **3 exemples intégrés** en un clic (`public/samples/`).
- **Campagne / lot multi-images** : analyse séquentielle avec barre de progression, score moyen du tronçon, classement par criticité et export CSV.
- **Vidéo dashcam (MP4 / WebM)** : extraction de frames à cadence configurable (`0.5`, `1` ou `2` img/s) et timeline interactive.
- **Caméra en direct** : flux temps réel (`getUserMedia`) avec affichage des FPS et de la latence en ms, et capture instantanée pour obtenir un diagnostic complet.
- **Contrôles avancés** : seuil de confiance, seuil NMS (IoU), filtrage par classe, surbrillance d'une détection au survol ou au clic, et exports en **PNG annoté**, **rapport JSON** et **impression / PDF**.

### 2. Taxonomie alignée sur mon modèle `best.onnx` (`lib/detector.ts`)

| Indice | Classe | Description | Poids de sévérité |
|---|---|---|---|
| 0 | `D10` | Fissure transversale | 1.2 |
| 1 | `D00` | Fissure longitudinale | 1.0 |
| 2 | `D20` | Faïençage / fissure crocodile | 2.0 |
| 3 | `D44` | Passage piéton usé | 1.4 |
| 4 | `D40` | Nid-de-poule | 3.0 |

Les poids servent à calculer un score de sévérité de la chaussée : plus le défaut est grave, plus il pèse dans le diagnostic.

### 3. Historique de campagne (`components/HistoryPanel.tsx`)


Les analyses sont sauvegardées localement (`localStorage`). On peut les filtrer par niveau de criticité et exporter l'ensemble en CSV.

### 4. Dashboard des métriques IA (`components/MetricsDashboard.tsx`)

Ce tableau de bord exploite le fichier `data/results.json` issu de mon entraînement :

- KPIs : `mAP@0.50`, `mAP@0.50:0.95`, précision, rappel et F1-score.
- Courbe SVG interactive sur 40 epochs (`mAP@0.5` et `Box Loss`).
- Barres comparatives de l'AP par classe.
- Couverture géographique de RDD2022 (5 pays).

### 5. Vue Architecture & soutenance (`components/ArchitectureView.tsx`)

Cette vue présente le pipeline complet en 5 étapes, la formule du score de sévérité et de l'indice PCI estimé, ainsi que le volet sécurité et edge computing.

---

## Lancement en local

```bash
npm install
npm run dev
```

L'application est accessible sur [http://localhost:3000](http://localhost:3000).

Pour tester le build de production :

```bash
npm run build
npm run start
```


---

## Déploiement sur Vercel

J'ai choisi d'exécuter l'inférence ONNX **entièrement côté client**, dans le navigateur (WebAssembly). Ce choix présente plusieurs avantages :

- aucune limite de taille de payload serverless : les images ne sont jamais envoyées au serveur ;
- confidentialité des données d'inspection ;
- compatibilité directe avec le plan gratuit de **Vercel**.

Le fichier `vercel.json` configure le cache HTTP du CDN pour `/models/best.onnx` (42,7 Mo) et `/samples/*`.

### Option A — Avec la CLI Vercel (la plus rapide)

```bash
npm i -g vercel
vercel login
vercel --prod
```

Ces commandes sont à exécuter dans le dossier `roadscan/`, qui contient `package.json` et `vercel.json`.

### Option B — Avec GitHub et le dashboard Vercel

1. J'initialise le dépôt dans `roadscan/` et je le pousse sur GitHub :
   ```bash
   git init
   git add .
   git commit -m "RoadScan AI - Application complète"
   git branch -M main
   git remote add origin https://github.com/Ch123-droid/roadscan-ai.git

   git push -u origin main
   ```
   Le fichier `public/models/best.onnx` pèse environ 42,7 Mo, donc moins de 100 Mo : il passe sur GitHub sans Git LFS.
2. Sur [vercel.com](https://vercel.com), je clique sur **Add New Project**, j'importe mon dépôt, je vérifie que le framework détecté est **Next.js**, puis je clique sur **Deploy**.

vercel curl https://roadscan-rho.vercel.app