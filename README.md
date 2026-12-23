# AutoCM

Community manager IA multi-utilisateurs, 100 % gratuit et 100 % cloud. Chaque personne crée son compte, configure son agent, connecte sa chaîne YouTube et laisse l'agent générer et publier des vidéos automatiquement, répondre aux commentaires et mesurer les statistiques.

Tout est réel : aucune simulation. Si une clé manque, l'action est refusée avec un message clair.

Stack : Next.js 15 (App Router), React 19, Tailwind CSS 4, base libSQL/Turso, sessions signées (`jose`), mots de passe hachés (scrypt), IA via Google Gemini, YouTube via YouTube Data API v3, emails via Resend, connexion Google OAuth.

## Réseaux

- **YouTube : disponible.** Connexion OAuth 2.0 réelle, jetons (`access_token` et `refresh_token`) chiffrés (AES-256-GCM) dans Turso, publication de vidéos et statistiques réelles (vues, likes, commentaires).
- **Facebook, Instagram, LinkedIn : « Bientôt disponible ».** Les logos restent visibles sur « Mes comptes » et le tableau de bord, avec un badge et un bouton désactivé. Aucune connexion OAuth Meta ou LinkedIn n'est active pour le moment.

## Variables d'environnement Vercel

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | URL publique, sans slash final (`https://autocm-three.vercel.app`) | Oui |
| `AUTH_SECRET` | Signature des sessions et chiffrement des jetons (32+ caractères, stable) | Oui |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Base en ligne | Oui |
| `GEMINI_API_KEY` | Scripts vidéo, titres, descriptions, réponses (Google Gemini) | Oui |
| `GEMINI_MODEL` | Modèle Gemini (défaut `gemini-3.5-flash-lite`) | Non |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Client OAuth Google existant : connexion Google + YouTube Data API v3 | Oui pour YouTube |
| `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` | Client OAuth séparé pour YouTube (facultatif) | Non |
| `RESEND_API_KEY` / `EMAIL_FROM` | Rapports et alertes email (`EMAIL_FROM=onboarding@resend.dev`) | Oui pour les emails |
| `CRON_SECRET` | Protège `/api/cron`, `/api/cron/tick` et `/api/automation/youtube` | Oui en production |
| `GITHUB_ACTIONS_TOKEN` | Jeton GitHub fin avec permission `Actions: Read and write` pour déclencher le workflow vidéo | Oui pour l'automatisation |
| `GITHUB_OWNER` / `GITHUB_REPO` | Compte et dépôt GitHub du projet (ex. `moncompte` / `autocm`) | Oui pour l'automatisation |
| `GITHUB_REF` | Branche du workflow (défaut `main`) | Non |

`PIXABAY_API_KEY` n'est pas dans Vercel : il se met dans les secrets GitHub pour le workflow.

## Secrets GitHub (Settings → Secrets and variables → Actions)

| Secret | Rôle |
| --- | --- |
| `GEMINI_API_KEY` | Génération du script, du titre, de la description et des tags |
| `PIXABAY_API_KEY` | Visuels gratuits (vidéos ou photos). Sans clé, fond dégradé de secours |
| `CRON_SECRET` | Même valeur que dans Vercel : lecture des tâches et retour du résultat |

Variables GitHub facultatives (`vars`) : `AUTOCM_APP_URL` (défaut `https://autocm-three.vercel.app`), `GEMINI_MODEL`.

## Clés API gratuites à obtenir

1. **Google Gemini** — clé sur https://aistudio.google.com/apikey. Palier gratuit, sans carte bancaire. Quotas par minute et par jour.
2. **Google Cloud (YouTube Data API v3)** — https://console.cloud.google.com/apis/library/youtube.googleapis.com. Activer « YouTube Data API v3 », réutiliser le client OAuth Web existant (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) et ajouter l'URI de redirection :
   `https://autocm-three.vercel.app/api/auth/social/youtube/callback`.
   En mode « Testing », ajouter les comptes Google autorisés comme testeurs (le jeton de rafraîchissement expire alors au bout de 7 jours : reconnecter YouTube).
