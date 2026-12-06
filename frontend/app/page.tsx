import Link from "next/link";
import { ConfigNotice } from "@/components/ui/config-notice";
import { HeroVisual } from "@/components/home/hero-visual";
import { RESULT_PRESENTATION, type ResultTone } from "@/lib/result-presentation";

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

const RESULTS: Array<{ key: "valid" | "revoked" | "not_found"; body: string }> = [
  { key: "valid", body: "This exact file is registered and not revoked. It does not confirm the document is genuine." },
  { key: "revoked", body: "This exact file was registered, then revoked by its issuer." },
  { key: "not_found", body: "No registration exists for this exact file. A changed file gives this result." },
];

export default function HomePage() {
  return (
    <div className="space-y-20">
      <section className="hero relative rounded-3xl border border-white/80 px-6 py-12 shadow-[0_30px_70px_-40px_rgb(11_29_58/0.35)] sm:px-12 sm:py-16">
        <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative grid items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
          <div className="animate-slide-up space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/80 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-sky-800">
              <span aria-hidden="true" className="relative flex h-2 w-2">
                <span className="animate-pulse-ring absolute inset-0 rounded-full bg-sky-400" />
                <span className="relative h-2 w-2 rounded-full bg-sky-500" />
              </span>
              Sepolia test network
            </p>
            <h1 className="max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight text-navy-900 sm:text-5xl">
              Check whether a document is <span className="gradient-text">registered</span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-slate-600">
              Certificates are fingerprinted with SHA-256 and the fingerprints are recorded on a public blockchain. Anyone
              can check a document against the registry. Your file is hashed in your browser and is never uploaded.
              Original certificates are never stored on-chain. Only their SHA-256 fingerprints are recorded.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/verify"
                className="group inline-flex items-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgb(11_29_58/0.7)] transition hover:-translate-y-0.5 hover:bg-navy-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                Verify a document
                <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">
                  →
                </span>
              </Link>
              <Link
                href="/how-it-works"
                className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-navy-900 transition hover:-translate-y-0.5 hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                How it works
              </Link>
            </div>
          </div>
          <div className="animate-slide-up [animation-delay:150ms]">
            <HeroVisual />
          </div>
        </div>
      </section>

      <ConfigNotice />

      <section aria-labelledby="how-heading" className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="eyebrow">Verification</p>
          <h2 id="how-heading" className="text-2xl font-bold tracking-tight text-navy-900">
            How verification works
          </h2>
          <p className="text-slate-600">No wallet and no blockchain knowledge are needed to verify a file.</p>
        </div>
        <ol className="stagger grid gap-5 md:grid-cols-3">
          {HOW_STEPS.map((step, i) => (
            <li
              key={step.title}
              style={{ ["--i" as string]: i }}
              className="panel group relative overflow-hidden hover:-translate-y-1 hover:shadow-[0_24px_50px_-28px_rgb(11_29_58/0.35)]"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-navy-700 to-violet-500 text-sm font-semibold text-white shadow-sm transition-transform duration-300 group-hover:scale-105">
                {i + 1}
              </span>
              <h3 className="mt-5 text-lg font-semibold text-navy-900">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="text-sm text-slate-500">
          Follow the steps on the{" "}
          <Link href="/verify" className="muted-link font-medium text-navy-700">
            verify page
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="results-heading" className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="eyebrow">Results</p>
          <h2 id="results-heading" className="text-2xl font-bold tracking-tight text-navy-900">
            What the result means
          </h2>
          <p className="text-slate-600">Each result describes only the exact file you checked.</p>
        </div>
        <div aria-label="Verification results" className="stagger grid gap-5 sm:grid-cols-3">
          {RESULTS.map((r, i) => {
            const p = RESULT_PRESENTATION[r.key];
            return (
              <div
                key={r.key}
                style={{ ["--i" as string]: i }}
                className="panel overflow-hidden p-0 hover:-translate-y-1 hover:shadow-[0_24px_50px_-28px_rgb(11_29_58/0.35)]"
              >
                <div className={`h-1.5 ${BAR[p.tone]}`} aria-hidden="true" />
                <div className="space-y-2 p-6">
                  <h3 className="text-sm font-bold tracking-[0.12em] text-navy-900">{p.label}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{r.body}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="trust-heading" className="grid gap-5 md:grid-cols-2">
        <div className="panel space-y-4 bg-gradient-to-br from-white to-sky-50/60">
          <p className="eyebrow">Privacy</p>
          <h2 id="trust-heading" className="text-xl font-bold tracking-tight text-navy-900">
            Privacy and trust
          </h2>
          <ul className="space-y-3 text-sm leading-relaxed text-slate-700">
            <li className="flex gap-3">
              <Dot />
              Files are hashed in your browser and are not uploaded or stored by this site.
            </li>
            <li className="flex gap-3">
              <Dot />
              Only fingerprints are recorded on-chain, never the documents themselves.
            </li>
            <li className="flex gap-3">
              <Dot />
              This site has no analytics.
            </li>
          </ul>
        </div>
        <div className="panel space-y-4">
          <p className="eyebrow">Access</p>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">Issuers and administrators</h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Registering and revoking certificates is limited to approved issuer wallets. Approval of issuers is managed by
            the registry administrator.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-sm">
            <Link href="/issuer" className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-navy-900 transition hover:-translate-y-0.5 hover:bg-sky-50">
              Issuer dashboard
            </Link>
            <Link href="/admin" className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-navy-900 transition hover:-translate-y-0.5 hover:bg-sky-50">
              Administrator dashboard
            </Link>
          </div>
        </div>
      </section>

      <p className="text-sm text-slate-600">
        This is a Sepolia test-network build. Issuing and revoking are limited to approved issuer wallets. Each action is
        checked by the wallet and by the contract before it is sent.
      </p>
    </div>
  );
}

const BAR: Record<ResultTone, string> = {
  good: "bg-gradient-to-r from-emerald-500 to-teal-400",
  bad: "bg-gradient-to-r from-rose-600 to-pink-500",
  neutral: "bg-gradient-to-r from-slate-500 to-slate-400",
};

function Dot() {
  return <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-navy-700 to-violet-500" />;
}
