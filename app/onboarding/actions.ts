"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getSettings, log, saveSettings } from "@/lib/data";
import { DEFAULT_SETTINGS, parseSettingsForm, settingsToInput } from "@/lib/defaults";

export async function saveOnboarding(formData: FormData): Promise<void> {
  const user = await requireUser();
  const existing = await getSettings(user.id);
  const base = existing ? settingsToInput(existing) : DEFAULT_SETTINGS;
  const input = parseSettingsForm(formData, base);
  if (!input.brand_name || !input.activity) {
    redirect("/onboarding?error=missing");
  }
  await saveSettings(user.id, input);
  await log(
    user.id,
    "settings",
    existing ? "Réglages de l'agent mis à jour." : "Configuration initiale de l'agent terminée.",
  );
  redirect("/app?setup=done");
}
