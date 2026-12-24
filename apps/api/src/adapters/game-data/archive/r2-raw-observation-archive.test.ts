import { createHash } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import { InMemoryRawObservationArchive } from "./in-memory-raw-observation-archive.ts";
import { R2RawObservationArchive } from "./r2-raw-observation-archive.ts";
import { rawObservation } from "./raw-observation-archive.fixtures.ts";

const settings = {
  endpoint: "https://account.r2.example.test",
  bucket: "futrob-raw",
  accessKeyId: "access-id",
  secretAccessKey: "very-secret",
};
const BATCH = [
  rawObservation("a"),
  rawObservation("b", { payload: "text", httpStatus: null, ingestionContext: null }),
];

/** Private bucket behind the S3 API: refuses unsigned requests and altered bodies. */
function fakeBucket() {
  const objects = new Map<string, string>();
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push(request.clone());
    if (!request.headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256 Credential=access-id/"))
      return new Response("unsigned", { status: 403 });
    if (request.method === "PUT") {
      const body = await request.text();
      const digest = createHash("sha256").update(body).digest("hex");
      if (request.headers.get("x-amz-content-sha256") !== digest)
        return new Response("digest", { status: 400 });
      objects.set(request.url, body);
      return new Response(null, { status: 200 });
    }
    const body = objects.get(request.url);
    return body === undefined ? new Response("missing", { status: 404 }) : new Response(body);
  };
  return { objects, requests, fetcher };
}

describe("R2RawObservationArchive", () => {
  it("stores a signed, content-addressed artifact and reads the same observations back", async () => {
    const { objects, requests, fetcher } = fakeBucket();
    const archive = new R2RawObservationArchive({ settings, fetcher });

    const written = await archive.write(BATCH);
    if (!written.isOk()) throw written.error;
    const { storageRef, sha256, recordCount } = written.value;

    expect(storageRef).toBe(`raw-provider-observations/v1/${sha256}.jsonl`);
    expect(recordCount).toBe(2);
    expect([...objects.keys()]).toEqual([`${settings.endpoint}/futrob-raw/${storageRef}`]);
    expect([...objects.values()][0]?.split("\n")).toHaveLength(3);
    expect(requests[0]?.url).not.toContain("very-secret");

    const stored = await archive.read(storageRef);
    expect(stored.isOk() && stored.value).toEqual({
      ...written.value,
      observations: BATCH.map((observation) => ({ ...observation, storageRef })),
    });
  });

  it("overwrites the same artifact when a batch is repeated", async () => {
    const { objects, fetcher } = fakeBucket();
    const archive = new R2RawObservationArchive({ settings, fetcher });

    const first = await archive.write(BATCH);
    const second = await archive.write(BATCH);

    expect(second.isOk() && second.value).toEqual(first.isOk() && first.value);
    expect(objects.size).toBe(1);
  });

  it("reports a missing object, a refused request and a network failure as unavailable", async () => {
    const { fetcher } = fakeBucket();
    const code = "game_data.raw_archive_unavailable";

    const missing = await new R2RawObservationArchive({ settings, fetcher }).read("nothing.jsonl");
    const refused = await new R2RawObservationArchive({
      settings,
      fetcher: async () => new Response("<Error/>", { status: 503 }),
    }).write(BATCH);
    const offline = await new R2RawObservationArchive({
      settings,
      fetcher: () => Promise.reject(new TypeError("fetch failed")),
    }).write(BATCH);

    expect(missing.isErr() && missing.error).toMatchObject({
      code,
      message: "The archive answered 404 to GET",
    });
    expect(refused.isErr() && refused.error).toMatchObject({
      code,
      message: "The archive answered 503 to PUT",
    });
    expect(offline.isErr() && offline.error).toMatchObject({
      code,
      message: "The archive did not complete PUT",
    });
  });

  it("aborts a request that outlives its timeout", async () => {
    const archive = new R2RawObservationArchive({
      settings,
      timeoutMs: 1,
      fetcher: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    });

    const result = await archive.write(BATCH);

    expect(result.isErr() && result.error).toMatchObject({
      code: "game_data.raw_archive_unavailable",
      cause: { name: "TimeoutError" },
    });
  });
});

describe("artifact verification", () => {
  it.each([
    ["truncated", (body: string) => body.slice(0, body.indexOf("\n") + 1)],
    ["altered", (body: string) => body.replace("hash-a", "hash-z")],
    ["empty", () => ""],
  ])("rejects an artifact that comes back %s", async (_case, damage) => {
    const archive = new InMemoryRawObservationArchive();
    const written = await archive.write(BATCH);
    if (!written.isOk()) throw written.error;
    const { storageRef } = written.value;
    archive.artifacts.set(storageRef, damage(archive.artifacts.get(storageRef) ?? ""));

    const result = await archive.read(storageRef);

    expect(result.isErr() && result.error).toMatchObject({
      code: "game_data.raw_archive_corrupted",
      storageRef,
    });
  });

  it("rejects an artifact whose records are not observations, even with a valid digest", async () => {
    const archive = new InMemoryRawObservationArchive();
    const body = '{"id":"a"}\n';
    const digest = createHash("sha256").update(body).digest("hex");
    const storageRef = `raw-provider-observations/v1/${digest}.jsonl`;
    archive.artifacts.set(storageRef, body);

    const result = await archive.read(storageRef);

    expect(result.isErr() && result.error.message).toBe("An archived record could not be parsed");
  });
});
