import { createPublicClient, http, type PublicClient } from "viem";
import { SUPPORTED_CHAIN } from "./chain";
import type { FrontendConfig } from "./config";

/**
 * Read-only public client. It has no account and cannot sign.
 * Uses the configured public RPC URL, or the chain's default public endpoint when unset.
 */
export function createReadClient(config: FrontendConfig): PublicClient {
  const rpcUrl = config.state === "ready" ? config.rpcUrl : undefined;
  return createPublicClient({
    chain: SUPPORTED_CHAIN,
    transport: http(rpcUrl),
  });
}
