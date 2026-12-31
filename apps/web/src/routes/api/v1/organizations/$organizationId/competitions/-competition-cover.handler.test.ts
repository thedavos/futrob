import { asActorId } from "@futrob/shared-kernel";
import { expect, it } from "vite-plus/test";
import { createProductApiClient } from "@/context/product-api-client.ts";
import type { MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";
import { handleUploadCompetitionCover } from "./-competition-cover.handler.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

/** Uploads as an actor allowed to update only `managed`, or the whole organization with `null`. */
async function upload(input: {
  readonly managed: string | null;
  readonly creationKey: string;
  readonly competitionId?: string;
}) {
  const stored: string[] = [];
  const bucket: MediaBucket = {
    put: async (key) => {
      stored.push(key);
      return {};
    },
    get: async () => null,
  };
  const fetchImpl: typeof fetch = async (target) => {
    const url = new URL(target instanceof Request ? target.url : target);
    const competitionId = url.searchParams.get("competitionId");
    return Response.json({
      actorId: "actor-1",
      scope: { organizationId: "org-1", ...(competitionId ? { competitionId } : {}) },
      roles: [],
      permissions: [
        {
          permission: "competitions.update",
          allowed: input.managed === null || input.managed === competitionId,
          decidedAt: competitionId ? "competition" : "organization",
        },
      ],
    });
  };
  const query = input.competitionId ? `?competitionId=${input.competitionId}` : "";
  const response = await handleUploadCompetitionCover(
    new Request(`https://app.futrob.test/covers/${input.creationKey}${query}`, {
      method: "PUT",
      body: PNG,
    }),
    { organizationId: "org-1", creationKey: input.creationKey },
    {
      createClient: async () => ({
        client: createProductApiClient({
          actorId: asActorId("actor-1"),
          internalJobSecret: "test-bff-secret",
          baseUrl: "https://api.futrob.test/v1",
          requestId: "22222222-2222-4222-8222-222222222299",
          fetchImpl,
        }),
      }),
      getBindings: async () => ({ MEDIA_BUCKET: bucket }),
    },
  );
  return { status: response.status, stored };
}

it("lets the staff of one competition upload its cover", async () => {
  const cover = await upload({
    managed: "cup",
    competitionId: "cup",
    creationKey: "cup-1798675200000",
  });
  expect(cover.status).toBe(201);
  // Never under the key it names: that file may be the published cover of an archived season.
  expect(cover.stored).toEqual([
    expect.stringMatching(/^competition-covers\/org-1\/cup-[0-9a-f-]{36}\.png$/),
  ]);
});

it.each([
  ["another competition", { competitionId: "league", creationKey: "league-1" }],
  ["a competition being created", { creationKey: "new-competition" }],
])("keeps that staff from uploading to %s", async (_name, target) => {
  expect(await upload({ managed: "cup", ...target })).toEqual({ status: 403, stored: [] });
});

it("still uploads a cover while an organizer creates the competition", async () => {
  expect(await upload({ managed: null, creationKey: "new-competition" })).toEqual({
    status: 201,
    stored: ["competition-covers/org-1/new-competition.png"],
  });
});
