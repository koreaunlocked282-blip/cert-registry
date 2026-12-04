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

/**
 * Real progress only. Reading is measured in bytes (FileReader reports loaded bytes). WebCrypto's
 * digest is a single call with no progress events, so the hashing step is reported as a phase,
 * never as a percentage.
 */
export type HashProgress =
  | { phase: "reading"; loaded: number; total: number }
  | { phase: "hashing"; total: number };

function readBytes(file: Blob, onLoaded: (loaded: number) => void): Promise<ArrayBuffer> {
  if (typeof FileReader === "undefined") {
    return file.arrayBuffer().then((buffer) => {
      onLoaded(buffer.byteLength);
      return buffer;
    });
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (event.lengthComputable) onLoaded(event.loaded);
    };
    reader.onload = () => {
      onLoaded(file.size);
      resolve(reader.result as ArrayBuffer);
    };
    reader.onerror = () => reject(reader.error ?? new Error("The file could not be read."));
    reader.readAsArrayBuffer(file);
  });
}

export async function hashFile(
  file: Blob,
  onProgress?: (progress: HashProgress) => void,
): Promise<{ fingerprint: Fingerprint; byteLength: number }> {
  const total = file.size;
  const buffer = await readBytes(file, (loaded) => onProgress?.({ phase: "reading", loaded, total }));
  onProgress?.({ phase: "hashing", total });
  return { fingerprint: await sha256Hex(buffer), byteLength: buffer.byteLength };
}

/** Matches a 32-byte hash as used by the contract (bytes32). */
export function isBytes32(value: string): value is Fingerprint {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}

export function isZeroBytes32(value: string): boolean {
  return /^0x0{64}$/.test(value);
}
