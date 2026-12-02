import type { Metadata } from "next";
import { ConfigNotice } from "@/components/ui/config-notice";
import { VerifyPanel } from "@/components/verification/verify-panel";

export const metadata: Metadata = { title: "Verify" };

export default function VerifyPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Verify a document</h1>
        <p className="text-slate-600">Read-only. No wallet is needed to verify.</p>
      </header>
      <ConfigNotice />
      <VerifyPanel />
    </div>
  );
}
