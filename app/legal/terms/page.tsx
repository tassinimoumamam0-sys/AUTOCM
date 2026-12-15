import type { Metadata } from "next";

export const metadata: Metadata = { title: "Conditions d'utilisation" };

const sections: { title: string; body: string }[] = [
  {
    title: "1. Objet",
    body: "AutoCM fournit un service en ligne de génération, planification, publication et réponse automatisée sur les réseaux sociaux. Le service est fourni « en l'état », avec des évolutions régulières.",
  },
  {
    title: "2. Compte",
    body: "Vous devez fournir des informations exactes et protéger vos identifiants. Un compte est personnel. Vous êtes responsable des contenus publiés depuis vos comptes connectés et devez disposer des droits nécessaires sur les images téléversées.",
  },
  {
    title: "3. Limites et quotas",
    body: "Pour respecter les règles des plateformes et maîtriser les coûts, AutoCM applique des quotas de publications par jour et de réponses par heure. Ces quotas peuvent évoluer. Un usage abusif peut entraîner une suspension.",
  },
  {
    title: "4. Contenus sensibles",
    body: "L'agent met en attente les promotions et prix, plaintes graves, sujets politiques, juridiques ou sensibles, prises de position et cas douteux. Vous êtes responsable de la validation et de la publication de ces contenus. AutoCM ne garantit pas l'exactitude des textes générés : relisez avant validation.",
  },
  {
    title: "5. Réseaux sociaux",
    body: "La connexion aux réseaux repose sur les API officielles de Meta (Facebook, Instagram), LinkedIn et Google (YouTube), via OAuth 2.0. Vous respectez les conditions d'utilisation de chaque réseau. AutoCM peut suspendre la publication d'un réseau en cas de restriction imposée par la plateforme.",
  },
  {
    title: "6. Propriété intellectuelle",
    body: "Vous conservez vos contenus et vos marques. AutoCM conserve ses logiciels, interfaces et modèles. Les textes générés peuvent être utilisés librement par vous dans le cadre du service.",
  },
  {
    title: "7. Disponibilité et responsabilité",
    body: "AutoCM vise une disponibilité élevée mais ne garantit pas un service sans interruption. Dans la limite permise par la loi, la responsabilité d'AutoCM est limitée aux sommes versées au cours des 12 derniers mois.",
  },
  {
    title: "8. Résiliation",
    body: "Vous pouvez supprimer votre compte à tout moment depuis « Mon compte ». AutoCM peut suspendre un compte en cas de violation de ces conditions, de non-paiement ou d'usage illicite.",
  },
  {
    title: "9. Droit applicable",
    body: "Ces conditions sont régies par le droit français. En cas de litige, une solution amiable sera recherchée avant toute action judiciaire.",
  },
];

export default function TermsPage() {
  return (
    <article className="space-y-7">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Conditions d&apos;utilisation</h1>
        <p className="mt-2 text-sm text-slate-500">Dernière mise à jour : décembre 2026</p>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Ces textes sont des modèles. Faites-les relire par un professionnel avant la mise en production.
      </div>
      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-semibold text-slate-900">{section.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{section.body}</p>
        </section>
      ))}
    </article>
  );
}
