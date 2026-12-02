import { describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { hashFile, sha256Hex } from "@/lib/hash";

const nodeSha = (b: Uint8Array) => "0x" + createHash("sha256").update(b).digest("hex");

describe("hashing uses exact file bytes", () => {
  it("matches Node's SHA-256 for a large (16 MiB) file read in full", async () => {
    const data = new Uint8Array(randomBytes(16 * 1024 * 1024));
    const { fingerprint, byteLength } = await hashFile(new Blob([data]));
    expect(byteLength).toBe(data.byteLength);
    expect(fingerprint).toBe(nodeSha(data));
  });

  it("is deterministic: the same file always gives the same hash", async () => {
    const data = new Uint8Array(randomBytes(4096));
    const a = await hashFile(new Blob([data]));
    const b = await hashFile(new Blob([data]));
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("a single flipped bit changes the hash", async () => {
    const data = new Uint8Array(randomBytes(4096));
    const changed = new Uint8Array(data);
    changed[2048] = (changed[2048] ?? 0) ^ 0x01;
    expect((await hashFile(new Blob([data]))).fingerprint).not.toBe((await hashFile(new Blob([changed]))).fingerprint);
  });

  it("an empty file hashes to the SHA-256 of zero bytes (the UI rejects it before registration)", async () => {
    const { fingerprint, byteLength } = await hashFile(new Blob([]));
    expect(byteLength).toBe(0);
    expect(fingerprint).toBe("0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("the MIME type label does not change the hash; only the bytes do", async () => {
    const bytes = new TextEncoder().encode("same bytes");
    const pdf = await hashFile(new Blob([bytes], { type: "application/pdf" }));
    const txt = await hashFile(new Blob([bytes], { type: "text/plain" }));
    const none = await hashFile(new Blob([bytes]));
    expect(pdf.fingerprint).toBe(txt.fingerprint);
    expect(txt.fingerprint).toBe(none.fingerprint);
  });

  it("sha256Hex accepts an ArrayBuffer and a Uint8Array view of the same bytes", async () => {
    const full = new Uint8Array([1, 2, 3, 4, 5]);
    const view = full.subarray(1, 4); // a view must hash only its own bytes
    expect(await sha256Hex(view)).toBe(nodeSha(new Uint8Array([2, 3, 4])));
    expect(await sha256Hex(full.buffer)).toBe(nodeSha(full));
  });
});

describe("no file or personal data leaves the browser (static guard)", () => {
  // Scans application source. Fails the suite if a network, storage or analytics API is added.
  const root = path.resolve(__dirname, "..");
  const dirs = ["app", "components", "hooks", "lib"];
  const forbidden = [
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /sendBeacon/,
    /localStorage/,
    /sessionStorage/,
    /indexedDB/,
    /document\.cookie/,
    /\bgtag\b|posthog|sentry|googletagmanager/i,
  ];
  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return walk(full);
      return /\.(tsx?|mjs)$/.test(name) ? [full] : [];
    });
  }
  it("contains no fetch, storage, cookie or analytics calls", () => {
    const hits: string[] = [];
    for (const d of dirs) {
      for (const file of walk(path.join(root, d))) {
        const src = readFileSync(file, "utf8");
        for (const re of forbidden) if (re.test(src)) hits.push(`${path.relative(root, file)} matches ${re}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("the only transport in the code is viem's read/write client (no ad-hoc HTTP)", () => {
    const usesHttp = walk(path.join(root, "lib")).some((f) => /from\s+["']node:http|from\s+["']axios|https?:\/\/[^"'`\s]*\/api/.test(readFileSync(f, "utf8")));
    expect(usesHttp).toBe(false);
  });
});
