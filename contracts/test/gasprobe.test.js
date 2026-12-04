/**
 * Exact-minimum probe tests. LOCAL ONLY: the in-process Hardhat network (Osaka rules).
 *
 * Each test injects a fault into the JSON-RPC call and checks the classification.
 * The key property: only confirmed out-of-gas answers move the search. Reverts, transport
 * errors, rate limits, malformed answers and ambiguous text never do.
 */
const { expect } = require("chai");
const { ethers, artifacts } = require("hardhat");
const gasprobe = require("../scripts/lib/gasprobe");

const real = (method, params) => ethers.provider.send(method, params);
const MIN = 435562n; // Osaka local minimum (test reference)

describe("Exact-minimum probe: classification of call errors", function () {
  it("treats confirmed out-of-gas and intrinsic-gas wording as insufficient gas", function () {
    expect(gasprobe.classifyCallError("Transaction ran out of gas")).to.equal("insufficient-gas");
    expect(gasprobe.classifyCallError("out of gas")).to.equal("insufficient-gas");
    expect(gasprobe.classifyCallError("Transaction requires at least 80916 gas but got 21000")).to.equal("insufficient-gas");
    expect(gasprobe.classifyCallError("intrinsic gas too low")).to.equal("insufficient-gas");
    expect(gasprobe.classifyCallError("gas required exceeds allowance (16777216)")).to.equal("insufficient-gas");
  });

  it("does NOT treat a revert as insufficient gas", function () {
    expect(gasprobe.classifyCallError("execution reverted")).to.equal("reverted");
    expect(gasprobe.classifyCallError("VM Exception while processing transaction: revert")).to.equal("reverted");
    expect(gasprobe.classifyCallError("invalid opcode")).to.equal("reverted");
  });

  it("classifies text that matches both patterns as ambiguous, and transport text as unknown", function () {
    expect(gasprobe.classifyCallError("execution reverted: out of gas")).to.equal("ambiguous");
    expect(gasprobe.classifyCallError("eth_call: HTTP 429")).to.equal("unknown");
    expect(gasprobe.classifyCallError("eth_call: no usable response from the endpoint")).to.equal("unknown");
    expect(gasprobe.classifyCallError("request timed out")).to.equal("unknown");
  });
});

describe("Exact-minimum probe: search ceiling", function () {
  let artifact;
  let from;
  before(async function () {
    artifact = await artifacts.readArtifact("CertificateRegistry");
    [from] = (await ethers.getSigners()).map((s) => s.address);
  });

  it("finds the minimum when the ceiling is the default per-transaction cap", async function () {
    const m = await gasprobe.measureExactMinimum(real, { from, data: artifact.bytecode, value: "0x0" });
    expect(m.status).to.equal("minimum");
    expect(m.minGas).to.equal(MIN);
    expect(gasprobe.TX_GAS_CAP).to.equal(16777216n);
  });

  it("finds the minimum when the ceiling is exactly the minimum (a boundary that succeeds)", async function () {
    const m = await gasprobe.measureExactMinimum(real, { from, data: artifact.bytecode, value: "0x0", ceiling: MIN });
    expect(m.status).to.equal("minimum");
    expect(m.minGas).to.equal(MIN);
  });

  it("reports above-ceiling, and never reports the ceiling itself as a minimum, when the minimum is higher", async function () {
    const m = await gasprobe.measureExactMinimum(real, { from, data: artifact.bytecode, value: "0x0", ceiling: MIN - 1n });
    expect(m.status).to.equal("above-ceiling");
    expect(m.minGas).to.equal(null);
    expect(m.detail).to.match(/more gas than the search ceiling/);
  });

  it("refuses a ceiling below the lowest gas value", async function () {
    let message = null;
    try {
      await gasprobe.measureExactMinimum(real, { from, data: artifact.bytecode, value: "0x0", ceiling: 1000n, lo: 21000n });
    } catch (err) {
      message = err.message;
    }
    expect(message).to.match(/below the lowest/);
  });
});

