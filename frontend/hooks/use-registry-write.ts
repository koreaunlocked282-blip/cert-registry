"use client";

import { useCallback, useReducer, useRef } from "react";
import { createWalletClient, custom, createPublicClient, http } from "viem";
import { frontendConfig } from "@/lib/config";
import { SUPPORTED_CHAIN } from "@/lib/chain";
import { REGISTRY_ABI } from "@/lib/contract";
import { IDLE, txReducer, type TxState } from "@/lib/tx-state";
import { gateWrite, type GateInput } from "@/lib/guards";
import type { RegistryWrite } from "@/lib/writes";
import type { Eip1193Provider } from "@/lib/wallet";
import { friendlyError } from "@/lib/errors";

/**
 * Sends one registry write through the connected wallet.
 * - Refuses to start unless the UI gate allows it (config, wallet, Sepolia, permission).
 * - The contract still checks permission on-chain; a refusal there is shown as a friendly error.
 * - The wallet signs. This code never holds a private key.
 */
export function useRegistryWrite(gateInput: GateInput, provider: Eip1193Provider | null) {
  const [state, dispatch] = useReducer(txReducer, IDLE as TxState);
  const busyRef = useRef(false);

  const send = useCallback(
    async (action: string, write: RegistryWrite) => {
      if (busyRef.current) return;
      const gate = gateWrite(gateInput);
      if (!gate.allowed) {
        dispatch({ type: "failed", error: new Error(gate.message) });
        return;
      }
      if (!provider || frontendConfig.state !== "ready" || !gateInput.account) return;
      const account = gateInput.account as `0x${string}`;

      busyRef.current = true;
      dispatch({ type: "start", action });
      try {
        const walletClient = createWalletClient({
          account,
          chain: SUPPORTED_CHAIN,
          transport: custom(provider),
        });
        const publicClient = createPublicClient({
          chain: SUPPORTED_CHAIN,
          transport: http(frontendConfig.rpcUrl),
        });
        // Arguments were validated by lib/writes.ts before this point. The generic viem types
        // cannot narrow a union of function names, so the request is cast here, once.
        const request = {
          account,
          address: frontendConfig.contractAddress,
          abi: REGISTRY_ABI,
          functionName: write.functionName,
          args: write.args,
        } as never;
        const hash = await walletClient.writeContract(request);
        dispatch({ type: "submitted", hash });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status === "success") {
          dispatch({ type: "confirmed" });
        } else {
          dispatch({ type: "failed", error: new Error("execution reverted") });
        }
      } catch (err) {
        dispatch({ type: "failed", error: err });
      } finally {
        busyRef.current = false;
      }
    },
    [gateInput, provider],
  );

  return { state, send, reset: () => dispatch({ type: "reset" }), gate: gateWrite(gateInput), friendlyError };
}
