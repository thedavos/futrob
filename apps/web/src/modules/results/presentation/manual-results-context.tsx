"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { ListManualCandidatesResponse, ManualCandidateDto } from "@futrob/api-contracts";
import { manualCandidateKey, type CaptureDraft } from "./manual-results-model.ts";
import type { ManualResultsState } from "./manual-results-queries.ts";

/** Who a draft belongs to: the Team the captain speaks for, or the organization. */
export type CaptureActor = { readonly teamId: string | null };

export type ManualResults = ManualResultsState & {
  /** Null until the first read lands, or when the reader may not see the results. */
  readonly data: ListManualCandidatesResponse | null;
  readonly candidateFor: (key: string) => ManualCandidateDto | null;
  readonly draftOf: (actor: CaptureActor) => CaptureDraft | null;
  readonly editDraft: (actor: CaptureActor, draft: CaptureDraft) => void;
};

const ManualResultsContext = createContext<ManualResults | null>(null);

const actorKey = ({ teamId }: CaptureActor) => teamId ?? "organization";

/**
 * Manual results for the Match Center, null while it runs on EA. Drafts live here, above the
 * tabs and the acting side, so changing either keeps what was typed.
 */
export function ManualResultsProvider({
  children,
  state,
}: {
  readonly children: ReactNode;
  readonly state: ManualResultsState | null;
}) {
  const [drafts, setDrafts] = useState<Readonly<Record<string, CaptureDraft>>>({});
  const data = state?.read.kind === "ready" ? state.read.data : null;
  const value: ManualResults | null = state && {
    ...state,
    data,
    candidateFor: (key) =>
      data?.candidates.find((candidate) => manualCandidateKey(candidate) === key) ?? null,
    draftOf: (actor) => drafts[actorKey(actor)] ?? null,
    editDraft: (actor, draft) => setDrafts((current) => ({ ...current, [actorKey(actor)]: draft })),
  };
  return <ManualResultsContext value={value}>{children}</ManualResultsContext>;
}

/** Null when the competition gets its results from EA. */
export function useManualResultsContext(): ManualResults | null {
  return useContext(ManualResultsContext);
}
