import { numberToHex, hexToNumber } from "viem";
import { SUPPORTED_CHAIN, SUPPORTED_CHAIN_ID, SUPPORTED_CHAIN_NAME, EXPLORER_BASE_URL, NATIVE_SYMBOL } from "./chain";

/**
 * Minimal EIP-1193 provider interface (the object a browser wallet injects as window.ethereum).
 * The app never sees a private key: signing happens inside the wallet, after the user approves.
 */
export type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
};

export function getInjectedProvider(win: unknown): Eip1193Provider | null {
  if (!win || typeof win !== "object") return null;
  const candidate = (win as { ethereum?: unknown }).ethereum;
  if (!candidate || typeof candidate !== "object") return null;
  const request = (candidate as { request?: unknown }).request;
  return typeof request === "function" ? (candidate as Eip1193Provider) : null;
}

export async function requestAccounts(provider: Eip1193Provider): Promise<`0x${string}`[]> {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  return accounts.filter((a): a is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(a));
}

export async function readChainId(provider: Eip1193Provider): Promise<number> {
  const hex = (await provider.request({ method: "eth_chainId" })) as string;
  return hexToNumber(hex as `0x${string}`);
}

/**
 * Asks the wallet to switch to Sepolia. If the wallet does not know Sepolia (EIP-1193 code 4902),
 * it is added with the public explorer and the chain's default public RPC. No credentials are sent.
 */
export async function switchToSupportedChain(provider: Eip1193Provider, rpcUrl?: string): Promise<void> {
  const chainHex = numberToHex(SUPPORTED_CHAIN_ID);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainHex,
          chainName: SUPPORTED_CHAIN_NAME,
          nativeCurrency: { name: "Sepolia Ether (test)", symbol: "ETH", decimals: 18 },
          rpcUrls: [rpcUrl ?? SUPPORTED_CHAIN.rpcUrls.default.http[0]],
          blockExplorerUrls: [EXPLORER_BASE_URL],
        },
      ],
    });
  }
}

export const WALLET_LABELS = { nativeSymbol: NATIVE_SYMBOL, chainName: SUPPORTED_CHAIN_NAME };
