import type {
  GetMyPlayerInsightsResponse,
  GetMyTeammateComparisonResponse,
} from "@futrob/api-contracts";

export type ReadyInsights = Extract<GetMyPlayerInsightsResponse, { status: "ready" }>;
export type ReadyTeammateComparison = Extract<GetMyTeammateComparisonResponse, { status: "ready" }>;
