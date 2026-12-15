import { describe, expect, it } from "vite-plus/test";
import { apiErrorResponse, jsonResponse } from "./api-response.ts";
import { privateConditionalRead, representationEtag } from "./conditional-response.ts";

const URL = "https://futrob.test/api/v1/players/me/statistics";

describe("privateConditionalRead (#407)", () => {
  it("lets the browser keep a statistics read it must revalidate, and answers 304 while unchanged", async () => {
    const first = await privateConditionalRead(new Request(URL), jsonResponse({ goals: 3 }));
    const etag = first.headers.get("etag");
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    expect(first.headers.get("vary")).toContain("Cookie");
    expect(etag).toBe(await representationEtag(JSON.stringify({ goals: 3 })));
    expect(await first.json()).toEqual({ goals: 3 });

    const again = await privateConditionalRead(
      new Request(URL, { headers: { "If-None-Match": etag ?? "" } }),
      jsonResponse({ goals: 3 }),
    );
    expect(again.status).toBe(304);
    expect(again.headers.get("etag")).toBe(etag);
    expect(await again.text()).toBe("");

    const changed = await privateConditionalRead(
      new Request(URL, { headers: { "If-None-Match": etag ?? "" } }),
      jsonResponse({ goals: 4 }),
    );
    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({ goals: 4 });
  });

  it("keeps a refusal as it is, even for a browser holding the old validator", async () => {
    const etag = await representationEtag(JSON.stringify({ goals: 3 }));
    const refused = await privateConditionalRead(
      new Request(URL, { headers: { "If-None-Match": etag } }),
      apiErrorResponse(401, { code: "api.unauthorized", messageKey: "errors.api.unauthorized" }),
    );
    expect(refused.status).toBe(401);
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(refused.headers.get("etag")).toBeNull();
  });
});
