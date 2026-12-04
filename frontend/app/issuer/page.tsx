import type { Metadata } from "next";
import { IssuerPanel } from "@/components/issuer/issuer-panel";

export const metadata: Metadata = { title: "Issuer" };

export default function IssuerPage() {
  return (
    <div className="space-y-8">
      <header className="animate-slide-up space-y-3 rounded-2xl border border-white/80 bg-white/80 p-6 shadow-[0_18px_40px_-28px_rgb(11_29_58/0.35)] backdrop-blur sm:p-8">
        <p className="eyebrow">Issuer workspace</p>
        <h1 className="text-3xl font-bold tracking-tight text-navy-900">Issuer dashboard</h1>
        <p className="max-w-2xl leading-relaxed text-slate-600">
          For approved issuers only. Register and revoke actions are checked by the wallet and by the contract.
        </p>
        <p className="text-sm text-slate-500">
          Nothing is sent until you confirm it in your wallet. Certificate files are never uploaded; only their
          fingerprints are recorded on the Sepolia test network.
        </p>
      </header>
      <IssuerPanel />
    </div>
  );
}