3. **Visuels** — plus besoin de Pixabay : les agents génèrent les images IA du personnage **Nova** (bleu) dans le cloud. Image par défaut : Pollinations (gratuit, sans clé) ; secours : Hugging Face (`HF_TOKEN` gratuit) ; Gemini image reste optionnel et payant. Tout le rendu (images, voix, FFmpeg) tourne dans GitHub Actions : rien sur l'ordinateur de l'utilisateur, y compris depuis un téléphone. L'ancienne clé Pixabay reste acceptée dans Réglages › Clés API mais n'est plus utilisée.

> Guide exhaustif des clés, scopes, variables et pièges : [`docs/agents/B-GUIDE-CLES.md`](docs/agents/B-GUIDE-CLES.md). Inventaire : [`docs/agents/A-INVENTAIRE.md`](docs/agents/A-INVENTAIRE.md). Architecture : [`docs/agents/C-ARCHITECTURE.md`](docs/agents/C-ARCHITECTURE.md).
4. **GitHub** — jeton fin sur https://github.com/settings/personal-access-tokens/new : accès au dépôt AutoCM (repository access = `Only select repositories`), permission `Actions` en lecture/écriture. Ce jeton sert à déclencher le workflow (`GITHUB_ACTIONS_TOKEN`). S'il est manquant, le déploiement peut utiliser `GITHUB_TOKEN` de l'intégration Vercel/GitHub ou un jeton créé par toi ; le workflow `.github/workflows/auto-youtube.yml` doit être présent sur la branche `main`.
5. **Turso** — base déjà créée (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`).
6. **Resend** — déjà configuré (`onboarding@resend.dev` n'envoie qu'à l'adresse du titulaire du compte tant qu'aucun domaine n'est vérifié).

## Automatisation vidéo YouTube toutes les 5 heures (100 % cloud)

1. Le cron externe (cron-job.org) appelle toutes les 5 heures :
   `GET https://autocm-three.vercel.app/api/cron` avec l'en-tête `Authorization: Bearer <CRON_SECRET>`.
2. `/api/cron` exécute le tick AutoCM (publications, commentaires, statistiques) puis déclenche à distance le workflow GitHub Actions via l'API GitHub (`workflow_dispatch`), au plus une fois toutes les 5 heures par utilisateur.
3. Le workflow `.github/workflows/auto-youtube.yml` tourne sur les serveurs Linux de GitHub (FFmpeg, edge-tts, rsvg-convert) et exécute les **9 agents** (`scripts/agents/`) :
   - **Veille & Viralité** : flux RSS gratuits (Google News RSS + `TREND_RSS_FEEDS`) → tendances notées, sujets à risque filtrés ;
   - **Scénariste Rétention** : hook 0-3 s, tension, rebondissement(s), CTA/cliffhanger, scènes minutées sur la **durée exacte** choisie (15, 30, 60, 90, 300 s ou libre) ;
   - **Directeur artistique** : images IA cohérentes avec le Character Sheet fixe de **Nova (bleu)** + avatar, format 9:16 ou 16:9 (Gemini image → Pollinations → PNG Nova local) ;
   - **Miniature** : SVG contrasté (texte court ≤ 4 mots, contraste ≥ 4,5:1) converti en PNG et envoyé avec la vidéo ;
   - **Posts images** : carrousels de **1 à 10 images** selon le nombre et le **style** choisis, légendés ;
   - **Voix-off neuronale** : edge-tts (Denise/Henri, Aria/Guy), débit calé par scène ; Piper en repli optionnel ; **espeak robotique désactivé par défaut** ;
   - **Montage** : Ken Burns (zoom/pan), transitions xfade, sous-titres ASS dynamiques lisibles, calage strict `-t <durée exacte>` ;
   - **SEO & Distribution** : titre/description/tags bornés par plateforme, créneau selon heures/fuseau/fréquence, file d'attente avec reprise (backoff 2/5/15 min) ;
   - **QA & Conformité** : durée, synchro voix/scènes, lisibilité sous-titres/miniature, doublons/contenu réutilisé, marques, faits/prix, hashtags, règles anti-strike. Verdict `pass` / `revise` (renvoi au scénariste, max 2 révisions) / `block` (brouillon, rien n'est publié) ;
   - publie sur YouTube Data API v3 (en `private` en mode Validation, `public` en mode Auto) ou simule en **dry-run** ;
   - renvoie le résultat à `POST /api/automation/youtube` (calendrier, Journal, file `agent_jobs`).
4. Le workflow a aussi sa propre planification (`cron: "0 */5 * * *"`) dans GitHub Actions.
5. Réglages utilisateur (**Réglages › Agents IA & vidéo**) : durée exacte, format 9:16/16:9, nombre d'images (1-10), style, mode simulation (dry-run). Le mode **Validation** envoie les vidéos en privé (statut « Prêt à publier ») et met les posts à valider en attente/brouillon.

Tests des agents : `npm test` (52 tests, `node --test`, sans dépendance). Démonstration dry-run : `npm run agents:demo` (ou `node scripts/agents/orchestrator.mjs`).

Le bouton « Générer maintenant » du tableau de bord exécute le tick et déclenche aussi le workflow si votre chaîne YouTube est connectée.

Vercel Hobby garde un cron quotidien de secours (`0 8 * * *` dans `vercel.json`) sur `/api/cron`.

## Sécurité

- `CRON_SECRET` est obligatoire : sans en-tête `Authorization: Bearer <CRON_SECRET>`, `/api/cron`, `/api/cron/tick` et `/api/automation/youtube` répondent 401 (ou 503 si le secret n'est pas configuré).
- Les jetons OAuth ne sortent que vers le workflow GitHub protégé par `CRON_SECRET`, sur HTTPS. `AUTH_SECRET` doit rester stable, sinon les jetons Turso deviennent illisibles.
- Mots de passe hachés (scrypt), sessions HttpOnly, isolation par `user_id`, suppression totale du compte.
- Les vidéos publiées restent sous votre responsabilité ; Gemini reçoit la consigne de ne jamais inventer de prix, dates, promotions ou faits.

## Démarrage local

```bash
npm install
npm run db:init
npm run dev
```

## Architecture

- `app/api/cron` et `app/api/cron/tick` : tick protégé par `CRON_SECRET`.
- `app/api/automation/youtube` : tâches et retours du workflow GitHub Actions (protégé par `CRON_SECRET`).
- `app/api/auth/social/[provider]` : OAuth YouTube (Meta et LinkedIn renvoient « bientôt disponible »).
- `.github/workflows/auto-youtube.yml` + `scripts/auto-youtube.mjs` + `scripts/agents/render-worker.mjs` : rendu vidéo cloud.
- `scripts/agents/*.mjs` : les 9 agents (researcher, scriptwriter, visual, thumbnail, imageposts, voiceover, editor, publisher, qa) + orchestrateur et tests.
- `lib/agents-bridge.ts` : pont serveur (QA des posts, carrousels IA, spécifications vidéo, dry-run). `lib/queue.ts` : file `agent_jobs` avec reprises.
- `lib/automation.ts` : déclenchement `workflow_dispatch` (limite 5 h) et reprise des jobs en attente.
- `lib/ai.ts` : Gemini (publications, réponses, détection des cas sensibles).
- `lib/social.ts`, `lib/oauth.ts`, `lib/crypto.ts`, `lib/agent.ts`, `lib/db.ts` : YouTube, OAuth, chiffrement, agent, Turso.
