# C. Architecture des 9 agents et flux de données

## C.1 Vue d'ensemble

Tout le pipeline vit dans `scripts/agents/*.mjs` (ESM pur, sans dépendance npm, testable avec `node --test`). L'application Next.js importe les mêmes modules (contrôle QA des posts, rédaction des scripts) et le workflow GitHub Actions exécute le rendu lourd (voix, FFmpeg, upload).

| # | Agent | Module | Entrées | Sorties |
|---|-------|--------|---------|---------|
| 1 | Veille & Viralité (Researcher) | `scripts/agents/researcher.mjs` | sujets de marque, `TREND_RSS_FEEDS`, langue | liste de tendances notées (`TrendItem[]`) |
| 2 | Scénariste Rétention (Scriptwriter) | `scripts/agents/scriptwriter.mjs` | tendance, marque, **durée exacte**, plateforme | `ScriptPlan` : hook 0-3 s, tension, rebondissements, CTA/cliffhanger, scènes minutées + prompts visuels |
| 3 | Directeur Artistique (Visual) | `scripts/agents/visual.mjs` | scènes, **Character Sheet Nova**, avatar, format | images par scène (Gemini image → Pollinations → PNG/SVG Nova) |
| 4 | Miniature (Thumbnail) | `scripts/agents/thumbnail.mjs` | titre, texte court, image de fond, format | miniature SVG/PNG, contraste et lisibilité contrôlés |
| 5 | Posts Images (Image Post Creator) | `scripts/agents/imageposts.mjs` | **nombre d'images**, style, sujet, avatar | carrousel de N visuels + légende + hashtags |
| 6 | Voix-Off (Voiceover) | `scripts/agents/voiceover.mjs` | scènes, langue, débit cible | plan TTS neuronal (edge-tts / Piper), taux ajusté par scène, **jamais espeak par défaut** |
| 7 | Montage (Editor) | `scripts/agents/editor.mjs` | scènes, images, plan voix, format, durée cible | plan FFmpeg : zoompan Ken Burns, xfade, sous-titres ASS dynamiques, `-t` exact |
| 8 | SEO & Distribution (Publisher) | `scripts/agents/publisher.mjs` | script, planification (heures, fuseau, fréquence, file), mode | titre/description/tags bornés, créneau ISO, publication ou file d'attente |
| 9 | QA & Conformité (QA Guard) | `scripts/agents/qa.mjs` | tout le paquet + historique | verdict `pass` / `revise` / `block` + correctifs + raisons |

