import { describe, expect, it } from "vitest";
import { RESULT_PRESENTATION, presentationFor } from "@/lib/result-presentation";
import { STATE_COPY, type CertificateState } from "@/lib/status";

const STATES: CertificateState[] = ["valid", "revoked", "not_found"];

describe("result presentation", () => {
  it("keeps the exact on-chain wording from STATE_COPY", () => {
    expect(RESULT_PRESENTATION.valid.label).toBe("VALID");
    expect(RESULT_PRESENTATION.revoked.label).toBe("REVOKED");
    expect(RESULT_PRESENTATION.not_found.label).toBe("NOT FOUND");
    for (const s of STATES) {
      expect(presentationFor(s).label).toBe(STATE_COPY[s].label);
    }
  });

  it("gives each result a distinct tone, band, and icon", () => {
    const tones = new Set(Object.values(RESULT_PRESENTATION).map((p) => p.tone));
    const bands = new Set(Object.values(RESULT_PRESENTATION).map((p) => p.band));
    const icons = new Set(Object.values(RESULT_PRESENTATION).map((p) => p.icon));
    expect(tones.size).toBe(3);
    expect(bands.size).toBe(3);
    expect(icons.size).toBe(3);
  });

  it("uses the same tone as the existing state copy, so colours never contradict the meaning", () => {
    for (const s of STATES) {
      expect(presentationFor(s).tone).toBe(STATE_COPY[s].tone);
    }
  });
});
