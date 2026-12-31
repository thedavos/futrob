import { afterEach, expect, it, vi } from "vite-plus/test";
import { storeCompetitionCover } from "@/shared/infrastructure/media/media-storage.ts";
import { uploadCompetitionCover } from "./competitions-browser-client.ts";

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = Array.from("RIFF\0\0\0\0WEBP", (char) => char.charCodeAt(0));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("overwrites the same cover on a retry even if the browser can no longer decode it", async () => {
  const bitmap = { width: 4000, height: 3000, close: () => undefined };
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn<() => Promise<typeof bitmap>>().mockResolvedValueOnce(bitmap).mockRejectedValue("decode"),
  );
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage: () => undefined }),
      toBlob: (done: (blob: Blob) => void, type: string) =>
        done(new Blob([new Uint8Array(WEBP)], { type })),
    }),
  });
  const objects = new Map<string, ArrayBuffer>();
  const bucket = {
    put: async (key: string, bytes: ArrayBuffer) => objects.set(key, bytes),
    get: async () => null,
  };
  vi.stubGlobal("fetch", async (_url: string, init: { readonly body: Blob }) =>
    Response.json(
      await storeCompetitionCover({
        bucket,
        organizationId: "org-1",
        creationKey: "ck-1",
        bytes: await init.body.arrayBuffer(),
      }),
    ),
  );
  const bytes = new Uint8Array(500_000);
  bytes.set(JPEG);
  const file = new File([bytes], "cover.jpg", { type: "image/jpeg" });

  const first = await uploadCompetitionCover("org-1", "ck-1", file);
  // The draft request failed here, so the form submits the same file and key again.
  const retry = await uploadCompetitionCover("org-1", "ck-1", file);

  expect(first.key).toBe("competition-covers/org-1/ck-1.webp");
  expect(retry).toEqual(first);
  expect([...objects.keys()]).toEqual([first.key]);
});

it("asks for the permission on the competition whose cover changes", async () => {
  const requested: string[] = [];
  vi.stubGlobal("createImageBitmap", undefined);
  vi.stubGlobal("fetch", async (url: string) => {
    requested.push(url);
    return Response.json({ key: "competition-covers/org-1/cup-1.png" }, { status: 201 });
  });
  const file = new File([new Uint8Array(12)], "cover.png", { type: "image/png" });
  await uploadCompetitionCover("org-1", "cup-1", file, "cup");
  await uploadCompetitionCover("org-1", "new-key", file);
  expect(requested).toEqual([
    "/api/v1/organizations/org-1/competitions/covers/cup-1?competitionId=cup",
    "/api/v1/organizations/org-1/competitions/covers/new-key",
  ]);
});
