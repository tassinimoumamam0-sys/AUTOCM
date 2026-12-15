import Link from "next/link";
import { Logo } from "./logo";
import { Icon } from "./icons";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#0b1220] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(600px 400px at 20% 15%, rgba(99,102,241,0.35), transparent 65%), radial-gradient(500px 400px at 85% 80%, rgba(6,182,212,0.22), transparent 60%)",
          }}
        />
        <div className="relative">
          <Logo href="/" dark />
        </div>
        <div className="relative max-w-md">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-indigo-200">
            <Icon name="sparkles" className="h-3.5 w-3.5" />
            Community manager IA autonome
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Vous créez. <br />
            L&apos;agent publie, répond et mesure.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Un seul endroit pour vos réseaux. Vos règles, votre ton, votre validation sur les sujets sensibles.
          </p>
          <div className="mt-8 space-y-3">
            {[
              "Publications générées chaque jour",
              "Réponses dans le ton de votre marque",
              "Alertes avant toute réponse sensible",
            ].map((item) => (
              <div key={item} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
                  <Icon name="check" className="h-3.5 w-3.5" />
                </span>
                {item}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">
          © {new Date().getFullYear()} AutoCM. Vos données restent les vôtres.
        </p>
      </aside>

      <main className="flex min-h-screen flex-col px-5 py-8 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between lg:hidden">
          <Logo href="/" />
          <Link href="/" className="text-sm font-medium text-slate-500 hover:text-slate-900">
            Accueil
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
          <p className="mt-2 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-sm text-slate-500">{footer}</div>
        </div>
      </main>
    </div>
  );
}

export function GoogleButton({ label }: { label: string }) {
  return (
    <a href="/api/auth/google" className="btn-ghost w-full">
      <Icon name="google" className="h-4 w-4" />
      {label}
    </a>
  );
}

export function AuthError({ error }: { error?: string }) {
  if (!error) return null;
  const messages: Record<string, string> = {
    invalid: "Email ou mot de passe incorrect.",
    exists: "Un compte existe déjà avec cet email.",
    weak: "Le mot de passe doit contenir au moins 8 caractères.",
    email_invalid: "Entrez une adresse email valide.",
    consent: "Vous devez accepter les conditions d'utilisation.",
    google: "La connexion Google n'est pas encore configurée.",
    state: "La session Google a expiré. Réessayez.",
    generic: "Une erreur est survenue. Réessayez.",
  };
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{messages[error] ?? messages.generic}</span>
    </div>
  );
}
