import { STATE_COPY, type CertificateState } from "@/lib/status";

/**
 * Visual presentation for each on-chain result. The label and tone are taken from STATE_COPY so
 * the wording stays identical everywhere; this module only adds how each state looks.
 */
export type ResultTone = "good" | "bad" | "neutral";

export type ResultKey = "valid" | "revoked" | "not_found";

export const RESULT_PRESENTATION: Record<ResultKey, { label: string; tone: ResultTone; band: string; icon: "check" | "cross" | "search" }> = {
  valid: { label: STATE_COPY.valid.label, tone: "good", band: "result-band-valid", icon: "check" },
  revoked: { label: STATE_COPY.revoked.label, tone: "bad", band: "result-band-revoked", icon: "cross" },
  not_found: { label: STATE_COPY.not_found.label, tone: "neutral", band: "result-band-not-found", icon: "search" },
};

/** Maps the lib state name (used in data) to the presentation key (used in copy). */
export function presentationFor(state: CertificateState): (typeof RESULT_PRESENTATION)[ResultKey] {
  return RESULT_PRESENTATION[state];
}
