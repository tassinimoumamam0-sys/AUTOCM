"use server";

import { redirect } from "next/navigation";
import { authenticate, createSession, destroySession, registerUser } from "@/lib/auth";
import { getSettings, log } from "@/lib/data";
import { getLocale } from "@/lib/i18n";
import { str } from "@/lib/util";

export async function loginAction(formData: FormData): Promise<void> {
  const email = str(formData.get("email"));
  const password = str(formData.get("password"));
  if (!email || !password) redirect("/login?error=invalid");
  const user = await authenticate(email, password);
  if (!user) redirect("/login?error=invalid");
  await createSession(user.id);
  const settings = await getSettings(user.id);
  redirect(settings ? "/app" : "/onboarding");
}

export async function signupAction(formData: FormData): Promise<void> {
  const name = str(formData.get("name"));
  const email = str(formData.get("email"));
  const password = str(formData.get("password"));
  const locale = await getLocale();
  if (!str(formData.get("consent"))) redirect("/signup?error=consent");
  const result = await registerUser(email, password, name, locale);
  if (result.error) redirect(`/signup?error=${result.error}`);
  if (!result.user) redirect("/signup?error=generic");
  await createSession(result.user.id);
  await log(result.user.id, "account", "Compte créé.");
  redirect("/onboarding");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/");
}
