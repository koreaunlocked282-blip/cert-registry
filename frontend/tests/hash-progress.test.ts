import { describe, expect, it } from "vitest";
import { hashFile, type HashProgress } from "@/lib/hash";

describe("hashFile progress", () => {
  it("reports reading with real byte counts, then a single hashing phase", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const blob = new Blob([bytes]);
    const events: HashProgress[] = [];

    const result = await hashFile(blob, (p) => events.push(p));

    expect(result.byteLength).toBe(bytes.length);
    expect(events.at(-1)).toEqual({ phase: "hashing", total: bytes.length });
    const reading = events.filter((e) => e.phase === "reading");
    expect(reading.length).toBeGreaterThan(0);
    for (const e of reading) {
      if (e.phase !== "reading") continue;
      expect(e.total).toBe(bytes.length);
      expect(e.loaded).toBeGreaterThanOrEqual(0);
      expect(e.loaded).toBeLessThanOrEqual(bytes.length);
    }
    // Hashing comes after every reading event, never before.
    const hashingIndex = events.findIndex((e) => e.phase === "hashing");
    expect(events.slice(0, hashingIndex).every((e) => e.phase === "reading")).toBe(true);
  });

  it("still returns the same fingerprint without a progress callback", async () => {
    const blob = new Blob(["certificate body"]);
    const a = await hashFile(blob);
    const b = await hashFile(blob, () => undefined);
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.fingerprint).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
