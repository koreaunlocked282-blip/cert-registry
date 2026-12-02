import Link from "next/link";
import { ConfigNotice } from "@/components/ui/config-notice";

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Check whether a document is registered</h1>
        <p className="max-w-2xl text-slate-700">
          Certificates are fingerprinted with SHA-256 and the fingerprints are recorded on a public blockchain. Anyone can
          check a document against the registry. Your file is hashed in your browser and is never uploaded.
          Original certificates are never stored on-chain. Only their SHA-256 fingerprints are recorded.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/verify" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
            Verify a document
          </Link>
          <Link href="/how-it-works" className="rounded-md border border-slate-300 px-4 py-2 text-sm">
            How it works
          </Link>
        </div>
      </section>
      <ConfigNotice />
      <section className="grid gap-4 sm:grid-cols-3">
        <Card title="VALID" body="This exact file is registered and not revoked. It does not confirm the document is genuine." />
        <Card title="REVOKED" body="This exact file was registered, then revoked by its issuer." />
        <Card title="NOT FOUND" body="No registration exists for this exact file." />
      </section>
      <p className="text-sm text-slate-600">
        This is a Sepolia test-network build. Issuing and revoking are limited to approved issuer wallets, and both are
        disabled until the registry contract is configured.
      </p>
    </div>
  );
}

function Card({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-slate-600">{body}</p>
    </div>
  );
}
