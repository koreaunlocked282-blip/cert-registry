/**
 * Plain-language progress for the public verification flow. Pure functions only, so the step
 * logic can be tested without a browser. The file itself never appears here.
 */

export const VERIFY_STEPS = [
  { id: "choose", label: "Choose the file", detail: "Pick the exact document you received." },
  { id: "hash", label: "Fingerprint in your browser", detail: "Your file is hashed here and not uploaded." },
  { id: "check", label: "Check the registry", detail: "The fingerprint is looked up on the Sepolia test network." },
  { id: "result", label: "Read the result", detail: "VALID, REVOKED, or NOT FOUND, with the reason." },
] as const;

export type VerifyStepId = (typeof VERIFY_STEPS)[number]["id"];

export type VerifyPhase = "idle" | "checking" | "done" | "unavailable" | "error";

export type VerifyFlowState = {
  hashing: boolean;
  hasLocalFingerprint: boolean;
  phase: VerifyPhase;
};

/**
 * Returns the step the user is on. A finished lookup, an unavailable registry, or an error all
 * count as the result step, so the user always sees where the flow ended.
 */
export function currentVerifyStep(state: VerifyFlowState): VerifyStepId {
  if (state.phase === "done" || state.phase === "unavailable" || state.phase === "error") return "result";
  if (state.phase === "checking") return "check";
  if (state.hashing) return "hash";
  if (state.hasLocalFingerprint) return "check";
  return "choose";
}

/** Index of a step, used to decide whether a step is complete, current, or upcoming. */
export function stepIndex(id: VerifyStepId): number {
  return VERIFY_STEPS.findIndex((s) => s.id === id);
}
