/**
 * SHA-256 of the exact bytes of a file, computed in the browser with Web Crypto.
 * The file is never sent anywhere. Only the resulting fingerprint may leave this function.
 */
export type Fingerprint = `0x${string}`;

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<Fingerprint> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `0x${hex}`;
}

export async function hashFile(file: Blob): Promise<{ fingerprint: Fingerprint; byteLength: number }> {
  const buffer = await file.arrayBuffer();
  return { fingerprint: await sha256Hex(buffer), byteLength: buffer.byteLength };
}

/** Matches a 32-byte hash as used by the contract (bytes32). */
export function isBytes32(value: string): value is Fingerprint {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}

export function isZeroBytes32(value: string): boolean {
  return /^0x0{64}$/.test(value);
}