Orchestrateur : `scripts/agents/orchestrator.mjs` (boucle QA, mode dry-run, rapport final).
Adaptateur cloud : `scripts/auto-youtube.mjs` (GitHub Actions : récupère le job, appelle l'orchestrateur, rend la vidéo, publie, renvoie le rapport).

## C.2 Schéma de flux de données (avec boucle de rejet QA)

```mermaid
flowchart TD
    S[Settings utilisateur<br/>durée exacte, nb images, style, planning, mode brouillon, dry-run] --> R1
    CRON[Cron Vercel / bouton Générer maintenant / workflow 5 h] --> ORCH

    subgraph ORCH[Orchestrateur scripts/agents/orchestrator.mjs]
        R1[1. Researcher<br/>RSS gratuits → tendances notées] --> R2
        R2[2. Scriptwriter<br/>Gemini + durée exacte<br/>hook 0-3 s · tension · twist · CTA] --> R3
        R3[3. Visual<br/>Character Sheet Nova + avatar<br/>Gemini image → Pollinations → PNG/SVG Nova] --> R4
        R4[4. Thumbnail<br/>Nova + texte court + contraste] --> R5
        R5[5. Image Post Creator<br/>N images + style → carrousel] --> R6
        R6[6. Voiceover<br/>edge-tts neuronal, débit calé sur la durée] --> R7
        R7[7. Editor<br/>Ken Burns · xfade · ASS · -t exact] --> R8
        R8[8. Publisher<br/>SEO + créneau + file d'attente] --> R9
        R9[9. QA & Policy Guard]
        R9 -- "pass" --> OUT[Publication réelle<br/>ou dry-run sans envoi]
        R9 -- "revise (corrections)" --> FB[Boucle de rejet<br/>max 2 révisions]
        FB -- "correctifs injectés<br/>dans le prompt" --> R2
        FB -- "toujours en échec" --> DRAFT[Brouillon / bloqué<br/>statut draft + raison]
        R9 -- "block (risque élevé)" --> DRAFT
    end

    R4 --> TH[Asset miniature]
    R8 --> Q[(agent_jobs<br/>file + retries backoff)]
    OUT --> API[POST /api/automation/youtube<br/>ou publication directe]
    API --> DB[(Turso : posts, activity_log,<br/>agent_jobs, assets)]
    DRAFT --> DB
    DB --> UI[Calendrier / Journal / Réglages]
```

## C.3 Boucle de rejet de l'Agent QA

1. L'Agent 9 renvoie `{verdict, checks[], reasons[], fixes[]}`.
2. `block` (contenu haineux, violence, contenu réutilisé, hors durée au-delà de la tolérance, marque interdite, spam massif) : **arrêt immédiat**, le contenu part en brouillon (`posts.status = 'draft'`) avec la raison ; rien n'est publié.
3. `revise` (hashtags excessifs, doublon partiel, chiffre/prix non sourcé, miniature peu lisible, débit de sous-titres trop rapide, scène désynchronisée) : retour à l'Agent 2 (Scénariste) avec la liste `fixes` ajoutée au prompt, puis nouvelle passe complète. Maximum **2 révisions** ; au-delà → brouillon.
4. `pass` : l'Agent 8 publie (ou programme) ; en mode brouillon/validation, l'envoi vidéo se fait en `private` et le post est marqué `ready` (à valider).
5. Chaque verdict est journalisé (`activity_log`, types `agent_qa_pass`, `agent_qa_revise`, `agent_qa_block`, `agent_dry_run`) et attaché au post (`posts.meta` JSON : script, QA, miniature, carrousel).

## C.4 Contrôles de l'Agent QA

| Famille | Contrôle | Sévérité |
|---------|----------|----------|
| Durée | somme des scènes = durée cible ± 0,5 s ; scènes contiguës ; durée finale FFmpeg = cible | block |
| Synchro audio/vidéo | chaque scène a une voix, durée estimée après taux dans ± 20 % de la scène | revise |
| Sous-titres | 1-2 lignes, ≤ 38 caractères/ligne, taille ≥ 4,5 % du petit côté, ≥ 1 s par carte, ≤ 17 car./s | revise |
| Miniature | ≤ 4 mots, contraste ≥ 4,5:1, dimensions valides, texte lisible | revise |
| Contenu dupliqué / réutilisé | hash du script absent des 30 derniers posts, recouvrement < 60 %, prompts visuels variés | block / revise |
| Droits & marques | mots interdits, marques tierces dans le titre/narration, aucun fait/prix/date inventé | revise |
| Spam & hashtags | ≤ 3 hashtags YouTube / 5 TikTok, pas de doublon, pas de MAJUSCULES abusives, pas de clickbait | revise |
| Anti-strike | haine, harcèlement, violence, sexuel, automutilation, drogue, désinformation santé/politique | block |
| Editorial | langue, ton, sujet de marque, format vertical/horizontal, âge/contenu pour enfants | revise |

## C.5 File d'attente, retries et dry-run

- Table `agent_jobs` : `id, user_id, kind, status, attempts, max_attempts, payload, result, error, run_at, created_at, updated_at`.
- Un échec de déclenchement GitHub (réseau/5xx) crée un job `queued` avec `run_at = maintenant + backoff` (2 min, 5 min, 15 min ; 3 tentatives max). Le tick cron réessaie les jobs dus.
- Chaque workflow renvoie `status`, `qa`, `dryRun` ; l'API met à jour le job (`done` / `failed`) et crée le post (`published`, `ready` ou `draft`).
- **Dry-run** : case « Mode simulation » dans Réglages (colonne `settings.dry_run`) ou variable globale `AGENTS_DRY_RUN=1`. Le pipeline complet tourne (recherche, script, images, voix, montage, QA), mais **aucun envoi réseau vers les réseaux** ; le rapport indique `dryRun: true`, la durée, le verdict QA et les actions prévues. Les posts ne sont pas publiés par `publishDuePosts`.

## C.6 Réglages utilisateur (interface)

Ajoutés dans **Réglages › Agents IA & vidéo** :
- `video_duration` : durée exacte en secondes (15, 30, 60, 90, 180, 300 ou valeur libre ; bornée par la plateforme : 8-600 s YouTube, 5-600 s TikTok, 3-90 s Reels).
- `video_aspect` : `9:16` (Short/Reel/TikTok) ou `16:9` (YouTube classique).
- `image_count` : 1 à 10 images par post/carrousel.
- `image_style` : photoréaliste, illustration, cinématique, minimaliste, vibrant, aquarelle.
- `dry_run` : simulation sans publication.
- Le mode **Auto / Validation** existant sert d'interrupteur brouillon/revue.

## C.7 Multi-plateformes

`scripts/agents/platform-rules.mjs` décrit les profils YouTube, YouTube Shorts, TikTok, Facebook Reels, Instagram, LinkedIn (format, durée min/max, longueur de légende, hashtags, nombre d'images max). Les agents produisent un paquet adapté à la plateforme cible. Aujourd'hui, seule la publication **YouTube** est active (OAuth + API officielles) ; TikTok, Facebook Reels, Instagram et LinkedIn sont préparés (profils, formats, planification) mais leur publication reste désactivée tant que les applications développeur ne sont pas validées (voir A et B). Aucun faux succès : la publication renvoie « manuel requis » avec le motif.

## C.8 Structure des fichiers

```
docs/agents/
  A-INVENTAIRE.md · B-GUIDE-CLES.md · C-ARCHITECTURE.md · README.md
scripts/agents/
  platform-rules.mjs  gemini.mjs  nova.mjs  researcher.mjs  scriptwriter.mjs
  visual.mjs  thumbnail.mjs  imageposts.mjs  voiceover.mjs  editor.mjs
  publisher.mjs  qa.mjs  orchestrator.mjs  render-worker.mjs
  *.test.mjs (un fichier de test par agent + orchestrateur)
scripts/agents/render-worker.mjs ← voix edge-tts/Piper, clips FFmpeg, miniature PNG
scripts/auto-youtube.mjs      ← adaptateur GitHub Actions
lib/agents-bridge.ts          ← pont serveur (importe les agents, clés utilisateur, Turso)
lib/queue.ts                  ← file agent_jobs (retries backoff)
```

## C.9 Mode d'emploi des tests et du dry-run

```bash
npm test                         # tests unitaires des 9 agents + orchestrateur
AGENTS_DRY_RUN=1 node scripts/agents/orchestrator.mjs --demo
node scripts/auto-youtube.mjs    # avec CRON_SECRET dans l'environnement (dry-run si le job le demande)
```
