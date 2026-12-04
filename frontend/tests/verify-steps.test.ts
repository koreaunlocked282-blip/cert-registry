import { describe, expect, it } from "vitest";
import { VERIFY_STEPS, currentVerifyStep, stepIndex } from "@/lib/verify-steps";

const idle = { hashing: false, hasLocalFingerprint: false, phase: "idle" as const };

describe("currentVerifyStep", () => {
  it("starts at choosing a file", () => {
    expect(currentVerifyStep(idle)).toBe("choose");
  });

  it("shows hashing while the browser reads the file", () => {
    expect(currentVerifyStep({ ...idle, hashing: true })).toBe("hash");
  });

  it("moves to the registry check once a fingerprint exists", () => {
    expect(currentVerifyStep({ ...idle, hasLocalFingerprint: true })).toBe("check");
  });

  it("shows the registry check while the lookup is running", () => {
    expect(currentVerifyStep({ ...idle, hasLocalFingerprint: true, phase: "checking" })).toBe("check");
  });

  it("ends at the result step for done, unavailable, and error outcomes", () => {
    for (const phase of ["done", "unavailable", "error"] as const) {
      expect(currentVerifyStep({ hashing: false, hasLocalFingerprint: true, phase })).toBe("result");
    }
  });

  it("returns to hashing when a new file is selected after a previous result", () => {
    // Choosing a new file resets the outcome, so the flow goes back to hashing.
    expect(currentVerifyStep({ hashing: true, hasLocalFingerprint: true, phase: "idle" })).toBe("hash");
  });
});

describe("VERIFY_STEPS", () => {
  it("has four unique steps in flow order", () => {
    const ids = VERIFY_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toEqual(["choose", "hash", "check", "result"]);
  });

  it("orders step indexes consistently with the flow", () => {
    expect(stepIndex("choose")).toBeLessThan(stepIndex("hash"));
    expect(stepIndex("hash")).toBeLessThan(stepIndex("check"));
    expect(stepIndex("check")).toBeLessThan(stepIndex("result"));
  });

  it("never describes the file as uploaded", () => {
    for (const step of VERIFY_STEPS) {
      expect(step.detail.toLowerCase()).not.toMatch(/upload(ed)? to/);
    }
  });
});
