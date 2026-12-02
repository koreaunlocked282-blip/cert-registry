/**
 * Turns contract and wallet errors into short messages. Raw RPC text is not shown,
 * because it can contain endpoint details.
 */
const CONTRACT_ERRORS: Record<string, string> = {
  NotAdmin: "Only the registry admin can do this. Connect the admin wallet.",
  NotIssuer: "This wallet is not an approved issuer.",
  AlreadyIssued: "This certificate fingerprint is already registered. First registration wins, so it cannot be registered again.",
  NotFound: "No registration exists for this fingerprint.",
  NotOriginalIssuer: "Only the issuer who registered this certificate can revoke it.",
  AlreadyRevoked: "This certificate has already been revoked. Revocation is permanent.",
  InvalidAddress: "The address is not valid. The zero address is not allowed.",
  InvalidHash: "The fingerprint is not valid. The all-zero value is not allowed.",
  IssuerAlreadyApproved: "This address is already an approved issuer.",
  IssuerNotApproved: "This address is not an approved issuer.",
};

export function friendlyError(error: unknown): string {
  const text = collectText(error);

  if (/user (rejected|denied)|rejected the request|code:\s*4001|\b4001\b/i.test(text)) {
    return "You rejected the request in your wallet. Nothing was sent.";
  }
  for (const [name, message] of Object.entries(CONTRACT_ERRORS)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return message;
  }
  if (/insufficient funds/i.test(text)) {
    return "Your wallet has no Sepolia test ETH for gas. Fund it from a faucet, then try again.";
  }
  if (/chain (id )?mismatch|wrong network|unsupported chain/i.test(text)) {
    return "Your wallet is on the wrong network. Switch to Sepolia and try again.";
  }
  return "The transaction could not be completed. Check your wallet and try again.";
}

/** Gathers messages from nested causes, without including any object's full contents. */
function collectText(error: unknown, depth = 0): string {
  if (depth > 4 || error == null) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);
  const e = error as { message?: unknown; shortMessage?: unknown; code?: unknown; cause?: unknown; errorName?: unknown };
  const parts = [e.shortMessage, e.message, e.errorName, e.code]
    .filter((p) => typeof p === "string" || typeof p === "number")
    .map(String);
  if (e.cause) parts.push(collectText(e.cause, depth + 1));
  return parts.join(" ");
}
