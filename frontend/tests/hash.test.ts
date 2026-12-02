import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { hashFile, isBytes32, isZeroBytes32, sha256Hex } from "@/lib/hash";

const encoder = new TextEncoder();

describe("SHA-256 fingerprint (exact bytes)", () => {
  it("matches the published test vector for 'abc'", async () => {
    expect(await sha256Hex(encoder.encode("abc"))).toBe(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches the published test vector for an empty input", async () => {
    expect(await sha256Hex(new Uint8Array(0))).toBe(
      "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("agrees with Node's crypto module on random binary data", async () => {
    const data = new Uint8Array(4096);
    for (let i = 0; i < data.length; i++) data[i] = (i * 131 + 7) % 256;
    const expected = "0x" + createHash("sha256").update(data).digest("hex");
    expect(await sha256Hex(data)).toBe(expected);
  });

  it("changes when a single byte of the file changes", async () => {
    const original = new Uint8Array(1000).fill(0x41);
    const changed = new Uint8Array(original);
    changed[500] = 0x42; // flip one byte
    const a = await sha256Hex(original);
    const b = await sha256Hex(changed);
    expect(a).not.toBe(b);
  });

  it("hashes a Blob using its exact bytes and reports the byte length", async () => {
    const bytes = encoder.encode("%PDF-1.4 demo certificate (fake data)");
    const blob = new Blob([bytes], { type: "application/pdf" });
    const { fingerprint, byteLength } = await hashFile(blob);
    expect(byteLength).toBe(bytes.byteLength);
    expect(fingerprint).toBe(await sha256Hex(bytes));
  });

  it("produces a 0x-prefixed 32-byte value accepted by bytes32 validation", async () => {
    const fp = await sha256Hex(encoder.encode("x"));
    expect(isBytes32(fp)).toBe(true);
    expect(isZeroBytes32(fp)).toBe(false);
  });
});

describe("bytes32 validation", () => {
  it("rejects short, long, non-hex and prefixless values", () => {
    expect(isBytes32("0x1234")).toBe(false);
    expect(isBytes32("0x" + "g".repeat(64))).toBe(false);
    expect(isBytes32("ab".repeat(32))).toBe(false);
    expect(isBytes32("0x" + "ab".repeat(33))).toBe(false);
  });

  it("recognises the all-zero value", () => {
    expect(isZeroBytes32("0x" + "0".repeat(64))).toBe(true);
  });
});
