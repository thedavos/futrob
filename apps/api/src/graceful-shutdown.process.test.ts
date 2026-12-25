import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

const appsDir = resolve(import.meta.dirname, "../..");

async function freePort(): Promise<string> {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const { port } = z.object({ port: z.number() }).parse(probe.address());
  probe.close();
  await once(probe, "close");
  return String(port);
}

// The host sends SIGTERM to npm, not to Node. npm forwards it to its shell, so the
// server only hears it when the `start` script replaces that shell with `exec`.
describe("npm run start on SIGTERM", () => {
  it.each([
    { app: "api", listening: "server.listening", stopping: "server.stopping" },
    { app: "auth", listening: "auth.server.listening", stopping: "auth.server.stopping" },
  ])("shuts $app down gracefully", async ({ app, listening, stopping }) => {
    // Own process group, so cleanup also reaches a server that npm left behind.
    const npm = spawn("npm", ["run", "start"], {
      cwd: resolve(appsDir, app),
      detached: true,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: "development",
        PORT: await freePort(),
        // Nothing listens here; auth needs a URL to boot and both connect lazily.
        DATABASE_URL: app === "auth" ? "postgres://nobody@127.0.0.1:1/none" : "",
        BETTER_AUTH_SECRET: "graceful-shutdown-test-secret-0123456789",
        APP_BASE_URL: "http://localhost:3000",
        BETTER_AUTH_TRUSTED_ORIGINS: "http://localhost:3000",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const exited = once(npm, "exit");
    const closed = once(npm, "close");
    const ready = new Promise<void>((done) => {
      const append = (chunk: Buffer) => {
        output += chunk.toString();
        if (output.includes(listening)) done();
      };
      npm.stdout.on("data", append);
      npm.stderr.on("data", append);
    });
    try {
      await Promise.race([
        ready,
        exited.then(() => {
          throw new Error(`${app} exited before listening: ${output}`);
        }),
      ]);
      npm.kill("SIGTERM");
      const [code] = await exited;
      expect(code, output).toBe(0);
      await closed;
      expect(output).toContain(stopping);
    } finally {
      try {
        process.kill(-npm.pid!, "SIGKILL");
      } catch {
        // The whole group already exited.
      }
    }
  });
});
