# B. Guide « Où et comment obtenir chaque clé »

Chaque fiche donne : le portail, le chemin exact, les permissions/scopes, les variables `.env`, et les pièges.

## 1. Google Gemini (texte) — `GEMINI_API_KEY`
- Portail : https://aistudio.google.com/apikey
- Chemin : « Get API key » → « Create API key » → choisir/créer un projet Google Cloud → copier la clé `AIza...`.
- Variables : `GEMINI_API_KEY=...`, `GEMINI_MODEL=gemini-3.5-flash-lite`.
- Chaque utilisateur peut aussi saisir sa propre clé dans AutoCM : **Réglages › Clés API** (stockée chiffrée dans `user_api_keys`, prioritaire sur la clé serveur).
- Pièges :
  - Un modèle retiré renvoie **404** : le code bascule automatiquement sur `gemini-flash-lite-latest` puis `gemini-3.5-flash`. Ne pas revenir à `gemini-2.5-flash` (retiré).
  - Le palier gratuit impose des quotas **par minute** (RPM) et **par jour** (RPD) : en cas de 429, la file d'attente réessaie plus tard (backoff) et le log indique le quota.
  - La génération d'**images** n'est pas incluse dans le palier gratuit : HTTP 429 « quota/billing » (vérifié le 23/12/2026). Facturez la clé ou laissez le repli local Nova.

## 2. Google Cloud OAuth + YouTube Data API v3 — `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Portail : https://console.cloud.google.com/
- Chemin :
  1. **APIs & Services › Library** → chercher « YouTube Data API v3 » → **Enable**.
  2. **APIs & Services › OAuth consent screen** : type External (ou Internal), ajouter votre email comme testeur, scopes `youtube.upload` et `youtube.force-ssl` (nécessaires pour vidéos, miniatures et posts).
  3. **APIs & Services › Credentials › Create credentials › OAuth client ID** → type **Web application**.
  4. **Authorized redirect URIs** : `https://autocm-three.vercel.app/api/auth/social/youtube/callback` (et `https://<votre-domaine>/api/auth/social/youtube/callback`). Pour la connexion Google : `https://autocm-three.vercel.app/api/auth/google/callback`.
  5. Copier Client ID / Client secret.
- Variables : `GOOGLE_CLIENT_ID=...`, `GOOGLE_CLIENT_SECRET=...` (ou `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` pour un client séparé).
- Pièges :
  - **redirect_uri_mismatch** : l'URL de callback doit être identique au caractère près (https, domaine `autocm-three.vercel.app`, pas de slash final). C'est la cause n°1 des échecs OAuth.
  - L'application OAuth en mode « Testing » expire les jetons de test après 7 jours → repasser en « In production » ou reconnecter YouTube.
  - `AUTH_SECRET` doit rester **stable** : le changer rend les jetons OAuth stockés illisibles (message « reconnectez YouTube »).
  - Quota YouTube : 10 000 unités/jour ; `videos.insert` ≈ 1 600 unités → ~6 envois/jour par projet. Un projet Google Cloud = un quota partagé.
  - `posts.insert` / `posts.imageUpload` (posts texte/photo) : accès **pilote** sur projets approuvés jusqu'en 2027 ; sinon 403 → le post passe en statut « Prêt à publier » (téléchargement de l'image fourni).
  - Les vidéos envoyées avec une chaîne neuve peuvent être bloquées en vérification : d'où le mode brouillon/validation (envoi en `private`).

## 3. GitHub Actions — `GITHUB_ACTIONS_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_REF`
- Portail : https://github.com/settings/personal-access-tokens/new
- Chemin : « Fine-grained token » → Repository access : **Only select repositories** → `AUTOCM` → Permissions : **Actions: Read and write** ; **Contents: Read** (pour le checkout du workflow) ; **Variables/Secrets** non requis pour le dispatch → Generate token.
- Variables (Vercel) : `GITHUB_ACTIONS_TOKEN=github_pat_...`, `GITHUB_OWNER=tassinimoumamam0-sys`, `GITHUB_REPO=AUTOCM`, `GITHUB_REF=main`.
- Secrets GitHub (Settings → Secrets and variables → Actions) : `CRON_SECRET`, `GEMINI_API_KEY` (optionnel si clé perso utilisateur), `PIXABAY_API_KEY` (legacy).
- Variable GitHub : `AUTOCM_APP_URL=https://autocm-three.vercel.app`.
- Pièges :
  - Le workflow doit exister sur la branche `GITHUB_REF` et contenir `on: workflow_dispatch`.
  - Un jeton classique sans scope `workflow`/`repo` renvoie 403.
  - Limite de 65 535 octets pour les entrées `workflow_dispatch` : le script est envoyé en base64 et contrôlé (`MAX_DISPATCH_INPUT_CHARS`).
  - Les dépôts privés consomment les minutes gratuites ; un dépôt public est gratuit.

