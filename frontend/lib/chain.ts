import { sepolia } from "viem/chains";

/** The only chain this frontend supports. Sepolia testnet. */
export const SUPPORTED_CHAIN_ID = 11155111 as const;
export const SUPPORTED_CHAIN = sepolia;
export const SUPPORTED_CHAIN_NAME = "Sepolia testnet";
export const EXPLORER_BASE_URL = "https://sepolia.etherscan.io";

/** Test ETH only. The wallet must show this symbol. */
export const NATIVE_SYMBOL = "ETH (Sepolia test)";

export function txExplorerUrl(hash: string): string {
  return `${EXPLORER_BASE_URL}/tx/${hash}`;
}

export function addressExplorerUrl(address: string): string {
  return `${EXPLORER_BASE_URL}/address/${address}`;
}
