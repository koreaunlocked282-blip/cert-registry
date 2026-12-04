/**
 * Signed-transaction parity, offline. No network and no broadcast: the signer is an in-memory
 * wallet with no provider, and every check decodes bytes that were never sent anywhere.
 */
const { expect } = require("chai");
const { ethers } = require("hardhat");
const parity = require("../scripts/lib/parity");
const estimate = require("../scripts/lib/estimate");
const { HARDHAT_ACCOUNT_0, HARDHAT_ACCOUNT_1_KEY } = require("./support/local-wallet");

const CEILING = 16777216n; // 2^24
const DATA = "0x60016000556000";
const wallet = new ethers.Wallet(HARDHAT_ACCOUNT_0.key); // no provider: offline signing only
const OTHER_ADDRESS = ethers.computeAddress(HARDHAT_ACCOUNT_1_KEY);

const approved = {
  from: HARDHAT_ACCOUNT_0.address,
  chainId: 31337,
  nonce: 7,
  data: DATA,
  gasLimit: 3500000n,
  maxFeePerGas: 2n * 10n ** 9n,
  maxPriorityFeePerGas: 10n ** 9n,
  gasLimitCeiling: CEILING,
};

/** Signs the explicit request with the given changes applied, the way a tampered signer would. */
async function signed(changes = {}, w = wallet) {
  return w.signTransaction({ ...parity.buildDeployTx(approved), ...changes });
}

describe("Signed-transaction parity (offline)", function () {
  it("builds the explicit deployment request: no recipient, zero value, type 2", function () {
    const req = parity.buildDeployTx(approved);
    expect(req.to).to.equal(null);
    expect(req.value).to.equal(0n);
    expect(req.type).to.equal(2);
    expect(req.data).to.equal(DATA);
  });

  it("accepts a signed transaction whose every field matches the approved values", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed(), approved);
    expect(verdict.ok).to.equal(true);
    expect(verdict.mismatches).to.deep.equal([]);
    expect(verdict.hash).to.match(/^0x[0-9a-f]{64}$/);
  });

  const cases = [
    ["value", { value: 1n }],
    ["to (must be a creation)", { to: OTHER_ADDRESS }],
    ["chainId", { chainId: 1 }],
    ["nonce", { nonce: 8 }],
    ["bytecode", { data: DATA + "00" }],
    ["gasLimit", { gasLimit: approved.gasLimit + 1n }],
    ["maxFeePerGas", { maxFeePerGas: approved.maxFeePerGas + 1n }],
    ["maxPriorityFeePerGas", { maxPriorityFeePerGas: approved.maxPriorityFeePerGas + 1n }],
  ];
  for (const [field, changes] of cases) {
    it(`refuses a signed transaction whose ${field} differs from the approved value`, async function () {
      const verdict = parity.verifySignedDeployTx(ethers, await signed(changes), approved);
      expect(verdict.ok).to.equal(false);
      expect(verdict.mismatches.map((m) => m.field)).to.include(field);
    });
  }

  it("refuses a transaction signed by a different key than the approved sender", async function () {
    const other = new ethers.Wallet(HARDHAT_ACCOUNT_1_KEY);
    const verdict = parity.verifySignedDeployTx(ethers, await signed({}, other), approved);
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.include("sender");
  });

  it("refuses when the approved sender is a different address from the one that signed", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed(), { ...approved, from: OTHER_ADDRESS });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.include("sender");
  });

  it("refuses a gas limit above the ceiling, even when it matches the approved gas limit", async function () {
    const over = CEILING + 1n;
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ gasLimit: over }), { ...approved, gasLimit: over });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.deep.equal(["gasLimit ceiling"]);
  });

  it("refuses a legacy (type 0) signed transaction", async function () {
    const legacy = await wallet.signTransaction({ to: null, data: DATA, value: 0n, nonce: 7, chainId: 31337, type: 0, gasLimit: 3500000n, gasPrice: 10n ** 9n });
    const verdict = parity.verifySignedDeployTx(ethers, legacy, approved);
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches[0].field).to.equal("signed transaction");
  });

  it("refuses input that is not a type 2 transaction, and undecodable type 2 bytes", function () {
    expect(parity.verifySignedDeployTx(ethers, "0x1234", approved).ok).to.equal(false);
    expect(parity.verifySignedDeployTx(ethers, undefined, approved).ok).to.equal(false);
    const garbage = parity.verifySignedDeployTx(ethers, "0x02" + "00".repeat(5), approved);
    expect(garbage.ok).to.equal(false);
    expect(garbage.mismatches[0].field).to.equal("decode");
  });

  it("never echoes the signed bytes in a mismatch, so a refusal cannot leak the transaction", async function () {
    const raw = await signed({ value: 1n });
    const verdict = parity.verifySignedDeployTx(ethers, raw, approved);
    const text = JSON.stringify(verdict);
    expect(text).to.not.include(raw.slice(2, 80));
    expect(text).to.not.include(raw);
  });
});

