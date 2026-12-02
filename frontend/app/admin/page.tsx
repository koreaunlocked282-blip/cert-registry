import type { Metadata } from "next";
import { AdminPanel } from "@/components/admin/admin-panel";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Admin dashboard</h1>
        <p className="text-slate-600">
          Only the registry admin wallet can approve or remove issuers. The contract enforces this on every call.
        </p>
      </header>
      <AdminPanel />
    </div>
  );
}
