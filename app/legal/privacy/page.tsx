import type { Metadata } from "next";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "1. Qui sommes-nous",
    body: (
      <p>
        AutoCM est un service de gestion de réseaux sociaux assistée par intelligence artificielle. Le
        responsable de traitement est l&apos;éditeur d&apos;AutoCM. Contact : contact@autocm.app.
      </p>
    ),
  },
  {
    title: "2. Données collectées",
    body: (
      <ul>
        <li>Compte : nom, adresse email, mot de passe chiffré, identifiant Google si vous utilisez cette option.</li>
        <li>Marque et réglages : nom de marque, activité, description, site, public, ton, sujets, horaires, règles de réponse.</li>
        <li>Contenus : publications, images et logos téléversés, commentaires et messages reçus.</li>
        <li>Connexions sociales : identifiants de comptes et jetons OAuth fournis par Meta, LinkedIn et Google, conservés chiffrés dans notre base Turso. AutoCM ne stocke jamais de mot de passe de réseau social.</li>
        <li>Usage : journal des actions, statistiques de publication, adresse IP et journaux techniques pour la sécurité.</li>
      </ul>
    ),
  },
  {
    title: "3. Finalités et bases légales",
    body: (
      <p>
        Les données servent à exécuter le contrat (générer et publier vos contenus, répondre aux messages),
        à respecter nos obligations légales, à sécuriser le service (intérêt légitime) et, si vous l&apos;activez,
        à envoyer des rapports par email. Vous pouvez retirer votre consentement à tout moment.
      </p>
    ),
  },
  {
    title: "4. Sous-traitants",
    body: (
      <p>
        Nous faisons appel à des prestataires pour l&apos;hébergement (Vercel), la base de données (Turso),
        l&apos;IA (Google Gemini), l&apos;envoi d&apos;emails (Resend) et, lorsque vous connectez un réseau, aux API
        officielles de Meta, LinkedIn et Google. Chacun reçoit uniquement les données nécessaires à sa mission.
        Les jetons sociaux sont conservés chiffrés côté serveur et ne sont jamais exposés au navigateur.
      </p>
    ),
  },
  {
    title: "5. Durée de conservation",
    body: (
      <p>
        Les données du compte sont conservées tant que le compte existe. La suppression du compte efface les
        publications, images, réglages, connexions et journaux associés. Les journaux techniques peuvent être
        conservés jusqu&apos;à 12 mois pour la sécurité.
      </p>
    ),
  },
  {
    title: "6. Vos droits",
    body: (
      <p>
        Vous pouvez accéder à vos données, les corriger, les exporter ou les supprimer depuis la page « Mon
        compte », ou en écrivant à contact@autocm.app. Vous pouvez aussi saisir l&apos;autorité de protection des
        données de votre pays.
      </p>
    ),
  },
  {
    title: "7. Cookies",
    body: (
      <p>
        AutoCM utilise un cookie de session strictement nécessaire (authentification) et un cookie de
        préférence de langue. Aucun cookie publicitaire n&apos;est utilisé.
      </p>
    ),
  },
  {
    title: "8. Sécurité",
    body: (
      <p>
        Le service utilise HTTPS, des sessions signées, des mots de passe hachés, une isolation des données par
        utilisateur et des quotas. Aucun système n&apos;est infaillible : signalez toute faiblesse à
        contact@autocm.app.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <article className="space-y-7">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Politique de confidentialité</h1>
        <p className="mt-2 text-sm text-slate-500">Dernière mise à jour : décembre 2026</p>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Ces textes sont des modèles. Faites-les relire par un professionnel avant la mise en production.
      </div>
      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-semibold text-slate-900">{section.title}</h2>
          <div className="mt-2 text-sm leading-relaxed text-slate-600 [&_li]:ml-5 [&_li]:list-disc [&_li]:py-0.5">
            {section.body}
          </div>
        </section>
      ))}
    </article>
  );
}
