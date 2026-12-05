import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Politique relative aux articles virtuels | Moshi",
  description: "Conditions d'achat et d'utilisation des coins et cadeaux virtuels Moshi.",
};

export default function VirtualItemsPolicyPage() {
  return (
    <main className="min-h-[100dvh] bg-[#F7F5FC] px-4 py-6 text-[#17152D]">
      <div className="mx-auto max-w-2xl">
        <Link href="/wallet/coins" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-violet-700"><ArrowLeft size={17}/> Retour à la recharge</Link>
        <article className="rounded-3xl bg-white p-5 shadow-sm sm:p-8">
          <h1 className="text-2xl font-black">Politique relative aux articles virtuels</h1>
          <p className="mt-2 text-xs text-gray-500">Version de travail — à faire valider par un professionnel du droit avant publication définitive.</p>
          <section className="mt-6 space-y-5 text-sm leading-7 text-gray-700">
            <div><h2 className="font-extrabold text-[#17152D]">1. Nature des coins</h2><p>Les coins sont des unités virtuelles utilisables dans Moshi pour envoyer des cadeaux virtuels pendant les lives. Ils ne constituent ni une monnaie, ni un dépôt, ni un moyen de paiement externe et ne peuvent pas être convertis en espèces ou transférés hors de Moshi.</p></div>
            <div><h2 className="font-extrabold text-[#17152D]">2. Achat et confirmation</h2><p>Le paiement est traité par le prestataire Mobile Money affiché au moment de l'achat. Les coins ne sont crédités qu'après confirmation du paiement par le serveur Moshi. Une demande en attente ne constitue pas une preuve de paiement.</p></div>
            <div><h2 className="font-extrabold text-[#17152D]">3. Remboursements</h2><p>Les achats de coins sont définitifs et non remboursables, sauf lorsque la loi applicable impose un remboursement ou un autre recours. En cas de débit sans crédit correspondant, contacte l'assistance Moshi avec la référence de transaction.</p></div>
            <div><h2 className="font-extrabold text-[#17152D]">4. Bonus et cadeaux promotionnels</h2><p>Les coins bonus et les cadeaux offerts sont soumis aux conditions et dates affichées dans l'offre au moment de l'achat. Les cadeaux différés ne deviennent disponibles qu'à l'heure indiquée dans le sac. Chaque cadeau promotionnel expire à la date indiquée et disparaît ensuite du sac.</p></div>
            <div><h2 className="font-extrabold text-[#17152D]">5. Utilisation et suspension</h2><p>Les coins peuvent uniquement servir à envoyer les cadeaux virtuels proposés dans Moshi. Moshi peut suspendre une transaction en cas de suspicion de fraude, d'erreur technique ou d'utilisation contraire aux conditions générales, dans le respect de la loi applicable.</p></div>
            <div><h2 className="font-extrabold text-[#17152D]">6. Assistance</h2><p>Pour toute question sur une recharge, contacte l'assistance depuis le Centre d'aide Moshi en communiquant la référence de paiement. Ne communique jamais ton code PIN Mobile Money ou un code secret à un tiers.</p></div>
          </section>
        </article>
      </div>
    </main>
  );
}
