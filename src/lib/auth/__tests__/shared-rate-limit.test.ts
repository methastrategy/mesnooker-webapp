import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("../db", () => ({ getPool: () => ({ query }) }));
import { consumeAuthLimit, extractClientIp, resetAuthLimit } from "../shared-rate-limit";

describe("shared authentication rate limit", () => {
  beforeEach(() => {
    query.mockReset();
    vi.stubEnv("VERCEL", "1");
  });

  it("uses the Vercel client address and an atomic increment", async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ hits: 5 }] });
    const request = new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "192.0.2.10", "x-forwarded-for": "198.51.100.20" },
    });
    expect(await consumeAuthLimit(request, "signin")).toBe(true);
    expect(query.mock.calls[1][0]).toContain("ON CONFLICT");
    expect(query.mock.calls[1][1][0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("extracts the first valid IP from multi-hop Vercel forwarded headers", () => {
    const request = new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "192.0.2.10, 10.0.0.1" },
    });
    expect(extractClientIp(request)).toBe("192.0.2.10");
  });

  it("extracts client IP from standard proxy headers when not on Vercel", () => {
    vi.stubEnv("VERCEL", "");
    const cfReq = new Request("https://example.test", {
      headers: { "cf-connecting-ip": "198.51.100.7" },
    });
    expect(extractClientIp(cfReq)).toBe("198.51.100.7");

    const xffReq = new Request("https://example.test", {
      headers: { "x-forwarded-for": "203.0.113.42, 10.0.0.5" },
    });
    expect(extractClientIp(xffReq)).toBe("203.0.113.42");

    const invalidReq = new Request("https://example.test", {
      headers: { "x-forwarded-for": "not-an-ip" },
    });
    expect(extractClientIp(invalidReq)).toBe("unknown");
  });

  it("resets the bucket after a successful authentication", async () => {
    query.mockResolvedValue({ rows: [] });
    const request = new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "192.0.2.10" },
    });
    await resetAuthLimit(request, "signin");
    const deleteCall = query.mock.calls.find(([sql]) => String(sql).includes("DELETE FROM auth_rate_limits"));
    expect(deleteCall).toBeDefined();
    expect(deleteCall?.[1][0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("fails closed when the database is unavailable", async () => {
    query.mockRejectedValueOnce(new Error("offline"));
    await expect(consumeAuthLimit(new Request("https://example.test"), "signup")).rejects.toThrow("offline");
  });
});
