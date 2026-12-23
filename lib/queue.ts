import "server-only";
import { nowIso, q, run, uid } from "./db";

export type AgentJob = {
  id: string;
  user_id: string;
  kind: string;
  status: string;
  attempts: number;
  max_attempts: number;
  payload: string | null;
  result: string | null;
  error: string | null;
  run_at: string;
  created_at: string;
  updated_at: string;
};

/** File d'attente des agents (reprise automatique avec backoff). */
export async function createAgentJob(input: {
  userId: string;
  kind: string;
  status?: "queued" | "sent" | "running" | "done" | "failed";
  attempts?: number;
  maxAttempts?: number;
  payload?: unknown;
  runAt?: string;
  error?: string | null;
}): Promise<string> {
  const id = uid();
  const now = nowIso();
  await run(
    `INSERT INTO agent_jobs (id, user_id, kind, status, attempts, max_attempts, payload, result, error, run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    [
      id,
      input.userId,
      input.kind,
      input.status ?? "queued",
      input.attempts ?? 0,
      input.maxAttempts ?? 3,
      input.payload === undefined ? null : JSON.stringify(input.payload),
      input.error ?? null,
      input.runAt ?? now,
      now,
      now,
    ],
  );
  return id;
}

export async function getDueAgentJobs(now = nowIso(), limit = 10): Promise<AgentJob[]> {
  return q<AgentJob>(
    "SELECT * FROM agent_jobs WHERE status = 'queued' AND run_at <= ? ORDER BY run_at ASC LIMIT ?",
    [now, limit],
  );
}

export async function claimAgentJob(id: string): Promise<boolean> {
  const updated = await run(
    "UPDATE agent_jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'queued'",
    [nowIso(), id],
  );
  return updated === 1;
}

export async function finishAgentJob(
  id: string,
  fields: { status: "sent" | "done" | "failed"; result?: unknown; error?: string | null },
): Promise<void> {
  await run("UPDATE agent_jobs SET status = ?, result = ?, error = ?, updated_at = ? WHERE id = ?", [
    fields.status,
    fields.result === undefined ? null : JSON.stringify(fields.result),
    fields.error ?? null,
    nowIso(),
    id,
  ]);
}

export async function requeueAgentJob(id: string, runAt: string, error: string): Promise<void> {
  await run("UPDATE agent_jobs SET status = 'queued', run_at = ?, error = ?, updated_at = ? WHERE id = ?", [
    runAt,
    error.slice(0, 500),
    nowIso(),
    id,
  ]);
}

export async function latestJobForUser(userId: string, kind: string): Promise<AgentJob | null> {
  const rows = await q<AgentJob>(
    "SELECT * FROM agent_jobs WHERE user_id = ? AND kind = ? AND status IN ('sent','running') ORDER BY created_at DESC LIMIT 1",
    [userId, kind],
  );
  return rows[0] ?? null;
}

/** Met à jour le dernier job envoyé au workflow (rapport retour). */
export async function updateLatestJobForUser(
  userId: string,
  kind: string,
  fields: { status: "done" | "failed"; result?: unknown; error?: string | null },
): Promise<void> {
  const job = await latestJobForUser(userId, kind);
  if (!job) return;
  await finishAgentJob(job.id, fields);
}
