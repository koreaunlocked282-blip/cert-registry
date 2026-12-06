import { getAddress } from "viem";
import { buildAddressWrite } from "./writes";

/**
 * Pure decisions for the admin issuer panel. No network access, no React.
 * The caller reads the on-chain status with isIssuer() just before planning, and passes it in.
 * The contract remains the authority: these checks only stop obviously wrong submissions early.
 */

export type IssuerChangeKind = "add" | "remove";

export type IssuerPlan =
  | {
      ok: true;
      kind: IssuerChangeKind;
      /** EIP-55 checksummed address, shown to the admin before confirming. */
      address: `0x${string}`;
      /** Whether isIssuer(address) must be true after a successful transaction. */
      expectIssuer: boolean;
      action: string;
    }
  | { ok: false; message: string };

const ACTION_LABEL: Record<IssuerChangeKind, string> = {
  add: "Approve issuer",
  remove: "Remove issuer",
};

/**
 * Validates one proposed change. Refuses duplicate approval, removal of a non-issuer, and an
 * unknown on-chain status. Nothing is sent by this function.
 * @param onChainIsIssuer  result of isIssuer(address) read just now; undefined if the read did not finish
 */
export function planIssuerChange(
  kind: IssuerChangeKind,
  input: string,
  onChainIsIssuer: boolean | undefined,
): IssuerPlan {
  const built = buildAddressWrite(kind === "add" ? "addIssuer" : "removeIssuer", input);
  if (!built.ok) return { ok: false, message: built.message };

  if (onChainIsIssuer === undefined) {
    return { ok: false, message: "Could not read this address's status on-chain. Try again. Nothing was sent." };
  }
  if (kind === "add" && onChainIsIssuer) {
    return { ok: false, message: "This address is already an approved issuer. Nothing was sent." };
  }
  if (kind === "remove" && !onChainIsIssuer) {
    return { ok: false, message: "This address is not an approved issuer, so there is nothing to remove. Nothing was sent." };
  }

  return {
    ok: true,
    kind,
    address: getAddress(built.write.args[0].toLowerCase()) as `0x${string}`,
    expectIssuer: kind === "add",
    action: ACTION_LABEL[kind],
  };
}

/**
 * After a confirmed transaction, the UI must show what the contract now says, not what it expected.
 * Returns a message when the on-chain state does not match the planned change.
 */
export function verifyIssuerState(
  plan: { expectIssuer: boolean },
  onChainIsIssuer: boolean | undefined,
): { ok: true } | { ok: false; message: string } {
  if (onChainIsIssuer === undefined) {
    return { ok: false, message: "The transaction is confirmed, but the on-chain status could not be read. Refresh to check again." };
  }
  if (onChainIsIssuer !== plan.expectIssuer) {
    return {
      ok: false,
      message: plan.expectIssuer
        ? "The transaction is confirmed, but the address is not shown as an approved issuer on-chain. Refresh and check the transaction."
        : "The transaction is confirmed, but the address is still an approved issuer on-chain. Refresh and check the transaction.",
    };
  }
  return { ok: true };
}

export type IssuerEvent = {
  kind: "add" | "remove";
  issuer: string;
  blockNumber: bigint;
  logIndex: number;
};

/**
 * Rebuilds the approved set from IssuerAdded / IssuerRemoved logs, applied in chain order.
 * Returns lowercase addresses, sorted. Duplicate adds collapse to one entry.
 */
export function replayIssuerEvents(events: IssuerEvent[]): string[] {
  const ordered = [...events].sort((a, b) => {
    if (a.blockNumber !== b.blockNumber) return a.blockNumber < b.blockNumber ? -1 : 1;
    return a.logIndex - b.logIndex;
  });
  const active = new Set<string>();
  for (const e of ordered) {
    const who = e.issuer.toLowerCase();
    if (!who) continue;
    if (e.kind === "add") active.add(who);
    else active.delete(who);
  }
  return [...active].sort();
}

/** What the approved-issuers count shows. A count is only shown once a list was read from the chain. */
export type IssuerCountState = {
  status: "loading" | "ready" | "error";
  /** True once a list has been read successfully in this view. */
  loaded: boolean;
  list: readonly string[];
};

/**
 * The count text for the dashboard. Never a zero unless the chain was read successfully.
 * - Not loaded yet: "Loading…" while reading, "—" after a failed read.
 * - Loaded: the count of the last successful read (shown while refreshing or after a later failure).
 */
export function issuerCountText(state: IssuerCountState): string {
  if (!state.loaded) return state.status === "error" ? "—" : "Loading…";
  return String(state.list.length);
}
