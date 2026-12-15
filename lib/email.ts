import "server-only";
import type { Settings, User } from "./types";
import { escapeHtml } from "./util";

function configured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function sender(): string {
  return process.env.EMAIL_FROM?.trim() || "AutoCM <onboarding@resend.dev>";
}

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!configured()) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`,
      },
      body: JSON.stringify({
        from: sender(),
        to: [to],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function shell(title: string, body: string): string {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f5f8;padding:32px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e5e7eb">
    <p style="font-size:18px;font-weight:800;color:#0b1220;margin:0 0 18px">AutoCM</p>
    <h1 style="font-size:20px;color:#0b1220;margin:0 0 12px">${escapeHtml(title)}</h1>
    ${body}
    <p style="margin-top:24px;font-size:12px;color:#64748b">Rapport automatique de votre agent. Gérez vos notifications dans les réglages.</p>
  </div></div>`;
}

export async function sendSensitiveAlert(
  user: User,
  settings: Settings,
  detail: { author: string; body: string; reason: string },
): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const html = shell(
    "Un message attend votre validation",
    `<p style="color:#334155;font-size:14px;line-height:1.6">Un contenu sensible a été mis de côté pour <strong>${escapeHtml(settings.brand_name)}</strong>.</p>
     <p style="color:#334155;font-size:14px;line-height:1.6"><strong>Motif :</strong> ${escapeHtml(detail.reason)}</p>
     <blockquote style="border-left:3px solid #e11d48;margin:16px 0;padding:8px 14px;color:#475569;font-size:14px">${escapeHtml(detail.author)} : ${escapeHtml(detail.body)}</blockquote>
     <p><a href="${appUrl}/app/inbox" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:600">Ouvrir la boîte de réception</a></p>`,
  );
  return sendEmail(user.email, `[AutoCM] Validation requise — ${detail.reason}`, html);
}

export async function sendPublishFailure(
  user: User,
  settings: Settings,
  post: { content: string; platforms: string },
  reason: string,
): Promise<boolean> {
  if (!settings.notify_email) return false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const html = shell(
    "Une publication a échoué",
    `<p style="color:#334155;font-size:14px;line-height:1.6">Après une nouvelle tentative, la publication pour <strong>${escapeHtml(settings.brand_name)}</strong> n'a pas pu être envoyée.</p>
     <p style="color:#334155;font-size:14px;line-height:1.6"><strong>Réseaux :</strong> ${escapeHtml(post.platforms)}<br/><strong>Raison :</strong> ${escapeHtml(reason)}</p>
     <blockquote style="border-left:3px solid #e11d48;margin:16px 0;padding:8px 14px;color:#475569;font-size:14px">${escapeHtml(post.content.slice(0, 300))}</blockquote>
     <p><a href="${appUrl}/app/calendar" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:600">Ouvrir le calendrier</a></p>`,
  );
  return sendEmail(user.email, `[AutoCM] Échec de publication — ${reason}`, html);
}

export async function sendDailyReport(
  user: User,
  settings: Settings,
  summary: { published: number; scheduled: number; replies: number; problems: number },
): Promise<boolean> {
  if (!settings.notify_email) return false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const row = (label: string, value: string) =>
    `<tr><td style="padding:8px 0;color:#64748b;font-size:14px">${label}</td><td style="padding:8px 0;text-align:right;font-weight:700;color:#0b1220">${value}</td></tr>`;
  const html = shell(
    `Votre rapport quotidien — ${settings.brand_name}`,
    `<table style="width:100%;border-collapse:collapse">
      ${row("Publications publiées", String(summary.published))}
      ${row("Publications planifiées", String(summary.scheduled))}
      ${row("Réponses envoyées", String(summary.replies))}
      ${row("Problèmes", String(summary.problems))}
    </table>
    <p><a href="${appUrl}/app" style="display:inline-block;margin-top:18px;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:600">Voir le tableau de bord</a></p>`,
  );
  return sendEmail(user.email, `[AutoCM] Rapport du jour — ${settings.brand_name}`, html);
}
