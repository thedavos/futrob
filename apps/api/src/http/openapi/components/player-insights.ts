import {
  getMyPlayerCardResponseSchema,
  getMyPlayerInsightsResponseSchema,
  getMyTeammateComparisonResponseSchema,
} from "@futrob/api-contracts";
import { namedSchema } from "@/http/openapi/named-schema.ts";

export const GetMyPlayerInsightsResponse = namedSchema(
  "GetMyPlayerInsightsResponse",
  getMyPlayerInsightsResponseSchema,
);
export const GetMyTeammateComparisonResponse = namedSchema(
  "GetMyTeammateComparisonResponse",
  getMyTeammateComparisonResponseSchema,
);
export const GetMyPlayerCardResponse = namedSchema(
  "GetMyPlayerCardResponse",
  getMyPlayerCardResponseSchema,
);
