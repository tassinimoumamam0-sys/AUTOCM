import "server-only";
import { q } from "./db";
import { getActiveAccounts, listSchedulableUsers, log } from "./data";

const DISPATCH_COOLDOWN_MS = 5 * 3600_000;

export function githubActionsConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_ACTIONS_TOKEN?.trim() &&
      process.env.GITHUB_OWNER?.trim() &&
      process.env.GITHUB_REPO?.trim(),
  );
}

/**
 * Déclenche à distance le workflow GitHub Actions `.github/workflows/auto-youtube.yml`
 * (via workflow_dispatch). Au plus une fois toutes les 5 heures par utilisateur.
 */
export async function dispatchYouTubeAutomation(): Promise<{
  dispatched: boolean;
  users: number;
  reason?: string;
}> {
  if (!githubActionsConfigured()) {
    return { dispatched: false, users: 0, reason: "github_not_configured" };
  }
  const owner = process.env.GITHUB_OWNER!.trim();
  const repo = process.env.GITHUB_REPO!.trim();
  const ref = process.env.GITHUB_REF?.trim() || "main";
  const token = process.env.GITHUB_ACTIONS_TOKEN!.trim();

  const users = await listSchedulableUsers();
  const since = new Date(Date.now() - DISPATCH_COOLDOWN_MS).toISOString();
  const eligible: string[] = [];

  for (const { user, settings } of users) {
    if (settings.agent_paused === 1) continue;
    const accounts = await getActiveAccounts(user.id);
    if (!accounts.some((account) => account.platform === "youtube")) continue;
    const rows = await q<{ n: number }>(
      "SELECT COUNT(*) AS n FROM activity_log WHERE user_id = ? AND type = 'youtube_dispatch' AND created_at >= ?",
      [user.id, since],
    );
    if ((rows[0]?.n ?? 0) > 0) continue;
    eligible.push(user.id);
  }

  if (eligible.length === 0) {
    return { dispatched: false, users: 0, reason: "no_eligible_user" };
  }

  try {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/auto-youtube.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref, inputs: {} }),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      },
    );
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      for (const userId of eligible) {
        await log(
          userId,
          "youtube_dispatch_error",
          `Déclenchement GitHub Actions impossible (${response.status}). Vérifiez GITHUB_ACTIONS_TOKEN, GITHUB_OWNER, GITHUB_REPO et GITHUB_REF.`,
          "error",
        );
      }
      console.error("github workflow dispatch failed", response.status, detail);
      return { dispatched: false, users: eligible.length, reason: `github_${response.status}` };
    }
    for (const userId of eligible) {
      await log(
        userId,
        "youtube_dispatch",
        "Automatisation vidéo YouTube déclenchée (GitHub Actions).",
      );
    }
    return { dispatched: true, users: eligible.length };
  } catch (error) {
    console.error("github workflow dispatch error", error);
    return { dispatched: false, users: eligible.length, reason: "github_network" };
  }
}
