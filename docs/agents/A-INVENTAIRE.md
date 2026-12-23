# A. Inventaire exhaustif — clés, tokens, identifiants et dépendances

Statut : **Gratuit** = aucun paiement requis ; **Freemium** = palier gratuit limité, palier payant optionnel ; **Payant** = carte bancaire / facturation obligatoire pour l'usage visé.
Vérifié le 23 décembre 2026.

## A.1 Clés, tokens et identifiants

| # | Élément | Rôle dans les 9 agents | Variable d'environnement | Statut |
|---|---------|------------------------|-------------------------|--------|
| 1 | Clé API Google Gemini (texte) | Recherche d'angle, Scénariste, SEO, QA, rédaction des posts | `GEMINI_API_KEY` (+ clé perso par utilisateur : `user_api_keys.gemini_api_key`) | Freemium — palier gratuit, quotas par minute/jour ; pas de carte requise pour le palier gratuit |
| 2 | Gemini image (Nano Banana / `gemini-*-flash-image`) | Directeur artistique (Nova), Miniatures, Posts images | `GEMINI_IMAGE_MODEL` (optionnel) + même `GEMINI_API_KEY` | **Payant** — test réel du 23/12/2026 : HTTP 429 « quota/billing » sans facturation activée ; aucun palier gratuit vérifié |
| 3 | Fournisseur d'images IA de repli (optionnel) | Directeur artistique si Gemini image indisponible | `IMAGE_PROVIDER=pollinations` | Gratuit — sans clé, quota non garanti, pas de SLA ; à activer explicitement |
| 4 | Repli local Nova (PNG/SVG généré en code) | Directeur artistique, Miniatures, Posts images | aucune | Gratuit — 0 clé, 0 réseau, toujours disponible |
| 5 | Flux RSS Google News (recherche par mot-clé) | Agent 1 Veille & Viralité | aucune (URL construite dans le code) | Gratuit — pas de clé |
| 6 | Flux RSS personnalisés | Agent 1 Veille & Viralité | `TREND_RSS_FEEDS` (URLs séparées par des virgules) | Gratuit |
| 7 | Base Turso (libSQL) | Stockage réglages, posts, file d'attente, logs, assets | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Freemium — offre gratuite (stockage/lectures), pas de carte pour démarrer |
| 8 | Projet Vercel | Hébergement Next.js, routes cron/API | (`NEXT_PUBLIC_APP_URL`) | Freemium — plan Hobby gratuit |
| 9 | GitHub Actions | Exécution du montage vidéo cloud (FFmpeg, edge-tts) | — | Freemium — minutes gratuites (illimitées sur dépôt public, quota mensuel sur dépôt privé) |
| 10 | Jeton GitHub fin (fine-grained PAT) | Déclenchement `workflow_dispatch` du pipeline vidéo | `GITHUB_ACTIONS_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_REF` | Gratuit |
| 11 | Google Cloud OAuth (client Web) | Connexion Google + connexion chaîne YouTube | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (ou `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`) | Gratuit |
| 12 | YouTube Data API v3 | Publication vidéos (`videos.insert`), miniatures (`thumbnails.set`), posts texte/photo (`posts.insert` — pilote) | jetons OAuth stockés chiffrés dans `social_accounts` | Gratuit dans le quota (10 000 unités/jour ; un envoi vidéo ≈ 1 600 unités). API `posts` : réservée aux projets pilotes approuvés (403 sinon) |
| 13 | edge-tts (voix neuronales) | Agent 6 Voix-Off | `TTS_VOICE` (optionnel) | Gratuit, open-source, sans clé ; service Microsoft Edge non contractuel, peut changer |
| 14 | Piper (voix locale neuronale, optionnel) | Repli voix si edge-tts échoue | `TTS_FALLBACK=piper` | Gratuit, open-source, auto-hébergé (modèle .onnx à télécharger) |
| 15 | FFmpeg / ffprobe | Agent 7 Montage (Ken Burns, transitions, sous-titres, durée exacte) | — | Gratuit, open-source |
| 16 | rsvg-convert (librsvg2-bin) | Conversion SVG → PNG (miniature, visuels de repli) | — | Gratuit, open-source |
| 17 | Polices DejaVu Sans / Liberation | Sous-titres et miniatures lisibles | — | Gratuit, licence libre |
| 18 | Pixabay | **N'est plus utilisé par les agents** (remplacé par la génération IA + repli Nova). Champ conservé pour compatibilité | `PIXABAY_API_KEY` (legacy) | Gratuit (clé gratuite) — legacy |
| 19 | Resend | Emails de rapport / alerte / échec | `RESEND_API_KEY`, `EMAIL_FROM` | Freemium — 100 emails/jour, 3 000/mois ; `onboarding@resend.dev` pour tester |
| 20 | TikTok Content Posting API | Publication TikTok (vidéo / photo) | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | Gratuit mais **audit d'application obligatoire** ; non activé dans AutoCM aujourd'hui |
| 21 | Meta Graph API (Facebook Reels, Instagram) | Publication Facebook Reels / Instagram | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | Gratuit mais **App Review + Page/IG Business** requis ; non activé aujourd'hui |
| 22 | LinkedIn API | Publication LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | Gratuit mais produit « Share on LinkedIn » à activer ; non activé aujourd'hui |
| 23 | Secrets internes | Signature sessions, chiffrement jetons, protection cron | `AUTH_SECRET`, `CRON_SECRET` | Gratuit — générés par vous (`openssl rand -hex 32`) |
| 24 | Réglages de simulation | Mode dry-run global ou par utilisateur | `AGENTS_DRY_RUN=1` (global) ou case « Mode simulation » dans Réglages | Gratuit |

