/**
 * Test-only helpers. LOCAL ONLY: the in-process Hardhat network, chain 31337.
 *
 * The keys below are Hardhat's PUBLIC default accounts #0 and #1, published in every Hardhat project.
 * They have no value on any real network. localWallet() and assertLocalChain() refuse to proceed unless
 * the connected chain is 31337, so a test run pointed at Sepolia fails before any transaction.
 */
const { ethers } = require("hardhat");

const LOCAL_CHAIN_ID = 31337;
const HARDHAT_ACCOUNT_0 = {
  key: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
};
const HARDHAT_ACCOUNT_1_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

async function assertLocalChain() {
  const { chainId } = await ethers.provider.getNetwork();
  if (Number(chainId) !== LOCAL_CHAIN_ID) {
    throw new Error(
      `Test refused: the connected chain is ${Number(chainId)}, not the local chain ${LOCAL_CHAIN_ID}. ` +
        "Tests never run on a real network."
    );
  }
}

/** A signing wallet for Hardhat account #0, connected to the local provider. */
async function localWallet() {
  await assertLocalChain();
  const wallet = new ethers.Wallet(HARDHAT_ACCOUNT_0.key, ethers.provider);
  if (wallet.address !== HARDHAT_ACCOUNT_0.address) throw new Error("unexpected local account #0 address");
  return wallet;
}

/** A second local wallet (Hardhat account #1), used to build a signature from the wrong key. */
async function otherLocalWallet() {
  await assertLocalChain();
  return new ethers.Wallet(HARDHAT_ACCOUNT_1_KEY, ethers.provider);
}

module.exports = { LOCAL_CHAIN_ID, HARDHAT_ACCOUNT_0, HARDHAT_ACCOUNT_1_KEY, assertLocalChain, localWallet, otherLocalWallet };
