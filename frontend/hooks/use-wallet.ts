"use client";

import { useCallback, useEffect, useState } from "react";
import { frontendConfig } from "@/lib/config";
import {
  getInjectedProvider,
  readChainId,
  requestAccounts,
  switchToSupportedChain,
  type Eip1193Provider,
} from "@/lib/wallet";
import { friendlyError } from "@/lib/errors";

type Listenable = {
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
};

/**
 * Connects to an injected browser wallet (window.ethereum). Reads public account and chain
 * information only. Signing happens inside the wallet, after the user approves each request.
 */
export function useWallet() {
  const [provider, setProvider] = useState<Eip1193Provider | null>(null);
  const [account, setAccount] = useState<`0x${string}` | undefined>(undefined);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const injected = getInjectedProvider(window);
    // window.ethereum exists only in the browser, so it can be read after mount, never during SSR.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of a browser-only global
    setProvider(injected);
    if (!injected) return;

    let cancelled = false;
    const handleAccounts = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      setAccount(list.length > 0 && /^0x[0-9a-fA-F]{40}$/.test(list[0]!) ? (list[0] as `0x${string}`) : undefined);
    };
    const handleChain = (hex: unknown) => {
      if (typeof hex === "string") setChainId(Number.parseInt(hex, 16));
    };

    // eth_accounts does not open a prompt; it only reports accounts already allowed for this site.
    injected
      .request({ method: "eth_accounts" })
      .then((accounts) => !cancelled && handleAccounts(accounts))
      .catch(() => undefined);
    readChainId(injected)
      .then((id) => !cancelled && setChainId(id))
      .catch(() => undefined);

    const emitter = injected as unknown as Listenable;
    emitter.on?.("accountsChanged", handleAccounts);
    emitter.on?.("chainChanged", handleChain);
    return () => {
      cancelled = true;
      emitter.removeListener?.("accountsChanged", handleAccounts);
      emitter.removeListener?.("chainChanged", handleChain);
    };
  }, []);

  const connect = useCallback(async () => {
    if (!provider) {
      setError("No browser wallet was found. Install a wallet extension, then reload this page.");
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const [first] = await requestAccounts(provider);
      setAccount(first);
      setChainId(await readChainId(provider));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setConnecting(false);
    }
  }, [provider]);

  const switchNetwork = useCallback(async () => {
    if (!provider) return;
    setError(null);
    try {
      const rpc = frontendConfig.state === "ready" ? frontendConfig.rpcUrl : undefined;
      await switchToSupportedChain(provider, rpc);
      setChainId(await readChainId(provider));
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [provider]);

  return { hasWallet: provider !== null, provider, account, chainId, connecting, error, connect, switchNetwork };
}
