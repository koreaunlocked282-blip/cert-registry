import { SUPPORTED_CHAIN_ID } from "./chain";

/**
 * Public configuration only. Every value here is visible to visitors, so nothing secret
 * may ever be placed in a NEXT_PUBLIC_ variable.
 */
export type RawPublicEnv = {
  NEXT_PUBLIC_CONTRACT_ADDRESS?: string;
  NEXT_PUBLIC_CHAIN_ID?: string;
  NEXT_PUBLIC_RPC_URL?: string;
  NEXT_PUBLIC_DEPLOY_BLOCK?: string;
};

export type ConfigProblem = { variable: string; message: string };

export type FrontendConfig =
  | {
      state: "ready";
      contractAddress: `0x${string}`;
      chainId: typeof SUPPORTED_CHAIN_ID;
      /** Public RPC URL, or undefined to use the chain's default public endpoint. */
      rpcUrl: string | undefined;
      /** Block the contract was deployed in. Needed for event lookups. */
      deployBlock: bigint | undefined;
    }
  | { state: "unconfigured"; missing: string[] }
  | { state: "invalid"; problems: ConfigProblem[] };

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * Parses public configuration. Pure: takes the env object as an argument so it can be tested.
 * - Empty contract address -> "unconfigured" (the app shows a notice; it never fakes results).
 * - Anything malformed -> "invalid" with one message per variable (values are not echoed back
 *   when they could be secrets).
 */
export function parseFrontendConfig(env: RawPublicEnv): FrontendConfig {
  const problems: ConfigProblem[] = [];

  const chainRaw = (env.NEXT_PUBLIC_CHAIN_ID ?? "").trim();
  const chainId = chainRaw === "" ? SUPPORTED_CHAIN_ID : Number(chainRaw);
  if (chainId !== SUPPORTED_CHAIN_ID) {
    problems.push({
      variable: "NEXT_PUBLIC_CHAIN_ID",
      message: `Must be ${SUPPORTED_CHAIN_ID} (Sepolia). Other networks are not supported.`,
    });
  }

  const rpcRaw = (env.NEXT_PUBLIC_RPC_URL ?? "").trim();
  let rpcUrl: string | undefined;
  if (rpcRaw !== "") {
    let parsed: URL | null = null;
    try {
      parsed = new URL(rpcRaw);
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.protocol !== "https:") {
      problems.push({ variable: "NEXT_PUBLIC_RPC_URL", message: "Must be a full https:// URL." });
    } else if (parsed.username !== "" || parsed.password !== "") {
      // Credentials in a URL would be shipped to every browser.
      problems.push({
        variable: "NEXT_PUBLIC_RPC_URL",
        message: "Must not contain a username or password. Use a public endpoint or a domain-restricted key.",
      });
    } else {
      rpcUrl = rpcRaw;
    }
  }

  const blockRaw = (env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "").trim();
  let deployBlock: bigint | undefined;
  if (blockRaw !== "") {
    if (!/^\d+$/.test(blockRaw)) {
      problems.push({ variable: "NEXT_PUBLIC_DEPLOY_BLOCK", message: "Must be a whole block number." });
    } else {
      deployBlock = BigInt(blockRaw);
    }
  }

  const addressRaw = (env.NEXT_PUBLIC_CONTRACT_ADDRESS ?? "").trim();
  if (addressRaw === "") {
    if (problems.length > 0) return { state: "invalid", problems };
    return { state: "unconfigured", missing: ["NEXT_PUBLIC_CONTRACT_ADDRESS"] };
  }
  if (!ADDRESS_RE.test(addressRaw) || addressRaw.toLowerCase() === ZERO_ADDRESS) {
    problems.push({
      variable: "NEXT_PUBLIC_CONTRACT_ADDRESS",
      message: "Must be a 0x address of 40 hex characters, not the zero address.",
    });
  }

  if (problems.length > 0) return { state: "invalid", problems };

  return {
    state: "ready",
    contractAddress: addressRaw as `0x${string}`,
    chainId: SUPPORTED_CHAIN_ID,
    rpcUrl,
    deployBlock,
  };
}

/**
 * Reads public variables. Each name must be a literal here, because Next.js inlines
 * NEXT_PUBLIC_ values at build time only when they are referenced statically.
 */
export function readPublicEnv(): RawPublicEnv {
  return {
    NEXT_PUBLIC_CONTRACT_ADDRESS: process.env.NEXT_PUBLIC_CONTRACT_ADDRESS,
    NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
    NEXT_PUBLIC_RPC_URL: process.env.NEXT_PUBLIC_RPC_URL,
    NEXT_PUBLIC_DEPLOY_BLOCK: process.env.NEXT_PUBLIC_DEPLOY_BLOCK,
  };
}

export const frontendConfig: FrontendConfig = parseFrontendConfig(readPublicEnv());