describe("Access-list parity (offline)", function () {
  const THIRD_ADDRESS = ethers.computeAddress("0x" + "11".repeat(32));
  const entry = (storageKeys = []) => ({ address: OTHER_ADDRESS, storageKeys });

  it("treats an absent approved access list and an empty signed access list as equal", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: [] }), approved);
    expect(verdict.ok).to.equal(true);
    expect(verdict.mismatches).to.deep.equal([]);
  });

  it("treats an empty approved access list and an absent signed access list as equal", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed(), { ...approved, accessList: [] });
    expect(verdict.ok).to.equal(true);
  });

  it("refuses an unexpected access list when the approved deployment has none", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: [entry()] }), approved);
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.deep.equal(["accessList"]);
    expect(verdict.hash).to.match(/^0x[0-9a-f]{64}$/);
  });

  it("refuses an access list when the approved list is empty and the signed one has an entry", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: [entry()] }), { ...approved, accessList: [] });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.include("accessList");
  });

  it("accepts a supported non-empty approved access list when the signed list matches it exactly", async function () {
    const list = [entry([ethers.zeroPadValue("0x01", 32)])];
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: list }), { ...approved, accessList: list });
    expect(verdict.ok).to.equal(true);
    expect(verdict.mismatches).to.deep.equal([]);
  });

  it("refuses a signed access list whose storage keys differ from the approved list", async function () {
    const approvedList = [entry([ethers.zeroPadValue("0x01", 32)])];
    const signedList = [entry([ethers.zeroPadValue("0x02", 32)])];
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: signedList }), { ...approved, accessList: approvedList });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.deep.equal(["accessList"]);
  });

  it("refuses a signed access list with an extra entry beyond the approved one", async function () {
    const approvedList = [entry()];
    const signedList = [entry(), { address: THIRD_ADDRESS, storageKeys: [] }];
    const verdict = parity.verifySignedDeployTx(ethers, await signed({ accessList: signedList }), { ...approved, accessList: approvedList });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.include("accessList");
  });

  it("fails closed when the approved access list is malformed", async function () {
    const verdict = parity.verifySignedDeployTx(ethers, await signed(), { ...approved, accessList: "not-a-list" });
    expect(verdict.ok).to.equal(false);
    expect(verdict.mismatches.map((m) => m.field)).to.include("accessList");
  });

  it("buildDeployTx carries the approved access list, defaulting to an empty list", function () {
    expect(parity.buildDeployTx(approved).accessList).to.deep.equal([]);
    const list = [entry()];
    expect(parity.buildDeployTx({ ...approved, accessList: list }).accessList).to.equal(list);
  });

});

describe("Gas-limit ceiling check", function () {
  it("accepts a gas limit equal to the ceiling and below it", function () {
    expect(estimate.checkGasLimitCeiling(CEILING, CEILING).ok).to.equal(true);
    expect(estimate.checkGasLimitCeiling(3500000n, CEILING).ok).to.equal(true);
  });
  it("refuses a gas limit above the ceiling", function () {
    const r = estimate.checkGasLimitCeiling(CEILING + 1n, CEILING);
    expect(r.ok).to.equal(false);
    expect(r.detail).to.match(/above the ceiling/);
  });
  it("refuses zero, negative, or non-bigint gas limits", function () {
    expect(estimate.checkGasLimitCeiling(0n, CEILING).ok).to.equal(false);
    expect(estimate.checkGasLimitCeiling(-1n, CEILING).ok).to.equal(false);
    expect(estimate.checkGasLimitCeiling(3500000, CEILING).ok).to.equal(false);
  });
});
