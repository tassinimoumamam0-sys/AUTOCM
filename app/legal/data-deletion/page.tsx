export default function DataDeletionPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold mb-4">Suppression de vos données</h1>
      <p className="mb-4">
        AutoCM permet à tout utilisateur de supprimer l&apos;intégralité de ses données à tout moment.
      </p>
      <h2 className="text-lg font-semibold mt-6 mb-2">Comment demander la suppression</h2>
      <ol className="list-decimal pl-6 space-y-2">
        <li>
          Connectez-vous à votre compte sur <strong>autocm-three.vercel.app</strong>, puis ouvrez
          <strong> Profil</strong> et cliquez sur « Supprimer mon compte ».
        </li>
        <li>
          Confirmez la suppression en saisissant <code>SUPPRIMER</code>. Toutes les données associées
          (publications, assets, comptes sociaux, clés API, logs) sont effacées de la base Turso.
        </li>
        <li>
          Les jetons OAuth stockés sont chiffrés ; leur suppression suit celle du compte. Vous pouvez aussi
          révoquer l&apos;accès directement depuis les paramètres de votre compte Google / Meta / LinkedIn / TikTok.
        </li>
      </ol>
      <h2 className="text-lg font-semibold mt-6 mb-2">Contact</h2>
      <p>
        Pour toute question relative à vos données, contactez-nous via l&apos;adresse email associée à votre compte.
        Nous traitons les demandes sous 30 jours.
      </p>
    </main>
  );
}