## 4. Turso (base libSQL) — `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
- Portail : https://app.turso.tech → **Create Database** → choisir une région proche → **Connect** → onglet « libSQL client » / token.
- Variables : `TURSO_DATABASE_URL=libsql://<db>-<org>.turso.io`, `TURSO_AUTH_TOKEN=eyJ...`.
- Pièges : ne pas confondre URL `libsql://` et URL `https://` du dashboard ; régénérer le token si « 401 Unauthorized » ; les colonnes manquantes sont ajoutées automatiquement au démarrage (`addColumnIfMissing`).

## 5. Vercel — `NEXT_PUBLIC_APP_URL` + variables
- Portail : https://vercel.com → projet `autocm` → **Settings › Environment Variables**.
- Variables : `NEXT_PUBLIC_APP_URL=https://autocm-three.vercel.app`, `AUTH_SECRET`, `CRON_SECRET`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `GITHUB_ACTIONS_TOKEN/OWNER/REPO/REF`. Optionnelles : `IMAGE_PROVIDER`, `AGENTS_DRY_RUN`, `TREND_RSS_FEEDS`, `GEMINI_IMAGE_MODEL`.
- Pièges : modifier une variable exige un **redéploiement** ; `NEXT_PUBLIC_APP_URL` doit être le domaine de production (URLs signées Instagram, callbacks OAuth, rapports du workflow).

## 6. Resend — `RESEND_API_KEY`, `EMAIL_FROM`
- Portail : https://resend.com/api-keys → **Create API Key** (permission Sending).
- Variables : `RESEND_API_KEY=re_...`, `EMAIL_FROM=onboarding@resend.dev` pour tester, puis `AutoCM <contact@votredomaine>` après vérification DNS du domaine (SPF/DKIM).
- Pièges : sans domaine vérifié, Resend n'envoie qu'à l'adresse du compte ; quota gratuit 100/jour.

