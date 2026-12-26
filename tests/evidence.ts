import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Screen } from "@e2e-dev/core";
import type { WebApp } from "@e2e-dev/web";

// Only call on screens without credentials, verification links or personal details.
export async function capture(app: WebApp, screen: Screen, name: string) {
  const directory = process.env.FUTROB_E2E_EVIDENCE;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  // A pending verification banner may show the synthetic address after signup.
  const tree = await screen.tree();
  const sanitized = tree.replace(/e2e-[a-f0-9-]+@futrob\.test/gi, "[correo de prueba]");
  await writeFile(join(directory, name + ".txt"), sanitized);
  if (sanitized !== tree) return;
  await copyFile(await app.screenshot(name), join(directory, name + ".png"));
}
