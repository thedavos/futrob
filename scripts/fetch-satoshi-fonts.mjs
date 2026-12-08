import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const FONTSHARE_SATOSHI_URL = "https://api.fontshare.com/v2/fonts/download/satoshi";
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 3;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Unmodified official Satoshi files distributed by Indian Type Foundry via Fontshare.
 * ITF Free Font License v2.0 permits self-hosting and app embedding, while prohibiting
 * redistribution in public repositories; these files are gitignored and fetched on demand
 * by web, Storybook, and mobile scripts (`npm run fetch:fonts`) with SHA-256 verification.
 */
const FONT_TARGETS = [
  {
    archiveSuffix: "Fonts/WEB/fonts/Satoshi-Variable.woff2",
    dest: "packages/ui/src/fonts/satoshi/Satoshi-Variable.woff2",
    sha256: "e739aff9b4d02c264341d6d4872edcda28e79373aeda936f659566a1cd3eb47f",
  },
  {
    archiveSuffix: "Fonts/WEB/fonts/Satoshi-Regular.ttf",
    dest: "apps/mobile/assets/fonts/Satoshi-Regular.ttf",
    sha256: "b94308c3dc042ffbca813300ce851412100b6526ee03594c3137a9bbfab60952",
  },
  {
    archiveSuffix: "Fonts/WEB/fonts/Satoshi-Medium.ttf",
    dest: "apps/mobile/assets/fonts/Satoshi-Medium.ttf",
    sha256: "1b8add8dd01432467171646ee43f56ef035190f6f5002f80bc1766f03aa0f024",
  },
  {
    archiveSuffix: "Fonts/WEB/fonts/Satoshi-Bold.ttf",
    dest: "apps/mobile/assets/fonts/Satoshi-Bold.ttf",
    sha256: "4b7a5e6f7673cf13e96ec2b8dd20897a6a1ac2e548f1bb78b475ebc4c787deaa",
  },
];

const LICENSE_ARCHIVE_SUFFIX = "License/FFL.txt";
const LICENSE_DESTS = ["packages/ui/src/fonts/satoshi/FFL.txt", "apps/mobile/assets/fonts/FFL.txt"];

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function hasValidLocalFonts() {
  return FONT_TARGETS.every(({ dest, sha256 }) => {
    const absPath = path.join(repoRoot, dest);
    if (!existsSync(absPath)) {
      return false;
    }
    return sha256Hex(readFileSync(absPath)) === sha256;
  });
}

function writeAtomic(absPath, content) {
  mkdirSync(path.dirname(absPath), { recursive: true });
  const tmpPath = `${absPath}.tmp.${process.pid}`;
  writeFileSync(tmpPath, content);
  try {
    renameSync(tmpPath, absPath);
  } catch (error) {
    rmSync(tmpPath, { force: true });
    throw error;
  }
}

/**
 * Minimal ZIP reader using the Central Directory (supports store method 0 and deflate method 8).
 * Returns a Map<entryPath, Buffer>.
 */
function extractZipEntries(zipBuffer) {
  const EOCD_SIGNATURE = 0x06054b50;
  const CD_SIGNATURE = 0x02014b50;
  const LFH_SIGNATURE = 0x04034b50;

  const minEocdOffset = Math.max(0, zipBuffer.length - 65_557);
  let eocdOffset = -1;
  for (let offset = zipBuffer.length - 22; offset >= minEocdOffset; offset -= 1) {
    if (zipBuffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid Satoshi archive: ZIP End of Central Directory not found.");
  }

  const entryCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let cursor = centralDirOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== CD_SIGNATURE) {
      throw new Error("Invalid Satoshi archive: corrupt Central Directory entry.");
    }
    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const nameLength = zipBuffer.readUInt16LE(cursor + 28);
    const extraLength = zipBuffer.readUInt16LE(cursor + 30);
    const commentLength = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    const name = zipBuffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    cursor += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) {
      continue;
    }

    if (zipBuffer.readUInt32LE(localHeaderOffset) !== LFH_SIGNATURE) {
      throw new Error(`Invalid Satoshi archive: corrupt local header for ${name}.`);
    }
    const localNameLength = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const rawSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      entries.set(name, Buffer.from(rawSlice));
    } else if (compressionMethod === 8) {
      entries.set(name, inflateRawSync(rawSlice));
    }
  }

  return entries;
}

function findEntryBySuffix(entries, suffix) {
  for (const [entryName, data] of entries) {
    if (entryName === suffix || entryName.endsWith(`/${suffix}`)) {
      return data;
    }
  }
  return null;
}

async function downloadArchive(url) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 750));
      }
    }
  }
  throw new Error(
    `Failed to download Satoshi from ${url} after ${MAX_ATTEMPTS} attempts: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }. For offline builds, set SATOSHI_ARCHIVE_PATH to a local Fontshare Satoshi ZIP.`,
  );
}

async function main() {
  if (hasValidLocalFonts()) {
    return;
  }

  const localArchivePath = process.env.SATOSHI_ARCHIVE_PATH;
  const zipBuffer = localArchivePath
    ? readFileSync(localArchivePath)
    : await downloadArchive(FONTSHARE_SATOSHI_URL);

  const entries = extractZipEntries(zipBuffer);

  for (const { archiveSuffix, dest, sha256 } of FONT_TARGETS) {
    const fileData = findEntryBySuffix(entries, archiveSuffix);
    if (!fileData) {
      throw new Error(`Missing expected font entry "${archiveSuffix}" in Satoshi archive.`);
    }
    const actualHash = sha256Hex(fileData);
    if (actualHash !== sha256) {
      throw new Error(
        `SHA-256 mismatch for "${archiveSuffix}": expected ${sha256}, got ${actualHash}.`,
      );
    }
    writeAtomic(path.join(repoRoot, dest), fileData);
  }

  const licenseData = findEntryBySuffix(entries, LICENSE_ARCHIVE_SUFFIX);
  if (licenseData) {
    for (const dest of LICENSE_DESTS) {
      writeAtomic(path.join(repoRoot, dest), licenseData);
    }
  }

  process.stdout.write("fetched verified Satoshi font assets\n");
}

await main();