## 7. Flux RSS (Agent Veille) — aucune clé
- Google News RSS (généré par le code) : `https://news.google.com/rss/search?q=<sujet>&hl=fr&gl=FR&ceid=FR:fr` (remplacer `hl/gl/ceid` pour l'anglais : `hl=en-US&gl=US&ceid=US:en`).
- Flux libres conseillés : `https://www.reddit.com/r/<subreddit>/top/.rss?t=day` (sous-réddits modérés), `https://feeds.bbci.co.uk/news/rss.xml`, `https://www.franceinfo.fr/titres.rss`, flux d'un média de votre niche.
- Variable : `TREND_RSS_FEEDS=https://...,https://...` (séparés par des virgules).
- Pièges : certains sites bloquent les requêtes sans User-Agent (le code en envoie un) ; les titres sont utilisés comme **inspiration** (pas de copie), l'Agent QA refuse les faits inventés et les marques ; les sujets violents/politiques/santé sont filtrés.

## 8. edge-tts (voix neuronale) — aucune clé
- Installation (workflow) : `python3 -m pip install --upgrade edge-tts`.
- Test local : `edge-tts --list-voices`, `edge-tts --voice fr-FR-DeniseNeural --text "Bonjour" --write-media test.mp3`.
- Variable optionnelle : `TTS_VOICE=fr-FR-DeniseNeural` (défaut : Denise/Henri en fr, Aria/Guy en en).
- Pièges : service non officiel, peut limiter ou changer sans préavis ; prévoir `TTS_FALLBACK=piper` (installer `piper-tts` + un modèle `.onnx` dans le workflow) ou laisser échouer proprement (pas de voix robotique). `espeak-ng` n'est **pas** utilisé par défaut.

## 9. Piper (repli voix locale, optionnel) — aucune clé
- Dépôt : https://github.com/rhasspy/piper
- Installation : `pip install piper-tts`, télécharger `fr_FR-siwis-medium.onnx` + `.json` (Hugging Face `rhasspy/piper-voices`), variable `PIPER_MODEL=/chemin/modele.onnx`, `TTS_FALLBACK=piper`.
- Pièges : téléchargement du modèle (~60 Mo) à chaque run GitHub si non mis en cache ; voix de qualité correcte mais moins expressive que edge-tts.

## 10. FFmpeg, rsvg-convert, polices — aucune clé
- Installation (workflow) : `sudo apt-get install -y ffmpeg espeak-ng fonts-dejavu-core fonts-liberation librsvg2-bin`.
- Pièges : `libx264` + `aac` nécessaires ; `zoompan` peut produire une vidéo plus longue que prévu → le montage applique `-t <durée exacte>` et l'Agent QA vérifie la durée réelle via `ffprobe`.

## 11. Images IA cloud gratuites — `IMAGE_PROVIDER=pollinations` puis `HF_TOKEN`
- Aucune inscription : `https://image.pollinations.ai/prompt/<prompt encodé>?width=1080&height=1920&model=flux&nologo=true`.
- Variable : `IMAGE_PROVIDER=pollinations`.
- **Second fournisseur cloud gratuit** : Hugging Face Inference (`HF_TOKEN`). Compte gratuit sur https://huggingface.co/settings/tokens → token « Read » → secret GitHub `HF_TOKEN` (et variable Vercel si besoin). Modèle par défaut : `black-forest-labs/FLUX.1-schnell`.
- Ordre du code : Pollinations → Hugging Face (si `HF_TOKEN`) → erreur claire. **Aucun rendu sur l'ordinateur de l'utilisateur.** `IMAGE_PROVIDER=local` (rendu Nova en mémoire) existe encore pour les tests, mais il s'exécute dans le runner GitHub Actions.
- Pièges : Pollinations est gratuit sans clé mais **sans SLA** (timeout 90 s) ; Hugging Face a un quota gratuit mensuel limité. Pour un volume garanti : facturer Gemini image (`GEMINI_IMAGE_MODEL`).

## 12. TikTok Content Posting API (non activé) — `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`
- Portail : https://developers.tiktok.com → **Manage apps › Connect an app**.
- Ajouter les produits **Login Kit** et **Content Posting API** ; scopes `user.info.basic`, `video.upload`, `video.publish` ; redirect URI `https://<domaine>/api/auth/social/tiktok/callback`.
- Sandbox : test avec des comptes testeurs ; production : **soumettre l'application à audit** (délai variable).
- Pièges : audit obligatoire avant publication publique ; `video.publish` exige une politique de confidentialité et une URL de site ; jetons à rafraîchir (`refresh_token`, 365 jours).

## 13. Meta Graph API — Facebook Reels / Instagram (non activé) — `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`
- Portail : https://developers.facebook.com → **My Apps › Create App** (type Business).
- Produits : **Facebook Login for Business**, **Instagram Graph API** (ou **Instagram API with Facebook Login**).
- Permissions : `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`.
- Redirect URI OAuth : `https://<domaine>/api/auth/social/facebook/callback` dans Facebook Login › Settings.
- Pièges : **App Review** obligatoire pour publier sur un compte non-admin ; compte Instagram **Business/Créateur** lié à une Page ; les Reels exigent une URL vidéo publique HTTPS ; jetons Page longue durée à renouveler ; quota de publication (25 posts/24 h par IG).

## 14. LinkedIn (non activé) — `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`
- Portail : https://www.linkedin.com/developers/apps → **Create app** (associer une Page LinkedIn).
- Produits à demander : **Share on LinkedIn** (`w_member_social`) et **Sign In with LinkedIn using OpenID Connect** (`openid`, `profile`).
- Redirect URI : `https://<domaine>/api/auth/social/linkedin/callback` dans l'onglet **Auth**.
- Pièges : vérification de l'entreprise/Page requise pour l'accès en production ; le paramètre `LinkedIn-Version` (AAAAMM) doit être une version active (défaut code : `202506`).

## 15. Pixabay (legacy) — `PIXABAY_API_KEY`
- Portail : https://pixabay.com/api/docs/ → clé visible dans « Parameters » une fois connecté.
- Plus utilisé par les nouveaux agents ; le champ reste dans Réglages › Clés API pour les anciennes publications.

## 16. Secrets internes — `AUTH_SECRET`, `CRON_SECRET`
- Génération : `openssl rand -hex 32` (ou toute chaîne aléatoire de 32+ caractères).
- `AUTH_SECRET` : signature des sessions + chiffrement AES-GCM des jetons OAuth et des clés API. **Ne jamais le changer sans reconnecter les comptes.**
- `CRON_SECRET` : en-tête `Authorization: Bearer <secret>` pour `/api/cron`, `/api/automation/youtube` et le cron Vercel (`vercel.json`). Le même que le secret GitHub Actions.

## 17. Checklist de mise en service (ordre conseillé)
1. `AUTH_SECRET`, `CRON_SECRET` dans Vercel (et `CRON_SECRET` dans GitHub Secrets).
2. Turso → URL + token dans Vercel.
3. Gemini clé texte → `GEMINI_API_KEY` (Vercel + GitHub Secrets + Réglages › Clés API utilisateur).
4. Google Cloud → activer YouTube Data API v3 → créer le client OAuth Web avec les 3 redirect URIs → `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` dans Vercel.
5. GitHub fine-grained token (Actions: rw) → `GITHUB_ACTIONS_TOKEN` dans Vercel ; `AUTOCM_APP_URL` en variable GitHub.
6. Optionnel : `HF_TOKEN` (images cloud gratuites de secours), facturation Gemini image ; `TTS_FALLBACK=piper` ; `TREND_RSS_FEEDS`.
6 bis. Réglages › Rythme : l'agent envoie seul **15 publications par jour** et vous soumet **5 propositions à valider** (20 au maximum).
7. Tester en **mode simulation** (Réglages › Agents IA › Mode simulation, ou `AGENTS_DRY_RUN=1`) : aucun envoi réel, rapport détaillé dans Journal.
8. Passer en mode **Validation** (brouillon) pour les premiers envois réels, puis « Auto » quand l'Agent QA bloque correctement.
