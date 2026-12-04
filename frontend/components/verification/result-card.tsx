import type { ReactNode } from "react";
import { addressExplorerUrl, txExplorerUrl } from "@/lib/chain";
import { STATE_COPY, type CertificateRecord } from "@/lib/status";
import { presentationFor } from "@/lib/result-presentation";

function formatUtc(d: Date): string {
  return `${d.toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })} UTC`;
}

function ResultIcon({ kind }: { kind: "check" | "cross" | "search" }) {
  const common = { viewBox: "0 0 20 20", className: "h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (kind === "check") {
    return (
      <svg aria-hidden="true" {...common}>
        <path d="M4.5 10.5 8 14l7.5-8" />
      </svg>
    );
  }
  if (kind === "cross") {
    return (
      <svg aria-hidden="true" {...common}>
        <path d="m6 6 8 8M14 6l-8 8" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" {...common}>
      <circle cx="9" cy="9" r="5" />
      <path d="m13 13 3.5 3.5" />
    </svg>
  );
}

function Field({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-slate-100 py-4 first:border-t-0 first:pt-0 sm:grid-cols-[13rem_1fr] sm:gap-6">
      <dt className="space-y-0.5">
        <span className="block text-sm font-semibold text-navy-900">{label}</span>
        <span className="block text-xs leading-relaxed text-slate-500">{help}</span>
      </dt>
      <dd className="min-w-0 text-sm text-slate-800">{children}</dd>
    </div>
  );
}

export function ResultCard({
  record,
  issuanceTxHash,
}: {
  record: CertificateRecord;
  issuanceTxHash: `0x${string}` | null;
}) {
  const copy = STATE_COPY[record.state];
  const pres = presentationFor(record.state);
  return (
    <section aria-live="polite" className="result-card animate-slide-up">
      <div className={`result-band ${pres.band}`}>
        <span className="result-band-icon">
          <ResultIcon kind={pres.icon} />
        </span>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-wide">{copy.label}</h2>
          <p className="mt-0.5 text-sm text-white/85">
            {record.state === "valid" ? "Registered and not revoked" : record.state === "revoked" ? "Registered, then revoked" : "No registration for this exact file"}
          </p>
        </div>
      </div>

      <div className="space-y-5 p-6">
        <p className="text-sm leading-relaxed text-slate-800">{copy.meaning}</p>
        {record.state === "valid" && (
          <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm leading-relaxed text-navy-900">
            This check covers the fingerprint only. It does not confirm who the document describes or that its content is
            accurate.
          </p>
        )}

        <dl className="text-sm">
          <Field label="File fingerprint" help="A SHA-256 digest of the exact bytes of the file.">
            <code className="block break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">{record.fingerprint}</code>
          </Field>
          {record.state !== "not_found" && (
            <>
              <Field label="Issuer" help="The wallet address that registered this file.">
                <a
                  className="muted-link break-all font-mono text-xs text-navy-700"
                  href={addressExplorerUrl(record.issuer)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {record.issuer}
                </a>
              </Field>
              <Field label="Registered" help="When the registration was recorded on-chain.">
                <time dateTime={record.issuedAt.toISOString()} title={record.issuedAt.toISOString()}>
                  {formatUtc(record.issuedAt)}
                </time>
              </Field>
            </>
          )}
          {record.state === "revoked" && record.revokedAt && (
            <Field label="Revoked" help="When the issuer revoked this registration.">
              <time dateTime={record.revokedAt.toISOString()} title={record.revokedAt.toISOString()}>
                {formatUtc(record.revokedAt)}
              </time>
            </Field>
          )}
          {issuanceTxHash && (
            <Field label="Registration transaction" help="The public transaction that recorded this file.">
              <a
                className="muted-link break-all font-mono text-xs text-navy-700"
                href={txExplorerUrl(issuanceTxHash)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {issuanceTxHash}
              </a>
            </Field>
          )}
        </dl>
      </div>
    </section>
  );
}
