import { describe, expect, it } from "vitest";
import { issuerCountText } from "@/lib/issuer-admin";

const ONE = ["0xa13cdd24dde15865fa3306cd4af8aa2a826c5a77"];

describe("approved-issuers count text", () => {
  it("never shows zero before a successful read", () => {
    expect(issuerCountText({ status: "loading", loaded: false, list: [] })).toBe("Loading…");
    expect(issuerCountText({ status: "error", loaded: false, list: [] })).toBe("—");
  });

  it("shows the count after a successful read", () => {
    expect(issuerCountText({ status: "ready", loaded: true, list: ONE })).toBe("1");
    expect(issuerCountText({ status: "ready", loaded: true, list: [] })).toBe("0");
  });

  it("keeps the last successful count while refreshing or after a failed refresh", () => {
    expect(issuerCountText({ status: "loading", loaded: true, list: ONE })).toBe("1");
    expect(issuerCountText({ status: "error", loaded: true, list: ONE })).toBe("1");
  });

  it("does not turn a failed first read into zero", () => {
    expect(issuerCountText({ status: "error", loaded: false, list: [] })).not.toBe("0");
  });
});
