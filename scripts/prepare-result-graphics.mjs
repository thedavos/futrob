import { copyFileSync, mkdirSync } from "node:fs";
import { basename } from "node:path";

// Reuse the verified font and the original branded artwork without coupling
// the deployed API to other clients' source directories.
const dest = new URL("../apps/api/assets/result-graphics/", import.meta.url);
mkdirSync(dest, { recursive: true });
for (const source of [
  "mobile/assets/fonts/Satoshi-Bold.ttf",
  "mobile/assets/fonts/FFL.txt",
  "web/public/logo.svg",
  "web/src/assets/background-match.webp",
  "web/src/assets/trophy-cup.webp",
]) {
  copyFileSync(new URL("../apps/" + source, import.meta.url), new URL(basename(source), dest));
}
