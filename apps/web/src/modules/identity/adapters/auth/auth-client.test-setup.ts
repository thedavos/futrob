import { afterAll } from "vite-plus/test";

// A Better Auth session store removes its window listeners 1 s after the last unmount. By then
// jsdom may be gone, and the timer fails the whole run with an uncaught exception.
afterAll(async () => {
  if (!(Symbol.for("better-auth:broadcast-channel") in globalThis)) return;
  const [{ cleanStores }, { authClient }] = await Promise.all([
    import("nanostores"),
    import("./auth-client.ts"),
  ]);
  cleanStores(authClient.$store?.atoms.session);
});
