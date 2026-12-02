import type { FrontendConfig } from "./config";
import { SUPPORTED_CHAIN_ID } from "./chain";
import { sameAddress } from "./registry";

/**
 * Decides whether a write button may be enabled in the UI.
 * This is a UX gate only. The contract enforces the real rule (NotAdmin, NotIssuer, and so on),
 * and every write is still checked on-chain when it is sent.
 */
export type WriteGate =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "not-configured"
        | "invalid-config"
        | "wallet-missing"
        | "wrong-network"
        | "checking-permission"
        | "not-authorized";
      message: string;
    };

export type GateInput = {
  config: FrontendConfig;
  /** Connected wallet address, if any. */
  account: string | undefined;
  /** Chain the wallet is currently on. */
  chainId: number | undefined;
  /** The address the chain says is allowed (admin for admin actions, the account for issuer actions). */
  requiredAccount?: string | undefined;
  /** For issuer actions: result of isIssuer(account). Undefined while checking. */
  isIssuer?: boolean | undefined;
  /** For admin actions: whether the account equals admin(). Undefined while checking. */
  role: "admin" | "issuer";
};

export function gateWrite(input: GateInput): WriteGate {
  if (input.config.state === "unconfigured") {
    return { allowed: false, reason: "not-configured", message: "The contract address is not configured yet. Writes are disabled." };
  }
  if (input.config.state === "invalid") {
    return { allowed: false, reason: "invalid-config", message: "The public configuration is invalid. Writes are disabled." };
  }
  if (!input.account) {
    return { allowed: false, reason: "wallet-missing", message: "Connect a wallet to continue." };
  }
  if (input.chainId !== SUPPORTED_CHAIN_ID) {
    return { allowed: false, reason: "wrong-network", message: "Switch your wallet to Sepolia. Writes are not allowed on other networks." };
  }
  if (input.role === "admin") {
    if (input.requiredAccount === undefined) {
      return { allowed: false, reason: "checking-permission", message: "Checking admin permission on-chain." };
    }
    if (!sameAddress(input.account, input.requiredAccount)) {
      return { allowed: false, reason: "not-authorized", message: "This wallet is not the registry admin." };
    }
    return { allowed: true };
  }
  if (input.isIssuer === undefined) {
    return { allowed: false, reason: "checking-permission", message: "Checking issuer permission on-chain." };
  }
  if (!input.isIssuer) {
    return { allowed: false, reason: "not-authorized", message: "This wallet is not an approved issuer." };
  }
  return { allowed: true };
}
