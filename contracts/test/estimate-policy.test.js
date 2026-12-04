/**
 * Gas and fee policy tests. LOCAL ONLY. No network access except the in-process Hardhat network.
 *
 * - The measured reference must match the current artifact. If the contract changes, this fails
 *   on purpose until the reference is re-measured.
 * - The live-estimate tolerance and the EIP-1559 fee rules are checked at their exact boundaries.
 */
const { expect } = require("chai");
const { ethers, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");
const estimate = require("../scripts/lib/estimate");

describe("Measured reference (pins the gas measurement, per chain)", function () {
  const SEPOLIA = 11155111;
  const LOCAL = 31337;
  const localRef = () => estimate.referenceForChain(LOCAL, { allowTestReferences: true });

  it("the contract code matches the measured reference fingerprint", async function () {
    const artifact = await artifacts.readArtifact("CertificateRegistry");
    const result = estimate.checkBytecodeReference(artifact.bytecode);
    expect(result.ok, result.detail).to.equal(true);
  });

  it("refuses altered bytecode: one bit flipped inside the code part (negative test)", async function () {
    const artifact = await artifacts.readArtifact("CertificateRegistry");
    const { codeBytes } = estimate.bytecodeFingerprint(artifact.bytecode);
    const bytes = Buffer.from(artifact.bytecode.slice(2), "hex");
    const index = 1 + Math.floor(codeBytes / 2); // well inside the code part, not the metadata trailer
    bytes[index] ^= 0x01;
    const altered = "0x" + bytes.toString("hex");
    const result = estimate.checkBytecodeReference(altered);
    expect(result.ok).to.equal(false);
    expect(result.detail).to.match(/does not match the measured reference/);
    expect(result.codeSha256).to.not.equal(estimate.REFERENCE_CODE_SHA256);
    expect(estimate.REFERENCE_CODE_SHA256).to.equal("656b2c7819561e62bac0b3157189ee157d72b5d08412113df2fa6ba4f2f9bda8");
  });

  it("the local Osaka estimate equals gasUsed and equals the local test reference", async function () {
    const artifact = await artifacts.readArtifact("CertificateRegistry");
    const [deployer] = await ethers.getSigners();
    const estimated = await ethers.provider.estimateGas({ from: deployer.address, data: artifact.bytecode });
    const factory = await ethers.getContractFactory("CertificateRegistry", deployer);
    const receipt = await (await factory.deploy()).deploymentTransaction().wait();
    expect(estimated).to.equal(receipt.gasUsed);
    expect(estimated).to.equal(localRef().deployGas);
    expect(localRef().deployGas).to.equal(435562n);
  });

  it("the Sepolia reference is the Glamsterdam value, pinned with its evidence", function () {
    const ref = estimate.referenceForChain(SEPOLIA);
    expect(ref.deployGas).to.equal(2945928n);
    expect(ref.runtimeBytes).to.equal(1771);
    expect(ref.testOnly).to.equal(false);
    expect(ref.evidence.length).to.be.greaterThan(0);
  });

  it("refuses an unknown chain ID", function () {
    expect(() => estimate.referenceForChain(1)).to.throw(lib.ConfigError, /No gas reference is pinned for chain ID 1/);
  });

  it("refuses the local test reference unless a test explicitly allows it", function () {
    expect(() => estimate.referenceForChain(LOCAL)).to.throw(lib.ConfigError, /local tests only/);
    expect(estimate.referenceForChain(LOCAL, { allowTestReferences: true }).deployGas).to.equal(435562n);
  });
});

describe("Exact-minimum check (no tolerance: must equal the pinned value)", function () {
  const REF = estimate.referenceForChain(11155111);
  const measured = (overrides = {}) => ({
    status: "minimum",
    minGas: REF.deployGas,
    runtimeBytes: REF.runtimeBytes,
    detail: "ok",
    ...overrides,
  });

  it("accepts a clean minimum that equals the pinned value and runtime length", function () {
    expect(estimate.checkExactMinimum(measured(), REF).ok).to.equal(true);
  });

  it("refuses one gas unit away from the pinned value, in either direction", function () {
    expect(estimate.checkExactMinimum(measured({ minGas: REF.deployGas - 1n }), REF).ok).to.equal(false);
    expect(estimate.checkExactMinimum(measured({ minGas: REF.deployGas + 1n }), REF).ok).to.equal(false);
  });

  it("refuses the Osaka value on Sepolia", function () {
    expect(estimate.checkExactMinimum(measured({ minGas: 435562n }), REF).ok).to.equal(false);
  });

  it("refuses a different runtime length", function () {
    expect(estimate.checkExactMinimum(measured({ runtimeBytes: 1770 }), REF).ok).to.equal(false);
  });

  it("refuses any measurement that is not a clean minimum (inconclusive, above-ceiling, reverts)", function () {
    for (const status of ["inconclusive", "above-ceiling", "creation-reverts"]) {
      const result = estimate.checkExactMinimum(measured({ status, minGas: null, runtimeBytes: null }), REF);
      expect(result.ok, status).to.equal(false);
      expect(result.detail).to.match(/No transaction was sent/);
    }
    expect(estimate.checkExactMinimum(null, REF).ok).to.equal(false);
  });
});

describe("Metadata trailer handling", function () {
  it("removes the trailing CBOR metadata using its 2-byte length", function () {
    // 3 code bytes, then metadata of 2 bytes, then the 2-byte length (0x0002).
    const buf = Buffer.from("aabbcc" + "a1b2" + "0002", "hex");
    expect(estimate.stripMetadataTrailer(buf).toString("hex")).to.equal("aabbcc");
  });

  it("leaves the input unchanged when the length does not fit", function () {
    const buf = Buffer.from("aabbcc" + "ffff", "hex"); // length 0xffff is longer than the buffer
    expect(estimate.stripMetadataTrailer(buf).toString("hex")).to.equal(buf.toString("hex"));
  });

  it("produces the same code fingerprint when only the metadata trailer differs", function () {
    const code = "6080604052" + "00".repeat(20);
    const a = "0x" + code + "a1" + "01".repeat(30) + "0020";
    const b = "0x" + code + "a1" + "02".repeat(30) + "0020";
    expect(estimate.bytecodeFingerprint(a).codeSha256).to.equal(estimate.bytecodeFingerprint(b).codeSha256);
    expect(estimate.bytecodeFingerprint(a).fullSha256).to.not.equal(estimate.bytecodeFingerprint(b).fullSha256);
  });

  it("refuses input that is not 0x-hex", function () {
    expect(() => estimate.bytecodeFingerprint("0xzz")).to.throw(lib.ConfigError);
    expect(() => estimate.bytecodeFingerprint(null)).to.throw(lib.ConfigError);
  });
});

describe("Provider estimate band (asymmetric: never below the exact minimum, at most +10% above it)", function () {
  const M = estimate.referenceForChain(11155111).deployGas; // 2,945,928
  const check = (liveEstimate) => estimate.checkProviderEstimate({ liveEstimate, minimum: M });

  it("accepts the minimum itself", function () {
    expect(check(M).ok).to.equal(true);
  });

  it("refuses one unit below the minimum (undershoot is the dangerous direction)", function () {
    expect(check(M - 1n).ok).to.equal(false);
    expect(check(M - 1n).detail).to.match(/below the exact minimum/);
  });

  it("accepts the exact +10% upper boundary and refuses one unit beyond it", function () {
    // M * 1.10 = 3,240,520.8, so 3,240,520 is the largest accepted estimate.
    expect(check(3240520n).ok).to.equal(true);
    expect(check(3240521n).ok).to.equal(false);
  });

  it("accepts the 2,970,476 provider estimate observed on PublicNode (0.83% above the minimum)", function () {
    const result = check(2970476n);
    expect(result.ok).to.equal(true);
    expect(result.detail).to.match(/24548 gas above/);
  });

  it("refuses the Osaka value as a provider estimate on Sepolia (below the minimum)", function () {
    expect(check(435562n).ok).to.equal(false);
  });

  it("refuses missing, zero, negative, or non-bigint estimates, and a missing minimum", function () {
    expect(check(0n).ok).to.equal(false);
    expect(check(-1n).ok).to.equal(false);
    expect(check(2945928).ok).to.equal(false);
    expect(check(undefined).ok).to.equal(false);
    expect(estimate.checkProviderEstimate({ liveEstimate: M, minimum: null }).ok).to.equal(false);
  });
});

describe("EIP-1559 fee planning", function () {
  it("uses the node's maxFeePerGas and maxPriorityFeePerGas", function () {
    const fees = estimate.planFees({ maxFeePerGas: 7682n, maxPriorityFeePerGas: 2n, gasPrice: 3842n });
    expect(fees).to.deep.equal({ maxFeePerGas: 7682n, maxPriorityFeePerGas: 2n });
  });

  it("clamps the priority fee so it never exceeds the cap", function () {
    const fees = estimate.planFees({ maxFeePerGas: 5n, maxPriorityFeePerGas: 9n });
    expect(fees.maxPriorityFeePerGas).to.equal(5n);
  });

  it("refuses when maxPriorityFeePerGas is missing", function () {
    expect(() => estimate.planFees({ maxFeePerGas: 10n, maxPriorityFeePerGas: null })).to.throw(/fee data is missing/);
  });

  it("refuses a legacy-only node (gasPrice without EIP-1559 fields)", function () {
    expect(() => estimate.planFees({ maxFeePerGas: null, maxPriorityFeePerGas: null, gasPrice: 9n })).to.throw(/fee data is missing/);
  });

  it("refuses a zero or missing fee cap", function () {
    expect(() => estimate.planFees({ maxFeePerGas: 0n, maxPriorityFeePerGas: 0n })).to.throw(/fee data is missing/);
    expect(() => estimate.planFees(null)).to.throw(/fee data is missing/);
  });
});

describe("Fee ceiling and fee drift", function () {
  const GWEI = 10n ** 9n;

  it("allows a cap at the ceiling and refuses one above it", function () {
    expect(estimate.checkFeeCeiling(50n * GWEI).ok).to.equal(true);
    expect(estimate.checkFeeCeiling(50n * GWEI + 1n).ok).to.equal(false);
  });

  it("allows an unchanged or lower fee cap at send time", function () {
    expect(estimate.checkFeeDrift(7682n, 7682n).ok).to.equal(true);
    expect(estimate.checkFeeDrift(7682n, 100n).ok).to.equal(true);
  });

  it("refuses any increase above the approved cap, with a clear reason", function () {
    const result = estimate.checkFeeDrift(7682n, 7683n);
    expect(result.ok).to.equal(false);
    expect(result.detail).to.match(/Fees rose after the preview/);
    expect(result.detail).to.match(/No transaction was sent/);
  });

  it("refuses when the live cap is not a bigint", function () {
    expect(estimate.checkFeeDrift(7682n, null).ok).to.equal(false);
  });
});
