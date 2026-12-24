import { once } from "node:events";
import { createServer } from "node:http";
import { serve } from "@hono/node-server";
import { describe, expect, it } from "vite-plus/test";
import { httpServerTimeouts } from "./http-timeouts.ts";

describe("httpServerTimeouts", () => {
  it("leaves Node's timeouts alone unless configured", () => {
    expect(httpServerTimeouts({})).toEqual({});
  });

  it("raises a lone headers timeout above Node's own keep-alive", () => {
    expect(httpServerTimeouts({ HTTP_HEADERS_TIMEOUT_MS: "90000" })).toEqual({
      headersTimeout: 90_000,
    });
    expect(httpServerTimeouts({ HTTP_HEADERS_TIMEOUT_MS: "1000" })).toEqual({
      headersTimeout: 6_000,
    });
  });

  it("accepts custom values", () => {
    expect(
      httpServerTimeouts({ HTTP_KEEP_ALIVE_TIMEOUT_MS: "30000", HTTP_HEADERS_TIMEOUT_MS: "40000" }),
    ).toEqual({ keepAliveTimeout: 30_000, headersTimeout: 40_000 });
  });

  it.each(["", "abc", "0", "-1", "1.5", "Infinity", "300001"])(
    "ignores the invalid value %j",
    (value) => {
      expect(
        httpServerTimeouts({ HTTP_KEEP_ALIVE_TIMEOUT_MS: value, HTTP_HEADERS_TIMEOUT_MS: value }),
      ).toEqual({});
    },
  );

  it.each([
    ["65000", undefined, 66_000],
    ["65000", "nonsense", 66_000],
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

  it("starts a Node server with Node's own timeouts when unset", async () => {
    const untouched = createServer();
    const server = serve({
      fetch: () => new Response("ok"),
      port: 0,
      serverOptions: httpServerTimeouts({}),
    });
    await once(server, "listening");
    try {
      expect(server).toMatchObject({
        keepAliveTimeout: untouched.keepAliveTimeout,
        headersTimeout: untouched.headersTimeout,
      });
    } finally {
      server.close();
      await once(server, "close");
    }
  });

  it.each([{ HTTP_KEEP_ALIVE_TIMEOUT_MS: "65000" }, { HTTP_KEEP_ALIVE_TIMEOUT_MS: "299000" }])(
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
