import { isAddress } from "viem";
import { isBytes32, isZeroBytes32 } from "./hash";

/**
 * Builds validated arguments for each write. Validation here is for user-friendly errors only;
 * the contract performs its own checks and is the authority.
 */
export type RegistryWrite =
  | { functionName: "addIssuer" | "removeIssuer"; args: [`0x${string}`] }
  | { functionName: "issue" | "revoke"; args: [`0x${string}`] };

export type BuildResult = { ok: true; write: RegistryWrite } | { ok: false; message: string };

export function buildAddressWrite(functionName: "addIssuer" | "removeIssuer", address: string): BuildResult {
  const value = address.trim();
  if (!isAddress(value, { strict: false })) {
    return { ok: false, message: "Enter a valid 0x address (42 characters)." };
  }
  if (/^0x0{40}$/i.test(value)) {
    return { ok: false, message: "The zero address cannot be an issuer." };
  }
  return { ok: true, write: { functionName, args: [value as `0x${string}`] } };
}

export function buildHashWrite(functionName: "issue" | "revoke", fingerprint: string): BuildResult {
  const value = fingerprint.trim();
  if (!isBytes32(value)) {
    return { ok: false, message: "The fingerprint must be 0x followed by 64 hex characters." };
  }
  if (isZeroBytes32(value)) {
    return { ok: false, message: "The all-zero fingerprint is not allowed." };
  }
  return { ok: true, write: { functionName, args: [value] } };
}