## A.2 Dépendances logicielles

| Dépendance | Usage | Statut |
|------------|-------|--------|
| Node.js ≥ 20 (workflow) / 22+ (local) | Orchestration des agents (`scripts/agents/*.mjs`), tests `node --test` | Gratuit |
| Python 3 + `edge-tts` (pip) | Synthèse vocale neuronale dans GitHub Actions | Gratuit |
| `ffmpeg`, `ffprobe` (apt) | Encodage vidéo, Ken Burns, xfade, incrustation ASS | Gratuit |
| `librsvg2-bin`, `fonts-dejavu-core`, `fonts-liberation` (apt) | SVG → PNG, polices | Gratuit |
| `piper-tts` (pip, optionnel) | Voix locale neuronale de repli | Gratuit |
| Next.js 15 / React 19 / Tailwind 4 (déjà installés) | Interface et routes API | Gratuit (open-source) |
| `@libsql/client` (déjà installé) | Accès Turso | Gratuit (open-source) |

## A.3 Ce qui coûte ou peut coûter

- **Génération d'images IA via Gemini** : payante (429 sans facturation). Le système fonctionne sans elle avec deux services **cloud gratuits** : Pollinations (sans clé) puis Hugging Face (`HF_TOKEN`). Tout s'exécute dans GitHub Actions : aucun FFmpeg, edge-tts ou script sur l'ordinateur de l'utilisateur, y compris depuis un téléphone.
- **Voix neuronales** : edge-tts est gratuit mais non officiel ; Piper est gratuit et auto-hébergé. `espeak-ng` (robotique) est **désactivé par défaut** pour respecter l'exigence « pas de voix robotique ».
- **YouTube** : gratuit dans le quota quotidien ; l'API des posts texte/photo est en pilote (403 sinon → post « Prêt à publier »).
- **TikTok / Meta / LinkedIn** : gratuits mais nécessitent une validation d'application ; tant qu'elle n'est pas obtenue, les agents produisent le contenu et le planifient, et la publication renvoie « manuel requis » sans échouer silencieusement.
