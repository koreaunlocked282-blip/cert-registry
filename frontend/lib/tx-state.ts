import { friendlyError } from "./errors";

/** Transaction lifecycle for any write (issue, revoke, add or remove issuer). */
export type TxState =
  | { phase: "idle" }
  | { phase: "awaiting-wallet"; action: string }
  | { phase: "pending"; action: string; hash: `0x${string}`; statusUnknown?: boolean }
  | { phase: "success"; action: string; hash: `0x${string}` }
  | { phase: "failed"; action: string; message: string; hash?: `0x${string}` };

export type TxEvent =
  | { type: "start"; action: string }
  | { type: "submitted"; hash: `0x${string}` }
  | { type: "confirmed" }
  | { type: "failed"; error: unknown }
  /** Refused before anything was sent (gate). The message is authored by this app, not by RPC. */
  | { type: "blocked"; action: string; message: string }
  /** Mined, but the contract reverted: nothing was registered or revoked. */
  | { type: "reverted" }
  /** Sent, but the status check failed. The hash stays visible; the outcome is not claimed. */
  | { type: "status-unknown" }
  | { type: "reset" };

export const IDLE: TxState = { phase: "idle" };

/**
 * Pure state machine. Events that do not fit the current phase are ignored,
 * so a late callback can never move the UI into a wrong state.
 */
export function txReducer(state: TxState, event: TxEvent): TxState {
  switch (event.type) {
    case "start":
      if (state.phase === "awaiting-wallet" || state.phase === "pending") return state;
      return { phase: "awaiting-wallet", action: event.action };
    case "submitted":
      if (state.phase !== "awaiting-wallet") return state;
      return { phase: "pending", action: state.action, hash: event.hash };
    case "confirmed":
      if (state.phase !== "pending") return state;
      return { phase: "success", action: state.action, hash: state.hash };
    case "failed":
      if (state.phase !== "awaiting-wallet" && state.phase !== "pending") return state;
      return { phase: "failed", action: state.action, message: friendlyError(event.error) };
    case "blocked":
      if (state.phase === "awaiting-wallet" || state.phase === "pending") return state;
      return { phase: "failed", action: event.action, message: event.message };
    case "reverted":
      if (state.phase !== "pending") return state;
      return {
        phase: "failed",
        action: state.action,
        hash: state.hash,
        message: "The transaction was mined but the contract rejected it, so nothing was registered or revoked. Open the transaction link for details.",
      };
    case "status-unknown":
      if (state.phase !== "pending") return state;
      return { ...state, statusUnknown: true };
    case "reset":
      return IDLE;
    default:
      return state;
  }
}

export function isBusy(state: TxState): boolean {
  return state.phase === "awaiting-wallet" || state.phase === "pending";
}
