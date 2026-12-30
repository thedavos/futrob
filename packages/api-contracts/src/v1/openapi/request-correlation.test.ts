import { describe, expect, it } from "vite-plus/test";
import { requestIdSchema } from "../request-correlation.ts";
import { futrobOpenApiV1 } from "./document.ts";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

describe("request correlation contract", () => {
  it("accepts only UUID request IDs", () => {
    expect(requestIdSchema.safeParse("2170e2f6-a47e-4338-83c3-27c054630800").success).toBe(true);
    expect(requestIdSchema.safeParse("not-a-request-id").success).toBe(false);
  });

  it("documents correlation for every operation and inline response", () => {
    let operationCount = 0;

    for (const pathItem of Object.values(futrobOpenApiV1.paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!HTTP_METHODS.has(method)) continue;
        operationCount += 1;

        expect(operation.parameters).toContainEqual({
          $ref: "#/components/parameters/RequestId",
        });

        const responses: Record<string, object> = operation.responses;
        for (const response of Object.values(responses)) {
          if ("$ref" in response) continue;
          expect(response).toMatchObject({
            headers: { "X-Request-ID": { $ref: "#/components/headers/RequestId" } },
          });
        }
      }
    }

    expect(operationCount).toBeGreaterThan(30);
  });
});
