"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { str } from "@/lib/util";

export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = str(formData.get("locale")) === "en" ? "en" : "fr";
  const next = str(formData.get("next"), "/");
  const jar = await cookies();
  jar.set("autocm_locale", locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  redirect(next.startsWith("/") ? next : "/");
}
