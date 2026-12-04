/**
 * LOCAL REGRESSION EVIDENCE ONLY. Runs under the Hardhat `amsterdam` hardfork
 * (hardhat.amsterdam.config.js). It proves what the local Amsterdam implementation computes.
 * It does NOT prove what the live Sepolia chain computes; that needs the live probe on the chain.
 *
 * Run with: npx hardhat test --config hardhat.amsterdam.config.js
 */
const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const gasprobe = require("../scripts/lib/gasprobe");
const estimate = require("../scripts/lib/estimate");
const artifact = require("../artifacts/contracts/CertificateRegistry.sol/CertificateRegistry.json");

const call = (method, params) => ethers.provider.send(method, params);
const ZERO = ethers.ZeroAddress;

describe("Local Amsterdam regression (not live-chain evidence)", function () {
  const ref = estimate.referenceForChain(11155111);

  it("deployed gasUsed and the exact minimum both equal the pinned Sepolia reference", async function () {
    const [deployer] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("CertificateRegistry", deployer);
    const contract = await factory.deploy();
    const receipt = await (await contract.deploymentTransaction()).wait();
    expect(receipt.gasUsed).to.equal(ref.deployGas);

    const m = await gasprobe.measureExactMinimum(call, {
      from: deployer.address,
      data: artifact.bytecode,
      value: "0x0",
      ceiling: ref.searchCeiling,
    });
    expect(m.status).to.equal("minimum");
    expect(m.minGas).to.equal(ref.deployGas);
    expect(m.runtimeBytes).to.equal(ref.runtimeBytes);
    expect(estimate.checkExactMinimum(m, ref).ok).to.equal(true);
  });

  it("a funded zero-sender CREATE target lowers the minimum by exactly 183,600 gas", async function () {
    const zeroNonce = Number(await ethers.provider.getTransactionCount(ZERO, "latest"));
    const target = ethers.getCreateAddress({ from: ZERO, nonce: zeroNonce });

    const before = await gasprobe.measureExactMinimum(call, { from: ZERO, data: artifact.bytecode, value: "0x0", ceiling: ref.searchCeiling });
    expect(before.status).to.equal("minimum");
    expect(before.minGas).to.equal(ref.deployGas);

    await network.provider.send("hardhat_setBalance", [target, "0x1"]);
    const after = await gasprobe.measureExactMinimum(call, { from: ZERO, data: artifact.bytecode, value: "0x0", ceiling: ref.searchCeiling });
    expect(after.status).to.equal("minimum");
    expect(before.minGas - after.minGas).to.equal(183600n);
  });
});
