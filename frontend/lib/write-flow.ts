import type { WriteGate } from "./guards";
import type { TxEvent } from "./tx-state";

/**
 * The write sequence, separated from React so it can be tested directly.
 * Order: gate -> start -> sign and send -> wait for receipt -> confirmed | reverted.
 * A failure before submission is "failed". A failure to read the receipt after submission is
 * "status-unknown": the hash stays visible and the outcome is not claimed either way.
 */
export type WriteDeps = {
  gate: WriteGate;
  writeContract: () => Promise<`0x${string}`>;
  waitForReceipt: (hash: `0x${string}`) => Promise<{ status: "success" | "reverted" }>;
  dispatch: (event: TxEvent) => void;
};

export async function runRegistryWrite(action: string, deps: WriteDeps): Promise<void> {
  const { gate, dispatch } = deps;
  if (!gate.allowed) {
    dispatch({ type: "blocked", action, message: gate.message });
    return;
  }
  dispatch({ type: "start", action });
  let hash: `0x${string}`;
  try {
    hash = await deps.writeContract();
  } catch (err) {
    dispatch({ type: "failed", error: err });
    return;
  }
  dispatch({ type: "submitted", hash });
  let receipt: { status: "success" | "reverted" };
  try {
    receipt = await deps.waitForReceipt(hash);
  } catch {
    dispatch({ type: "status-unknown" });
    return;
  }
  dispatch(receipt.status === "success" ? { type: "confirmed" } : { type: "reverted" });
}
