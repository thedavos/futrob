import { Validator } from "@seriousme/openapi-schema-validator";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { futrobOpenApiV1 } from "./document.ts";

const jsonRecordSchema = z.record(z.string(), z.json());

type JsonValue = z.infer<ReturnType<typeof z.json>>;

/** Plain lookups: parsing the whole document again per segment took over a minute in CI. */
function resolvePointer(root: JsonValue, pointer: string): JsonValue {
  if (!pointer.startsWith("#/")) {
    throw new Error(`External $ref is not supported: ${pointer}`);
  }
  let current = root;
  for (const raw of pointer.slice(2).split("/")) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (current === null || typeof current !== "object" || Array.isArray(current)) {
      throw new Error(`Unresolvable $ref ${pointer}`);
    }
    if (!Object.hasOwn(current, key)) throw new Error(`Unresolvable $ref ${pointer}`);
    current = current[key]!;
  }
  return current;
}

function collectRefs(document: JsonValue): string[] {
  const refs: string[] = [];
  JSON.stringify(document, (key, nested) => {
    if (key === "$ref") refs.push(z.string().parse(nested));
    return nested;
  });
  return refs;
}

describe("OpenAPI document validity", () => {
  it("is a valid OAS 3.1 specification whose $refs resolve", async () => {
    const document = jsonRecordSchema.parse(JSON.parse(JSON.stringify(futrobOpenApiV1)));
    const validator = new Validator();
    const result = await validator.validate(document);
    expect(result.valid, JSON.stringify(result.errors)).toBe(true);
    expect(validator.version).toBe("3.1");

    for (const ref of collectRefs(document)) {
      expect(resolvePointer(document, ref), ref).toBeDefined();
    }
  });
});
