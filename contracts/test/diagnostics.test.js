/**
 * Diagnostic helpers (read-only). LOCAL ONLY: the in-process Hardhat network.
 * Proves the methods work and that the classification is right. Sends no transaction.
 */
const { expect } = require("chai");
const { ethers, artifacts } = require("hardhat");
const estimate = require("../scripts/lib/estimate");
const diag = require("../scripts/lib/diagnostics");

const call = (method, params) => ethers.provider.send(method, params);
const LOCAL_REF = () => estimate.referenceForChain(31337, { allowTestReferences: true });

describe("Estimate diagnostics (read-only, local Hardhat)", function () {
  let artifact;
  let deployer;

  before(async function () {
    artifact = await artifacts.readArtifact("CertificateRegistry");
    [deployer] = await ethers.getSigners();
  });

  it("the endpoint's estimate for each variant matches the local measurement", async function () {
    const variants = await diag.estimateVariants(call, { from: deployer.address, data: artifact.bytecode });
    expect(variants.admin_from_latest).to.equal(LOCAL_REF().deployGas);
    expect(variants.explicit_value_zero).to.equal(LOCAL_REF().deployGas);
  });

  it("an error in one variant is reported without hiding the others", async function () {
    const variants = await diag.estimateVariants(async (method, params) => {
      if (params[0].from === diag.ZERO_ADDRESS) throw new Error("simulated provider error");
      return call(method, params);
    }, { from: deployer.address, data: artifact.bytecode });
    expect(variants.zero_address_from).to.match(/simulated provider error/);
    expect(variants.admin_from_latest).to.equal(LOCAL_REF().deployGas);
  });

  it("the exact-minimum measurement equals the local reference and is confirmed at its boundary", async function () {
    const m = await diag.measureExactMinimum(call, { from: deployer.address, data: artifact.bytecode, value: "0x0" });
    expect(m.status).to.equal("minimum");
    expect(m.minGas).to.equal(LOCAL_REF().deployGas);
    expect(m.runtimeBytes).to.equal((artifact.deployedBytecode.length - 2) / 2);
    expect(estimate.checkExactMinimum(m, LOCAL_REF()).ok).to.equal(true);
  });

  describe("assessEstimate", function () {
    const ref = () => LOCAL_REF();
    const minimum = (minGas) => ({ status: "minimum", minGas, runtimeBytes: 1771, detail: "ok" });

    it("reports the exact minimum and the provider estimate as two separate observations", function () {
      const lines = diag.assessEstimate({ liveEstimate: 435562n, measurement: minimum(435562n), reference: ref() });
      expect(lines).to.have.length(2);
      expect(lines[0]).to.match(/^Exact minimum:/);
      expect(lines[1]).to.match(/^Provider estimate:/);
    });

    it("flags an estimate that is more than 10% above the minimum", function () {
      const lines = diag.assessEstimate({ liveEstimate: 2970476n, measurement: minimum(435562n), reference: ref() });
      expect(lines[1]).to.match(/more than 10% above/);
    });

    it("reports a measurement that is not a clean minimum as a failure", function () {
      const lines = diag.assessEstimate({
        liveEstimate: 435562n,
        measurement: { status: "inconclusive", minGas: null, runtimeBytes: null, detail: "inconclusive: rate limit" },
        reference: ref(),
      });
      expect(lines[0]).to.match(/was not established/);
    });
  });
});

describe("Creation calibration (read-only, local Hardhat)", function () {
  it("compares the endpoint estimate with gasUsed for a recent creation, and they match locally", async function () {
    const [deployer] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("CertificateRegistry", deployer);
    await factory.deploy(); // a recent creation on the local chain
    const cal = await diag.calibrateWithRecentCreation(call, { maxBlocks: 30 });
    expect(cal, "a recent creation must be found").to.not.equal(null);
    expect(cal.gasUsed > 0n).to.equal(true);
    expect(cal.endpointEstimate).to.equal(cal.gasUsed);
    expect(cal.ratio).to.equal(1);
  });
});
