const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { createHash } = require("crypto");

/**
 * Test helper: SHA-256 of raw bytes as bytes32 hex. Mirrors what the browser will do
 * (Web Crypto digest over the exact file bytes), so tests use realistic hashes.
 */
function sha256Hex(text) {
  return "0x" + createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

const HASH_A = sha256Hex("certificate-file-A-bytes");
const HASH_B = sha256Hex("certificate-file-B-bytes");
const HASH_C = sha256Hex("certificate-file-C-bytes");
const UNKNOWN = sha256Hex("never-registered");

const Status = { NotFound: 0n, Valid: 1n, Revoked: 2n };

async function deployFixture() {
  const [admin, issuerA, issuerB, outsider, verifier] = await ethers.getSigners();
  const Registry = await ethers.getContractFactory("CertificateRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  return { registry, admin, issuerA, issuerB, outsider, verifier };
}

/** Fixture with issuerA and issuerB approved. */
async function approvedFixture() {
  const base = await deployFixture();
  await base.registry.connect(base.admin).addIssuer(base.issuerA.address);
  await base.registry.connect(base.admin).addIssuer(base.issuerB.address);
  return base;
}

describe("CertificateRegistry", function () {
  // ---------------------------------------------------------------------
  describe("Deployment", function () {
    it("sets the deployer as admin", async function () {
      const { registry, admin } = await loadFixture(deployFixture);
      expect(await registry.admin()).to.equal(admin.address);
    });

    it("starts with no approved issuers", async function () {
      const { registry, admin, issuerA } = await loadFixture(deployFixture);
      expect(await registry.isIssuer(admin.address)).to.equal(false);
      expect(await registry.isIssuer(issuerA.address)).to.equal(false);
    });
  });

  // ---------------------------------------------------------------------
  describe("Admin: addIssuer", function () {
    it("lets the admin approve an issuer and emits IssuerAdded", async function () {
      const { registry, admin, issuerA } = await loadFixture(deployFixture);
      await expect(registry.connect(admin).addIssuer(issuerA.address))
        .to.emit(registry, "IssuerAdded")
        .withArgs(issuerA.address, admin.address);
      expect(await registry.isIssuer(issuerA.address)).to.equal(true);
    });

    it("rejects a non-admin caller with NotAdmin", async function () {
      const { registry, outsider, issuerA } = await loadFixture(deployFixture);
      await expect(registry.connect(outsider).addIssuer(issuerA.address))
        .to.be.revertedWithCustomError(registry, "NotAdmin");
    });

    it("rejects an issuer already approved with IssuerAlreadyApproved", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(admin).addIssuer(issuerA.address))
        .to.be.revertedWithCustomError(registry, "IssuerAlreadyApproved")
        .withArgs(issuerA.address);
    });

    it("rejects the zero address with InvalidAddress", async function () {
      const { registry, admin } = await loadFixture(deployFixture);
      await expect(registry.connect(admin).addIssuer(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "InvalidAddress");
    });

    it("allows the admin to also be approved as an issuer (roles are independent)", async function () {
      const { registry, admin } = await loadFixture(deployFixture);
      await registry.connect(admin).addIssuer(admin.address);
      expect(await registry.isIssuer(admin.address)).to.equal(true);
      expect(await registry.admin()).to.equal(admin.address);
    });
  });

  // ---------------------------------------------------------------------
  describe("Admin: removeIssuer", function () {
    it("removes an issuer and emits IssuerRemoved", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(admin).removeIssuer(issuerA.address))
        .to.emit(registry, "IssuerRemoved")
        .withArgs(issuerA.address, admin.address);
      expect(await registry.isIssuer(issuerA.address)).to.equal(false);
    });

    it("rejects a non-admin caller with NotAdmin", async function () {
      const { registry, outsider, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(outsider).removeIssuer(issuerA.address))
        .to.be.revertedWithCustomError(registry, "NotAdmin");
    });

    it("rejects removing an address that is not approved with IssuerNotApproved", async function () {
      const { registry, admin, outsider } = await loadFixture(deployFixture);
      await expect(registry.connect(admin).removeIssuer(outsider.address))
        .to.be.revertedWithCustomError(registry, "IssuerNotApproved")
        .withArgs(outsider.address);
    });

    it("rejects removing the same issuer twice", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(admin).removeIssuer(issuerA.address);
      await expect(registry.connect(admin).removeIssuer(issuerA.address))
        .to.be.revertedWithCustomError(registry, "IssuerNotApproved");
    });

    it("keeps admin rights if the admin removes itself from the issuer list", async function () {
      const { registry, admin, issuerA } = await loadFixture(deployFixture);
      await registry.connect(admin).addIssuer(admin.address);
      await registry.connect(admin).removeIssuer(admin.address);
      expect(await registry.isIssuer(admin.address)).to.equal(false);
      // Admin power is unaffected by the issuer list.
      await expect(registry.connect(admin).addIssuer(issuerA.address)).to.not.be.reverted;
    });
  });

  // ---------------------------------------------------------------------
  describe("Issuer: issue", function () {
    it("lets an approved issuer register a hash and emits CertificateIssued", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      const tx = await registry.connect(issuerA).issue(HASH_A);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);

      await expect(tx)
        .to.emit(registry, "CertificateIssued")
        .withArgs(HASH_A, issuerA.address, block.timestamp);
    });

    it("rejects a non-issuer with NotIssuer", async function () {
      const { registry, outsider } = await loadFixture(approvedFixture);
      await expect(registry.connect(outsider).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotIssuer");
    });

    it("rejects the admin when the admin is not an approved issuer", async function () {
      const { registry, admin } = await loadFixture(approvedFixture);
      await expect(registry.connect(admin).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotIssuer");
    });

    it("rejects an issuer after it has been removed with NotIssuer", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(admin).removeIssuer(issuerA.address);
      await expect(registry.connect(issuerA).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotIssuer");
    });

    it("rejects the zero hash with InvalidHash", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(issuerA).issue(ethers.ZeroHash))
        .to.be.revertedWithCustomError(registry, "InvalidHash");
    });

    it("rejects a duplicate hash from the same issuer with AlreadyIssued", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await expect(registry.connect(issuerA).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued")
        .withArgs(HASH_A);
    });

    it("rejects a duplicate hash from a different issuer with AlreadyIssued", async function () {
      const { registry, issuerA, issuerB } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await expect(registry.connect(issuerB).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued");
    });

    it("allows many different hashes from the same issuer", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      for (let i = 0; i < 20; i++) {
        await registry.connect(issuerA).issue(sha256Hex(`bulk-cert-${i}`));
      }
      expect((await registry.verify(sha256Hex("bulk-cert-19")))[0]).to.equal(Status.Valid);
    });
  });

  // ---------------------------------------------------------------------
  describe("Issuer: revoke", function () {
    it("lets the original issuer revoke and emits CertificateRevoked", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      const tx = await registry.connect(issuerA).revoke(HASH_A);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);

      await expect(tx)
        .to.emit(registry, "CertificateRevoked")
        .withArgs(HASH_A, issuerA.address, block.timestamp);
    });

    it("rejects revocation by another approved issuer with NotOriginalIssuer", async function () {
      const { registry, issuerA, issuerB } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await expect(registry.connect(issuerB).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");
    });

    it("rejects revocation by the admin with NotOriginalIssuer", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await expect(registry.connect(admin).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");
    });

    it("rejects revocation by an outsider with NotOriginalIssuer", async function () {
      const { registry, issuerA, outsider } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await expect(registry.connect(outsider).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");
    });

    it("rejects revocation of an unknown hash with NotFound", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(issuerA).revoke(UNKNOWN))
        .to.be.revertedWithCustomError(registry, "NotFound")
        .withArgs(UNKNOWN);
    });

    it("rejects revocation of the zero hash with NotFound (zero hash is never registered)", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await expect(registry.connect(issuerA).revoke(ethers.ZeroHash))
        .to.be.revertedWithCustomError(registry, "NotFound");
    });

    it("rejects a second revocation with AlreadyRevoked", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(issuerA).revoke(HASH_A);
      await expect(registry.connect(issuerA).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "AlreadyRevoked")
        .withArgs(HASH_A);
    });

    it("checks authorization before revocation state (non-original issuer on revoked cert gets NotOriginalIssuer)", async function () {
      const { registry, issuerA, issuerB } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(issuerA).revoke(HASH_A);
      await expect(registry.connect(issuerB).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");
    });

    it("does not affect other certificates when one is revoked", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(issuerA).issue(HASH_B);
      await registry.connect(issuerA).revoke(HASH_A);
      expect((await registry.verify(HASH_B))[0]).to.equal(Status.Valid);
    });
  });

  // ---------------------------------------------------------------------
  describe("Removed issuer behaviour (D1)", function () {
    it("keeps previously issued certificates Valid after the issuer is removed", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(admin).removeIssuer(issuerA.address);

      const [status, issuer, issuedAt, revokedAt] = await registry.verify(HASH_A);
      expect(status).to.equal(Status.Valid);
      expect(issuer).to.equal(issuerA.address);
      expect(issuedAt).to.be.gt(0n);
      expect(revokedAt).to.equal(0n);
    });

    it("lets a removed original issuer revoke its previously issued certificate", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(admin).removeIssuer(issuerA.address);

      await expect(registry.connect(issuerA).revoke(HASH_A))
        .to.emit(registry, "CertificateRevoked");
      expect((await registry.verify(HASH_A))[0]).to.equal(Status.Revoked);
    });

    it("still lets a removed issuer revoke after the removal is followed by a re-approval", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(admin).removeIssuer(issuerA.address);
      await registry.connect(admin).addIssuer(issuerA.address);
      await expect(registry.connect(issuerA).revoke(HASH_A)).to.not.be.reverted;
    });

    it("does not let a removed issuer revoke another issuer's certificate", async function () {
      const { registry, admin, issuerA, issuerB } = await loadFixture(approvedFixture);
      await registry.connect(issuerB).issue(HASH_B);
      await registry.connect(admin).removeIssuer(issuerA.address);
      await expect(registry.connect(issuerA).revoke(HASH_B))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");
    });

    it("keeps the original issuer address on certificates after a re-approval", async function () {
      const { registry, admin, issuerA, outsider } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(admin).removeIssuer(issuerA.address);
      await registry.connect(admin).addIssuer(outsider.address); // a different issuer gets approved
      const [, issuer] = await registry.verify(HASH_A);
      expect(issuer).to.equal(issuerA.address);
    });
  });

  // ---------------------------------------------------------------------
  describe("Verify", function () {
    it("returns NotFound with zero fields for an unknown hash and does not revert", async function () {
      const { registry } = await loadFixture(deployFixture);
      const [status, issuer, issuedAt, revokedAt] = await registry.verify(UNKNOWN);
      expect(status).to.equal(Status.NotFound);
      expect(issuer).to.equal(ethers.ZeroAddress);
      expect(issuedAt).to.equal(0n);
      expect(revokedAt).to.equal(0n);
    });

    it("returns NotFound for the zero hash without reverting", async function () {
      const { registry } = await loadFixture(deployFixture);
      const [status] = await registry.verify(ethers.ZeroHash);
      expect(status).to.equal(Status.NotFound);
    });

    it("returns Valid with the correct issuer and issuance timestamp", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      const tx = await registry.connect(issuerA).issue(HASH_A);
      const block = await ethers.provider.getBlock((await tx.wait()).blockNumber);

      const [status, issuer, issuedAt, revokedAt] = await registry.verify(HASH_A);
      expect(status).to.equal(Status.Valid);
      expect(issuer).to.equal(issuerA.address);
      expect(issuedAt).to.equal(BigInt(block.timestamp));
      expect(revokedAt).to.equal(0n);
    });

    it("returns Revoked with the revocation timestamp and keeps the issuance timestamp", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      const issueTx = await registry.connect(issuerA).issue(HASH_A);
      const issueBlock = await ethers.provider.getBlock((await issueTx.wait()).blockNumber);

      await time.increase(3600);

      const revokeTx = await registry.connect(issuerA).revoke(HASH_A);
      const revokeBlock = await ethers.provider.getBlock((await revokeTx.wait()).blockNumber);

      const [status, issuer, issuedAt, revokedAt] = await registry.verify(HASH_A);
      expect(status).to.equal(Status.Revoked);
      expect(issuer).to.equal(issuerA.address);
      expect(issuedAt).to.equal(BigInt(issueBlock.timestamp));
      expect(revokedAt).to.equal(BigInt(revokeBlock.timestamp));
      expect(revokedAt).to.be.gt(issuedAt);
    });

    it("is publicly callable by an address that is not an issuer and not the admin", async function () {
      const { registry, issuerA, verifier } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      expect((await registry.connect(verifier).verify(HASH_A))[0]).to.equal(Status.Valid);
    });

    it("distinguishes three certificates in different states", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      await registry.connect(issuerA).issue(HASH_A);
      await registry.connect(issuerA).issue(HASH_B);
      await registry.connect(issuerA).revoke(HASH_B);
      expect((await registry.verify(HASH_A))[0]).to.equal(Status.Valid);
      expect((await registry.verify(HASH_B))[0]).to.equal(Status.Revoked);
      expect((await registry.verify(HASH_C))[0]).to.equal(Status.NotFound);
    });

    it("a one-byte change in the file produces a hash that is NotFound (modified file)", async function () {
      const { registry, issuerA } = await loadFixture(approvedFixture);
      const original = "certificate content v1";
      const modified = "certificate content v2"; // one character differs
      await registry.connect(issuerA).issue(sha256Hex(original));
      expect((await registry.verify(sha256Hex(original)))[0]).to.equal(Status.Valid);
      expect((await registry.verify(sha256Hex(modified)))[0]).to.equal(Status.NotFound);
    });
  });

  // ---------------------------------------------------------------------
  describe("isIssuer", function () {
    it("returns false for an address that was never approved", async function () {
      const { registry, outsider } = await loadFixture(deployFixture);
      expect(await registry.isIssuer(outsider.address)).to.equal(false);
    });

    it("returns true for an approved issuer and false after removal", async function () {
      const { registry, admin, issuerA } = await loadFixture(approvedFixture);
      expect(await registry.isIssuer(issuerA.address)).to.equal(true);
      await registry.connect(admin).removeIssuer(issuerA.address);
      expect(await registry.isIssuer(issuerA.address)).to.equal(false);
    });
  });

  // ---------------------------------------------------------------------
  describe("SR-01: first registration wins (accepted v1 limitation)", function () {
    // Documents the accepted v1 behaviour. Not a claim that it is secure.
    // Any approved issuer can register a hash first; the record then belongs to it.
    // See docs/SECURITY.md SR-01 and docs/SPEC.md section 9B.

    it("records the first approved issuer, rejects the second with AlreadyIssued, and keeps the original issuer", async function () {
      const { registry, admin, issuerA, issuerB } = await loadFixture(approvedFixture);
      // approvedFixture already approves issuerA and issuerB.
      expect(await registry.isIssuer(issuerA.address)).to.equal(true);
      expect(await registry.isIssuer(issuerB.address)).to.equal(true);

      const firstTx = await registry.connect(issuerA).issue(HASH_A);
      const firstBlock = await ethers.provider.getBlock((await firstTx.wait()).blockNumber);

      // Issuer B, also approved, tries to register the same hash.
      await expect(registry.connect(issuerB).issue(HASH_A))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued")
        .withArgs(HASH_A);

      // The recorded issuer and time are still issuer A's, unchanged by the failed attempt.
      const [status, issuer, issuedAt, revokedAt] = await registry.verify(HASH_A);
      expect(status).to.equal(Status.Valid);
      expect(issuer).to.equal(issuerA.address);
      expect(issuedAt).to.equal(BigInt(firstBlock.timestamp));
      expect(revokedAt).to.equal(0n);

      // Issuer B does not gain revocation power over A's certificate.
      await expect(registry.connect(issuerB).revoke(HASH_A))
        .to.be.revertedWithCustomError(registry, "NotOriginalIssuer");

      // Issuer A remains the only party that can revoke it.
      await expect(registry.connect(issuerA).revoke(HASH_A)).to.emit(registry, "CertificateRevoked");
      expect((await registry.verify(HASH_A))[0]).to.equal(Status.Revoked);
    });

    it("the same behaviour holds if the second issuer is registered after the first has already issued", async function () {
      const { registry, admin, issuerA, outsider } = await loadFixture(deployFixture);
      await registry.connect(admin).addIssuer(issuerA.address);
      await registry.connect(issuerA).issue(HASH_B);

      // A later approval of another issuer does not change the earlier record.
      await registry.connect(admin).addIssuer(outsider.address);
      await expect(registry.connect(outsider).issue(HASH_B))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued");
      expect((await registry.verify(HASH_B))[1]).to.equal(issuerA.address);
    });
  });

  // ---------------------------------------------------------------------
  describe("Full lifecycle (demo flow)", function () {
    it("admin approves, issuer registers, verifier checks, edit fails, issuer revokes", async function () {
      const { registry, admin, issuerA, verifier } = await loadFixture(deployFixture);
      const originalFile = "student-diploma-2026-final";
      const editedFile = "student-diploma-2026-FINAL";
      const hash = sha256Hex(originalFile);

      await registry.connect(admin).addIssuer(issuerA.address);
      await registry.connect(issuerA).issue(hash);
      expect((await registry.connect(verifier).verify(hash))[0]).to.equal(Status.Valid);
      expect((await registry.connect(verifier).verify(sha256Hex(editedFile)))[0]).to.equal(Status.NotFound);

      await registry.connect(issuerA).revoke(hash);
      expect((await registry.connect(verifier).verify(hash))[0]).to.equal(Status.Revoked);
    });
  });
});
