import type { Metadata } from "next";
import { IssuerPanel } from "@/components/issuer/issuer-panel";

export const metadata: Metadata = { title: "Issuer" };

export default function IssuerPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Issuer dashboard</h1>
        <p className="text-slate-600">
          For approved issuers only. Register and revoke actions are checked by the wallet and by the contract.
        </p>
      </header>
      <IssuerPanel />
    </div>
  );
}