describe("Exact-minimum probe: errors that must NOT drive the search", function () {
  let artifact;
  let from;
  before(async function () {
    artifact = await artifacts.readArtifact("CertificateRegistry");
    [from] = (await ethers.getSigners()).map((s) => s.address);
  });

  const wrap = (fault) => async (method, params) => {
    if (method === "eth_call") {
      const verdict = fault(BigInt(params[0].gas));
      if (verdict) throw new Error(verdict);
    }
    return real(method, params);
  };

  it("HTTP 429 in the middle of the search is inconclusive, never an inflated minimum", async function () {
    const m = await gasprobe.measureExactMinimum(
      wrap((g) => (g >= 1000000n && g <= 3000000n ? "eth_call: HTTP 429" : null)),
      { from, data: artifact.bytecode, value: "0x0" }
    );
    expect(m.status).to.equal("inconclusive");
    expect(m.minGas).to.equal(null);
  });

  it("a timeout at the ceiling is inconclusive, not 'does not succeed'", async function () {
    const m = await gasprobe.measureExactMinimum(wrap(() => "request timed out"), { from, data: artifact.bytecode, value: "0x0" });
    expect(m.status).to.equal("inconclusive");
  });

  it("a revert in the middle of the search is inconclusive and does NOT move the bound up", async function () {
    const m = await gasprobe.measureExactMinimum(
      wrap((g) => (g >= 1000000n && g <= 3000000n ? "execution reverted" : null)),
      { from, data: artifact.bytecode, value: "0x0" }
    );
    expect(m.status).to.equal("inconclusive");
    expect(m.minGas).to.equal(null);
  });

  it("a revert at the ceiling means the creation reverts, not a gas problem", async function () {
    const m = await gasprobe.measureExactMinimum(wrap((g) => (g === gasprobe.TX_GAS_CAP ? "execution reverted" : null)), {
      from,
      data: artifact.bytecode,
      value: "0x0",
    });
    expect(m.status).to.equal("creation-reverts");
    expect(m.minGas).to.equal(null);
  });

  it("an ambiguous error (both out-of-gas and revert wording) is inconclusive", async function () {
    const m = await gasprobe.measureExactMinimum(
      wrap((g) => (g >= 1000000n && g <= 3000000n ? "execution reverted: out of gas" : null)),
      { from, data: artifact.bytecode, value: "0x0" }
    );
    expect(m.status).to.equal("inconclusive");
  });

  it("a malformed result or an empty result without an error is inconclusive", async function () {
    const malformed = async (method, params) => (method === "eth_call" ? { not: "hex" } : real(method, params));
    const empty = async (method, params) => (method === "eth_call" ? "0x" : real(method, params));
    expect((await gasprobe.measureExactMinimum(malformed, { from, data: artifact.bytecode, value: "0x0" })).status).to.equal("inconclusive");
    expect((await gasprobe.measureExactMinimum(empty, { from, data: artifact.bytecode, value: "0x0" })).status).to.equal("inconclusive");
  });

  it("a rate limit on the boundary re-check is inconclusive, even if the search itself succeeded", async function () {
    // The minimum is probed once by the search and once by the boundary re-check. Fail the second probe.
    let atMinimumSeen = 0;
    const m = await gasprobe.measureExactMinimum(
      wrap((g) => {
        if (g === MIN) {
          atMinimumSeen += 1;
          if (atMinimumSeen === 2) return "eth_call: HTTP 429";
        }
        return null;
      }),
      { from, data: artifact.bytecode, value: "0x0" }
    );
    expect(atMinimumSeen).to.equal(2);
    expect(m.status).to.equal("inconclusive");
    expect(m.minGas).to.equal(null);
  });

  it("a clean run still returns the minimum (no false alarms)", async function () {
    const m = await gasprobe.measureExactMinimum(real, { from, data: artifact.bytecode, value: "0x0" });
    expect(m.status).to.equal("minimum");
    expect(m.minGas).to.equal(MIN);
  });
});

describe("Exact-minimum probe: long error text is classified in full", function () {
  // "out of gas" sits before character 160, and "execution reverted" after it. A classifier that
  // shortened the text first would see only the out-of-gas phrase.
  const LONG = "out of gas " + "x".repeat(200) + " execution reverted";

  it("places the two phrases on either side of the 160-character display limit", function () {
    expect(LONG.indexOf("out of gas")).to.be.below(160);
    expect(LONG.indexOf("execution reverted")).to.be.above(160);
  });

  it("classifies the full text as ambiguous, not insufficient gas", function () {
    expect(gasprobe.classifyCallError(LONG)).to.equal("ambiguous");
  });

  it("a single probe with that error is inconclusive, never insufficient gas", async function () {
    const call = async () => {
      throw new Error(LONG);
    };
    const r = await gasprobe.probe(call, { from: "0x" + "1".repeat(40), data: "0x00", value: "0x0" }, 100000n);
    expect(r.kind).to.equal("inconclusive");
  });

  it("in the middle of a search, it stops the measurement and does not move the bound", async function () {
    const ceiling = 1000000n;
    const call = async (method, params) => {
      const gas = BigInt(params[0].gas);
      if (gas === ceiling) return "0x" + "60".repeat(10);
      throw new Error(LONG);
    };
    const m = await gasprobe.measureExactMinimum(call, { from: "0x" + "1".repeat(40), data: "0x00", value: "0x0", ceiling });
    expect(m.status).to.equal("inconclusive");
    expect(m.minGas).to.equal(null);
  });
});
