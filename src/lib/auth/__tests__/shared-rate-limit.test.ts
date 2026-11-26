import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("../db", () => ({ getPool: () => ({ query }) }));
import { consumeAuthLimit } from "../shared-rate-limit";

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

  it("fails closed when the database is unavailable", async () => {
    query.mockRejectedValueOnce(new Error("offline"));
    await expect(consumeAuthLimit(new Request("https://example.test"), "signup")).rejects.toThrow("offline");
  });
});
