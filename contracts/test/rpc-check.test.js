/**
 * Read-only RPC connectivity check tests. LOCAL ONLY.
 *
 * fetch is replaced by a fake. No request leaves the machine. The tests prove that:
 * - Only eth_chainId and eth_blockNumber are ever sent (no state-changing methods).
 * - Wrong chain IDs fail, including mainnet (chain ID 1).
 * - Plain http and localhost are refused before any request is sent.
 * - Neither the full URL (which can hold an API key) nor a provider error message is echoed.
 */
const { expect } = require("chai");
const { checkSepoliaRpc } = require("../scripts/lib/rpc");

const URL_WITH_KEY = "https://sepolia.example-provider.test/v2/SECRETPATHVALUE123";

/** Fake fetch that answers from a table keyed by JSON-RPC method. */
function fakeFetch(answers, calls = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.method);
    const answer = answers[body.method];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error("unexpected method in test");
    return {
      ok: answer.httpStatus ? false : true,
      status: answer.httpStatus || 200,
      json: async () => answer.json,
    };
  };
}

const healthy = {
  eth_chainId: { json: { jsonrpc: "2.0", id: 1, result: "0xaa36a7" } },
  eth_blockNumber: { json: { jsonrpc: "2.0", id: 1, result: "0x1a2b3c" } },
};

describe("Sepolia RPC connectivity check (read-only, injected fetch)", function () {
  it("passes for chain ID 11155111 and reports the block number", async function () {
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(healthy) });
    expect(result.ok).to.equal(true);
    expect(result.chainId).to.equal(11155111);
    expect(result.blockNumber).to.equal(0x1a2b3c);
    expect(result.problems).to.deep.equal([]);
  });

  it("fails on mainnet (chain ID 1) and says not to deploy", async function () {
    const answers = { ...healthy, eth_chainId: { json: { jsonrpc: "2.0", id: 1, result: "0x1" } } };
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(answers) });
    expect(result.ok).to.equal(false);
    expect(result.problems.join(" ")).to.match(/chain ID 1, expected 11155111/);
    expect(result.problems.join(" ")).to.match(/Do not deploy/);
  });

  it("sends only read methods", async function () {
    const calls = [];
    await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(healthy, calls) });
    expect(calls).to.deep.equal(["eth_chainId", "eth_blockNumber"]);
  });

  it("refuses plain http and sends no request", async function () {
    const calls = [];
    const result = await checkSepoliaRpc({ url: "http://sepolia.example.test/", fetchImpl: fakeFetch(healthy, calls) });
    expect(result.ok).to.equal(false);
    expect(result.problems[0]).to.match(/must start with https/);
    expect(calls).to.have.length(0);
  });

  it("refuses localhost and sends no request", async function () {
    const calls = [];
    const result = await checkSepoliaRpc({ url: "https://localhost:8545/", fetchImpl: fakeFetch(healthy, calls) });
    expect(result.ok).to.equal(false);
    expect(calls).to.have.length(0);
  });

  it("refuses a missing URL and sends no request", async function () {
    const calls = [];
    const result = await checkSepoliaRpc({ url: undefined, fetchImpl: fakeFetch(healthy, calls) });
    expect(result.ok).to.equal(false);
    expect(result.problems[0]).to.match(/SEPOLIA_RPC_URL is missing/);
    expect(calls).to.have.length(0);
  });

  it("does not echo the URL path when the network fails", async function () {
    const failing = { eth_chainId: new TypeError(`fetch failed for ${URL_WITH_KEY}`) };
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(failing) });
    expect(result.ok).to.equal(false);
    expect(JSON.stringify(result)).to.not.include("SECRETPATHVALUE123");
    expect(result.host).to.equal("sepolia.example-provider.test");
  });

  it("reports a timeout in plain words", async function () {
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch({ eth_chainId: timeout }) });
    expect(result.problems[0]).to.match(/no response within 10 seconds/);
  });

  it("reports an HTTP error status", async function () {
    const result = await checkSepoliaRpc({
      url: URL_WITH_KEY,
      fetchImpl: fakeFetch({ eth_chainId: { httpStatus: 403, json: null } }),
    });
    expect(result.problems[0]).to.match(/HTTP 403/);
  });

  it("does not echo a provider JSON-RPC error message, only its code", async function () {
    const providerError = { eth_chainId: { json: { jsonrpc: "2.0", id: 1, error: { code: -32005, message: "rate limit for SECRETPATHVALUE123" } } } };
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(providerError) });
    expect(result.problems[0]).to.match(/code -32005/);
    expect(JSON.stringify(result)).to.not.include("SECRETPATHVALUE123");
  });

  it("rejects a non-JSON body", async function () {
    const brokenFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("bad json");
      },
    });
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: brokenFetch });
    expect(result.ok).to.equal(false);
    expect(result.problems[0]).to.match(/did not return JSON/);
  });

  it("rejects a result that is not a hex quantity", async function () {
    const answers = { ...healthy, eth_chainId: { json: { jsonrpc: "2.0", id: 1, result: "sepolia" } } };
    const result = await checkSepoliaRpc({ url: URL_WITH_KEY, fetchImpl: fakeFetch(answers) });
    expect(result.ok).to.equal(false);
    expect(result.problems[0]).to.match(/not a hex quantity/);
  });
});
