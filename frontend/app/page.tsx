import Link from "next/link";
import { ConfigNotice } from "@/components/ui/config-notice";
import { VERIFY_STEPS } from "@/lib/verify-steps";

const HOW_STEPS = [
  {
    title: "Your file is fingerprinted",
    body: "Your browser computes a SHA-256 fingerprint from the exact bytes of the file. The file stays on your device.",
  },
  {
    title: "The fingerprint is checked",
    body: "The fingerprint is looked up in the registry on the Sepolia test network, which is the source of truth.",
  },
  {
    title: "You read the result",
    body: "VALID, REVOKED, or NOT FOUND, with the issuer and registration date when a record exists.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <p className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-800">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-500" />
          Sepolia test network
        </p>
        <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Check whether a document is registered
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-slate-600">
          Certificates are fingerprinted with SHA-256 and the fingerprints are recorded on a public blockchain. Anyone can
          check a document against the registry. Your file is hashed in your browser and is never uploaded.
          Original certificates are never stored on-chain. Only their SHA-256 fingerprints are recorded.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/verify"
            className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            Verify a document
          </Link>
          <Link
            href="/how-it-works"
            className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            How it works
          </Link>
        </div>
      </section>

      <ConfigNotice />

      <section aria-labelledby="how-heading" className="space-y-5">
        <div className="space-y-1">
          <h2 id="how-heading" className="section-title">
            How verification works
          </h2>
          <p className="text-sm text-slate-600">No wallet and no blockchain knowledge are needed to verify a file.</p>
        </div>
        <ol className="grid gap-4 md:grid-cols-3">
          {HOW_STEPS.map((step, i) => (
            <li key={step.title} className="panel space-y-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                {i + 1}
              </span>
              <h3 className="font-semibold text-slate-900">{step.title}</h3>
              <p className="text-sm leading-relaxed text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="text-xs text-slate-500">
          Verification steps on the{" "}
          <Link href="/verify" className="underline underline-offset-2">
            verify page
          </Link>
          : {VERIFY_STEPS.map((s) => s.label).join(" → ")}.
        </p>
      </section>

      <section aria-labelledby="results-heading" className="space-y-5">
        <div className="space-y-1">
          <h2 id="results-heading" className="section-title">
            What the result means
          </h2>
          <p className="text-sm text-slate-600">Each result describes only the exact file you checked.</p>
        </div>
        <div aria-label="Verification results" className="grid gap-4 sm:grid-cols-3">
          <Card
            title="VALID"
            tone="good"
            body="This exact file is registered and not revoked. It does not confirm the document is genuine."
          />
          <Card title="REVOKED" tone="bad" body="This exact file was registered, then revoked by its issuer." />
          <Card title="NOT FOUND" tone="neutral" body="No registration exists for this exact file. A changed file gives this result." />
        </div>
      </section>

      <section aria-labelledby="trust-heading" className="grid gap-4 md:grid-cols-2">
        <div className="panel space-y-2">
          <h2 id="trust-heading" className="font-semibold text-slate-900">
            Privacy and trust
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-600">
            <li>Files are hashed in your browser and are not uploaded or stored by this site.</li>
            <li>Only fingerprints are recorded on-chain, never the documents themselves.</li>
            <li>This site has no analytics.</li>
          </ul>
        </div>
        <div className="panel space-y-2">
          <h2 className="font-semibold text-slate-900">Issuers and administrators</h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Registering and revoking certificates is limited to approved issuer wallets. Approval of issuers is managed
            by the registry administrator.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-sm">
            <Link href="/issuer" className="font-medium text-sky-800 underline underline-offset-2">
              Issuer dashboard
            </Link>
            <Link href="/admin" className="font-medium text-sky-800 underline underline-offset-2">
              Administrator dashboard
            </Link>
          </div>
        </div>
      </section>

      <p className="text-sm text-slate-600">
        This is a Sepolia test-network build. Issuing and revoking are limited to approved issuer wallets, and both are
        disabled until the registry contract is configured.
      </p>
    </div>
  );
}

const CARD_ACCENT = {
  good: "border-t-emerald-500",
  bad: "border-t-red-500",
  neutral: "border-t-slate-400",
} as const;

function Card({ title, body, tone }: { title: string; body: string; tone: keyof typeof CARD_ACCENT }) {
  return (
    <div className={`rounded-xl border border-slate-200 border-t-4 bg-white p-5 shadow-sm ${CARD_ACCENT[tone]}`}>
      <h3 className="text-sm font-semibold tracking-wider text-slate-900">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
    </div>
  );
}
