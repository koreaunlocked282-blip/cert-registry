import type { Metadata } from "next";
import { AdminPanel } from "@/components/admin/admin-panel";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <div className="space-y-8">
      <header className="animate-slide-up space-y-3 rounded-2xl border border-white/80 bg-white/80 p-6 shadow-[0_18px_40px_-28px_rgb(11_29_58/0.35)] backdrop-blur sm:p-8">
        <p className="eyebrow">Registry administration</p>
        <h1 className="text-3xl font-bold tracking-tight text-navy-900">Admin dashboard</h1>
        <p className="max-w-2xl leading-relaxed text-slate-600">
          Only the registry admin wallet can approve or remove issuers. The contract enforces this on every call.
        </p>
        <p className="text-sm text-slate-500">
          Each change is reviewed here first. Nothing is sent until you confirm it in your wallet, and every change is
          written to the Sepolia test network.
        </p>
      </header>
      <AdminPanel />
    </div>
  );
}
