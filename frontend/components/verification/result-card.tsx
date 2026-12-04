import { addressExplorerUrl, txExplorerUrl } from "@/lib/chain";
import { STATE_COPY, type CertificateRecord } from "@/lib/status";

const TONE_CLASS = {
  good: "border-emerald-300 border-l-4 border-l-emerald-500 bg-emerald-50",
  bad: "border-red-300 border-l-4 border-l-red-500 bg-red-50",
  neutral: "border-slate-300 border-l-4 border-l-slate-400 bg-white",
} as const;

export function ResultCard({
  record,
  issuanceTxHash,
}: {
  record: CertificateRecord;
  issuanceTxHash: `0x${string}` | null;
}) {
  const copy = STATE_COPY[record.state];
  return (
    <section
      aria-live="polite"
      className={`space-y-4 rounded-lg border p-5 animate-fade-in ${TONE_CLASS[copy.tone]}`}
    >
      <h2 className="text-2xl font-bold tracking-wide">{copy.label}</h2>
      <p className="text-sm text-slate-800">{copy.meaning}</p>
      {record.state === "valid" && (
        <p className="text-sm text-slate-700">
          Issuer approval is checked separately, and it can change after registration. A VALID result does not show whether that issuer is approved today.
        </p>
      )}
      <dl className="grid gap-3 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="font-medium text-slate-600">File fingerprint (SHA-256)</dt>
        <dd>
          <code className="break-all">{record.fingerprint}</code>
        </dd>
        {record.state !== "not_found" && (
          <>
            <dt className="font-medium text-slate-600">Issuer</dt>
            <dd>
              <a
                className="break-all underline"
                href={addressExplorerUrl(record.issuer)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {record.issuer}
              </a>
            </dd>
            <dt className="font-medium text-slate-600">Registered</dt>
            <dd>{record.issuedAt.toISOString()}</dd>
          </>
        )}
        {record.state === "revoked" && record.revokedAt && (
          <>
            <dt className="font-medium text-slate-600">Revoked</dt>
            <dd>{record.revokedAt.toISOString()}</dd>
          </>
        )}
        {issuanceTxHash && (
          <>
            <dt className="font-medium text-slate-600">Registration transaction</dt>
            <dd>
              <a
                className="break-all underline"
                href={txExplorerUrl(issuanceTxHash)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {issuanceTxHash}
              </a>
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
