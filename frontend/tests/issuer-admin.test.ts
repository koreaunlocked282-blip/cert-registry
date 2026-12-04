import { describe, expect, it } from "vitest";
import { planIssuerChange, verifyIssuerState, replayIssuerEvents, type IssuerEvent } from "@/lib/issuer-admin";

const A = "0x1234567890abcdef1234567890abcdef12345678";
const B = "0x2222222222222222222222222222222222222222";
const ZERO = "0x0000000000000000000000000000000000000000";

describe("planIssuerChange (validation before the confirmation step; nothing is sent here)", () => {
  it("approves a new valid address and returns it checksummed", () => {
    const plan = planIssuerChange("add", A, false);
    expect(plan).toMatchObject({ ok: true, kind: "add", expectIssuer: true, action: "Approve issuer" });
    if (plan.ok) expect(plan.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
  });

  it("refuses a duplicate approval: the address is already an approved issuer on-chain", () => {
    const plan = planIssuerChange("add", A, true);
    expect(plan).toMatchObject({ ok: false });
    if (!plan.ok) expect(plan.message).toMatch(/already an approved issuer/);
  });

  it("refuses removal of an address that is not an approved issuer", () => {
    const plan = planIssuerChange("remove", A, false);
    expect(plan).toMatchObject({ ok: false });
    if (!plan.ok) expect(plan.message).toMatch(/nothing to remove/);
  });

  it("allows removal of an approved issuer", () => {
    expect(planIssuerChange("remove", A, true)).toMatchObject({ ok: true, kind: "remove", expectIssuer: false });
  });

  it("refuses the zero address", () => {
    expect(planIssuerChange("add", ZERO, false)).toMatchObject({ ok: false });
  });

  it("refuses a malformed address", () => {
    expect(planIssuerChange("add", "0x123", false)).toMatchObject({ ok: false });
    expect(planIssuerChange("add", "", false)).toMatchObject({ ok: false });
  });

  it("refuses while the on-chain status is still unknown (a failed or pending read is not a 'no')", () => {
    const plan = planIssuerChange("add", A, undefined);
    expect(plan).toMatchObject({ ok: false });
    if (!plan.ok) expect(plan.message).toMatch(/Nothing was sent/);
  });
});

describe("verifyIssuerState (the UI shows the contract's state after a confirmed transaction)", () => {
  it("accepts an add when the contract reports the address as an issuer", () => {
    expect(verifyIssuerState({ expectIssuer: true }, true)).toEqual({ ok: true });
  });

  it("accepts a remove when the contract reports the address as not an issuer", () => {
    expect(verifyIssuerState({ expectIssuer: false }, false)).toEqual({ ok: true });
  });

  it("flags an add that the contract does not reflect", () => {
    const r = verifyIssuerState({ expectIssuer: true }, false);
    expect(r).toMatchObject({ ok: false });
  });

  it("flags a remove that the contract does not reflect", () => {
    const r = verifyIssuerState({ expectIssuer: false }, true);
    expect(r).toMatchObject({ ok: false });
  });

  it("never reports success when the post-transaction read failed", () => {
    expect(verifyIssuerState({ expectIssuer: true }, undefined)).toMatchObject({ ok: false });
  });
});

describe("replayIssuerEvents (approved set from logs, in chain order)", () => {
  const add = (issuer: string, blockNumber: bigint, logIndex = 0): IssuerEvent => ({ kind: "add", issuer, blockNumber, logIndex });
  const remove = (issuer: string, blockNumber: bigint, logIndex = 0): IssuerEvent => ({ kind: "remove", issuer, blockNumber, logIndex });

  it("returns an empty set when there are no events", () => {
    expect(replayIssuerEvents([])).toEqual([]);
  });

  it("keeps an address that was added and not removed", () => {
    expect(replayIssuerEvents([add(A, 10n)])).toEqual([A]);
  });

  it("drops an address that was removed after it was added", () => {
    expect(replayIssuerEvents([add(A, 10n), remove(A, 11n)])).toEqual([]);
  });

  it("re-adds an address that was removed and added again", () => {
    expect(replayIssuerEvents([add(A, 10n), remove(A, 11n), add(A, 12n)])).toEqual([A]);
  });

  it("applies events in chain order even when the input is shuffled", () => {
    expect(replayIssuerEvents([remove(A, 11n), add(A, 10n)])).toEqual([]);
  });

  it("uses log index to order events within the same block", () => {
    expect(replayIssuerEvents([remove(A, 10n, 2), add(A, 10n, 1)])).toEqual([]);
    expect(replayIssuerEvents([add(A, 10n, 1), remove(A, 10n, 2)])).toEqual([]);
    expect(replayIssuerEvents([add(A, 10n, 2), remove(A, 10n, 1)])).toEqual([A]);
  });

  it("collapses case differences and duplicate adds to one lowercase entry", () => {
    const upper = A.toUpperCase().replace("0X", "0x");
    expect(replayIssuerEvents([add(A, 10n), add(upper, 11n)])).toEqual([A]);
  });

  it("returns a sorted list of several issuers", () => {
    expect(replayIssuerEvents([add(B, 10n), add(A, 11n)])).toEqual([A, B].sort());
  });
});
