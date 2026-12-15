import "server-only";
import { cookies } from "next/headers";
import type { Locale } from "./types";
import { dictionaries, type TranslationKey } from "./dictionaries";

export type { TranslationKey };
export { translate, toneOptions } from "./dictionaries";

export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  return jar.get("autocm_locale")?.value === "en" ? "en" : "fr";
}

export async function getDict(): Promise<{ locale: Locale; t: (key: TranslationKey) => string }> {
  const locale = await getLocale();
  return { locale, t: (key) => dictionaries[locale][key] ?? String(key) };
}
