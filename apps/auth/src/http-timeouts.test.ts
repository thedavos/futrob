import { once } from "node:events";
import { serve } from "@hono/node-server";
import { describe, expect, it } from "vite-plus/test";
import { httpServerTimeouts } from "./http-timeouts.ts";

const DEFAULTS = { keepAliveTimeout: 65_000, headersTimeout: 66_000 };

describe("httpServerTimeouts", () => {
  it("outlives the proxy's idle connections by default", () => {
    expect(httpServerTimeouts({})).toEqual(DEFAULTS);
  });

  it("accepts custom values", () => {
    expect(
      httpServerTimeouts({ HTTP_KEEP_ALIVE_TIMEOUT_MS: "30000", HTTP_HEADERS_TIMEOUT_MS: "40000" }),
    ).toEqual({ keepAliveTimeout: 30_000, headersTimeout: 40_000 });
  });

  it.each(["", "abc", "0", "-1", "1.5", "Infinity", "300001"])(
    "keeps the defaults for the invalid value %j",
    (value) => {
      expect(
        httpServerTimeouts({ HTTP_KEEP_ALIVE_TIMEOUT_MS: value, HTTP_HEADERS_TIMEOUT_MS: value }),
      ).toEqual(DEFAULTS);
    },
  );

  it.each([
    ["90000", undefined, 91_000],
    ["90000", "90000", 91_000],
    ["90000", "90999", 91_000],
    ["90000", "120000", 120_000],
    ["299000", undefined, 300_000],
  ])("keeps headers above keep-alive %s with headers %s", (keepAlive, headers, expected) => {
    expect(
      httpServerTimeouts({
        HTTP_KEEP_ALIVE_TIMEOUT_MS: keepAlive,
        HTTP_HEADERS_TIMEOUT_MS: headers,
      }),
    ).toEqual({ keepAliveTimeout: Number(keepAlive), headersTimeout: expected });
  });

  it.each([{}, { HTTP_KEEP_ALIVE_TIMEOUT_MS: "299000" }])(
    "starts a Node server with the timeouts of %j",
    async (source) => {
      const serverOptions = httpServerTimeouts(source);
      const server = serve({ fetch: () => new Response("ok"), port: 0, serverOptions });
      await once(server, "listening");
      try {
        expect(server).toMatchObject(serverOptions);
      } finally {
        server.close();
        await once(server, "close");
      }
    },
  );
});
