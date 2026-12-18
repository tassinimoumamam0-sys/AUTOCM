import "server-only";
import { q } from "./db";
import { getActiveAccounts, getSettings, getUserById, listSchedulableUsers, log } from "./data";
import { aiConfiguredForUser, generateVideoScript } from "./ai";
import { freshYouTubeToken } from "./social";
import { envValue } from "./env";
import type { Settings, SocialAccount, User } from "./types";

const DISPATCH_COOLDOWN_MS = 5 * 3600_000;
const WORKFLOW_FILE = "auto-youtube.yml";
// Limite GitHub : 65 535 octets pour l'ensemble des entrées workflow_dispatch.
const MAX_DISPATCH_INPUT_CHARS = 60_000;

export type YouTubeDispatchResult = {
  dispatched: boolean;
  users: number;
  reason?: string;
  title?: string;
};

type Candidate = { user: User; settings: Settings; account: SocialAccount };

export function githubActionsConfigured(): boolean {
  return Boolean(
    envValue("GITHUB_ACTIONS_TOKEN") && envValue("GITHUB_OWNER") && envValue("GITHUB_REPO"),
  );
}

async function findCandidates(opts: {
  userId?: string;
  force?: boolean;
}): Promise<{ candidates: Candidate[]; skippedByCooldown: number; unreadableUsers: string[] }> {
  const sources = opts.userId
    ? await (async () => {
        const user = await getUserById(opts.userId!);
        const settings = await getSettings(opts.userId!);
        return user && settings ? [{ user, settings }] : [];
      })()
    : await listSchedulableUsers();

  const since = new Date(Date.now() - DISPATCH_COOLDOWN_MS).toISOString();
  const candidates: Candidate[] = [];
  const unreadableUsers: string[] = [];
  let skippedByCooldown = 0;

  for (const { user, settings } of sources) {
    if (settings.agent_paused === 1) continue;
    const accounts = await getActiveAccounts(user.id);
    const account = accounts.find((item) => item.platform === "youtube");
    if (!account) continue;
    if (!account.access_token && !account.refresh_token) {
      // Jeton stocké mais illisible (AUTH_SECRET modifié) : il faut reconnecter YouTube.
      const raw = await q<{ access_token: string | null; refresh_token: string | null }>(
        "SELECT access_token, refresh_token FROM social_accounts WHERE user_id = ? AND platform = 'youtube' LIMIT 1",
        [user.id],
      );
      if (raw[0] && (raw[0].access_token || raw[0].refresh_token)) unreadableUsers.push(user.id);
      continue;
    }
    if (!opts.force) {
      const rows = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM activity_log WHERE user_id = ? AND type = 'youtube_dispatch' AND created_at >= ?",
        [user.id, since],
      );
      if ((rows[0]?.n ?? 0) > 0) {
        skippedByCooldown += 1;
        continue;
      }
    }
    candidates.push({ user, settings, account });
  }
  return { candidates, skippedByCooldown, unreadableUsers };
}

/**
 * Génère le sujet, le titre, la description, les tags et le script vidéo avec Gemini,
 * puis déclenche à distance le workflow GitHub Actions `.github/workflows/auto-youtube.yml`
 * (workflow_dispatch) en lui passant le script encodé en base64.
 *
 * Le workflow lit ensuite le jeton YouTube rafraîchi depuis Turso via
 * `GET /api/automation/youtube` (protégé par CRON_SECRET), assemble le MP4 avec
 * FFmpeg et le publie sur YouTube. Sans option `force`, au plus un déclenchement
 * toutes les 5 heures par utilisateur.
 */
