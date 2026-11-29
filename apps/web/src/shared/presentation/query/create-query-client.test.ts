import { describe, expect, it } from "vite-plus/test";
import { shouldRetryQuery } from "./create-query-client.ts";

class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

describe("shouldRetryQuery", () => {
  it.each([400, 401, 403, 404, 409, 422, 429])("does not retry client HTTP %i errors", (status) => {
    expect(shouldRetryQuery(0, new HttpStatusError(status))).toBe(false);
  });

  it("retries server and network errors up to twice", () => {
    expect(shouldRetryQuery(0, new HttpStatusError(500))).toBe(true);
    expect(shouldRetryQuery(1, new HttpStatusError(503))).toBe(true);
    expect(shouldRetryQuery(2, new HttpStatusError(503))).toBe(false);
    expect(shouldRetryQuery(0, new Error("network down"))).toBe(true);
    expect(shouldRetryQuery(2, new Error("network down"))).toBe(false);
  });

  it("retries errors with non-integer HTTP statuses", () => {
    expect(shouldRetryQuery(0, new HttpStatusError(404.5))).toBe(true);
  });
});
