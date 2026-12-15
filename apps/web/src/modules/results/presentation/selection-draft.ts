// Web and native share the same command lifecycle and versioned receipts.
export {
  REASON_MAX_LENGTH,
  beginAttempt,
  commandDraftReducer,
  currentProposalOf,
  currentSelectionCommand,
  emptyDraft,
  readVersionOf,
  type Attempt,
  type CommandDraft,
  type CommandEvent,
  type CommandOutcome,
  type Failure,
  type LifecycleEvent,
  type SelectionRead,
  type Submission,
} from "@futrob/sdk";