export async function dispatchYouTubeAutomation(
  opts: { userId?: string; force?: boolean } = {},
): Promise<YouTubeDispatchResult> {
  if (!githubActionsConfigured()) {
    return { dispatched: false, users: 0, reason: "github_not_configured" };
  }
  const owner = envValue("GITHUB_OWNER");
  const repo = envValue("GITHUB_REPO");
  const ref = envValue("GITHUB_REF") || "main";
  const token = envValue("GITHUB_ACTIONS_TOKEN");

  const { candidates, skippedByCooldown, unreadableUsers } = await findCandidates(opts);
  if (candidates.length === 0) {
    if (unreadableUsers.length > 0) {
      const since = new Date(Date.now() - DISPATCH_COOLDOWN_MS).toISOString();
      for (const userId of unreadableUsers) {
        const recent = await q<{ n: number }>(
          "SELECT COUNT(*) AS n FROM activity_log WHERE user_id = ? AND type = 'youtube_dispatch_error' AND created_at >= ?",
          [userId, since],
        );
        if ((recent[0]?.n ?? 0) === 0) {
          await log(
            userId,
            "youtube_dispatch_error",
            "Jeton YouTube illisible ou absent : reconnectez votre chaîne YouTube dans Mes comptes (le jeton enregistré ne peut plus être déchiffré).",
            "error",
          );
        }
      }
      return { dispatched: false, users: 0, reason: "youtube_token" };
    }
    return {
      dispatched: false,
      users: 0,
      reason: skippedByCooldown > 0 ? "cooldown" : "no_eligible_user",
    };
  }

  const outcomes = await Promise.all(
    candidates.map(
      async (candidate): Promise<{ ok: boolean; reason?: string; title?: string }> => {
        const { user, settings, account } = candidate;

        if (!(await aiConfiguredForUser(user.id))) {
          await log(
            user.id,
            "youtube_generation_error",
            "Génération vidéo impossible : aucune clé Gemini n'est configurée. Ajoutez votre clé dans Réglages › Clés API.",
            "error",
          );
          return { ok: false, reason: "ai_not_configured" };
        }

        const script = await generateVideoScript(settings);
        if (!script) {
          await log(
            user.id,
            "youtube_generation_error",
            "Échec de génération du script vidéo avec Gemini (clé refusée, quota atteint ou réponse vide). Vérifiez votre clé dans Réglages › Clés API.",
            "error",
          );
          return { ok: false, reason: "gemini_failed" };
        }

        // Rafraîchit le jeton YouTube depuis Turso ; le workflow le récupérera via l'API.
        const accessToken = await freshYouTubeToken(account);
        if (!accessToken) {
          await log(
            user.id,
            "youtube_dispatch_error",
            "Jeton YouTube indisponible : reconnectez la chaîne YouTube.",
            "error",
          );
          return { ok: false, reason: "youtube_token" };
        }

        const scriptB64 = Buffer.from(JSON.stringify(script), "utf8").toString("base64");
        if (scriptB64.length > MAX_DISPATCH_INPUT_CHARS) {
          await log(
            user.id,
            "youtube_dispatch_error",
            "Script vidéo trop long pour le déclenchement GitHub Actions.",
            "error",
          );
          return { ok: false, reason: "script_too_large" };
        }

        try {
          const response = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${WORKFLOW_FILE}/dispatches`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                ref,
                inputs: {
                  user_id: user.id,
                  topic: script.topic.slice(0, 200),
                  script_b64: scriptB64,
                },
              }),
              signal: AbortSignal.timeout(20_000),
              cache: "no-store",
            },
          );
          if (!response.ok) {
            const detail = (await response.text().catch(() => "")).slice(0, 300);
            console.error("github workflow dispatch failed", response.status, detail);
            await log(
              user.id,
              "youtube_dispatch_error",
              `Déclenchement GitHub Actions impossible (${response.status}). Vérifiez GITHUB_ACTIONS_TOKEN, GITHUB_OWNER, GITHUB_REPO et GITHUB_REF.`,
              "error",
            );
            return { ok: false, reason: `github_${response.status}` };
          }
          await log(
            user.id,
            "youtube_dispatch",
            `Vidéo YouTube programmée : « ${script.title} » (sujet : ${script.topic}). Script généré par Gemini, génération du MP4 et publication par GitHub Actions.`,
          );
          return { ok: true, title: script.title };
        } catch (error) {
          console.error("github workflow dispatch error", error);
          await log(
            user.id,
            "youtube_dispatch_error",
            "Déclenchement GitHub Actions impossible (erreur réseau).",
            "error",
          );
          return { ok: false, reason: "github_network" };
        }
      },
    ),
  );

  const successes = outcomes.filter((outcome) => outcome.ok);
  const failure = outcomes.find((outcome) => !outcome.ok);
  return {
    dispatched: successes.length > 0,
    users: successes.length,
    title: successes[0]?.title,
    reason: successes.length > 0 ? undefined : (failure?.reason ?? "dispatch_failed"),
  };
}
