/**
 * Root guard. A top-level before-hook runs before every test in the run: if the connected chain is not
 * the local chain 31337 (for example `hardhat test --network sepolia`), nothing runs.
 */
const { assertLocalChain } = require("./support/local-wallet");

before(async function () {
  await assertLocalChain();
});

describe("Test network guard", function () {
  it("the suite is connected to the local chain only", async function () {
    await assertLocalChain();
  });
});
