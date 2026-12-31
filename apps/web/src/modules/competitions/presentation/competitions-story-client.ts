import type {
  CreateCompetitionDraftRequest,
  UpdateCompetitionDraftRequest,
  CreateCompetitionDraftResponse,
  ApplyToCompetitionRequest,
  ApplyToCompetitionResponse,
  CompetitionDraftDto,
  GetMyCompetitionApplicationResponse,
  ExploreCompetitionsQueryInput,
  ExploreCompetitionsResponse,
  GetExploreCompetitionResponse,
  ListAccessibleCompetitionsResponse,
  ListCompetitionParticipantsResponse,
  ListOrganizationCompetitionsResponse,
  ListOrganizationTeamsResponse,
} from "@futrob/api-contracts";

/** Storybook-only client. Production code keeps `competitions-browser-client.ts`. */
export class CompetitionsClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = "CompetitionsClientError";
  }
}

export type CompetitionsStoryQueryState<T> = "pending" | "error" | T;

const hang = <T>(): Promise<T> => new Promise(() => undefined);

let competitions: CompetitionsStoryQueryState<ListAccessibleCompetitionsResponse> = {
  competitions: [],
};

let explore: CompetitionsStoryQueryState<ExploreCompetitionsResponse> = {
  items: [],
  total: 0,
  nextCursor: null,
};

let exploreNext: ExploreCompetitionsResponse | null = null;

let exploreDetail:
  | CompetitionsStoryQueryState<GetExploreCompetitionResponse>
  | "not-found"
  | "denied" = {
  competition: {
    id: "competition-story",
    organizationId: "org-story",
    name: "Liga Story",
    status: "published",
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "FC 26",
    platform: "playstation",
    region: "america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: null },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "cup" },
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-02T00:00:00.000Z",
  },
  organization: { id: "org-story", name: "Liga Story" },
  approvedTeamCount: 2,
};

let application: CompetitionsStoryQueryState<GetMyCompetitionApplicationResponse> = {
  application: null,
};

let organizationCompetitions:
  | CompetitionsStoryQueryState<ListOrganizationCompetitionsResponse>
  | "forbidden" = {
  competitions: [],
};

let organizationTeams: CompetitionsStoryQueryState<ListOrganizationTeamsResponse> = { teams: [] };

let organizationParticipants: Record<
  string,
  CompetitionsStoryQueryState<ListCompetitionParticipantsResponse>
> = {};

let competitionDraft: CompetitionsStoryQueryState<CompetitionDraftDto> | "not-found" = "not-found";

// Only interactive journeys opt in to persisting writes. Product stories keep their failure scenarios.
let saveDraft: ((draft: CompetitionDraftDto) => void) | null = null;
export function configureCompetitionsStory(next: {
  readonly saveDraft?: typeof saveDraft;
  readonly application?: CompetitionsStoryQueryState<GetMyCompetitionApplicationResponse>;
  readonly competitions?: CompetitionsStoryQueryState<ListAccessibleCompetitionsResponse>;
  readonly explore?: CompetitionsStoryQueryState<ExploreCompetitionsResponse>;
  readonly exploreNext?: ExploreCompetitionsResponse | null;
  readonly exploreDetail?:
    | CompetitionsStoryQueryState<GetExploreCompetitionResponse>
    | "not-found"
    | "denied";
  readonly organizationCompetitions?:
    | CompetitionsStoryQueryState<ListOrganizationCompetitionsResponse>
    | "forbidden";
  readonly organizationTeams?: CompetitionsStoryQueryState<ListOrganizationTeamsResponse>;
  readonly organizationParticipants?: Record<
    string,
    CompetitionsStoryQueryState<ListCompetitionParticipantsResponse>
  >;
  readonly competitionDraft?: CompetitionsStoryQueryState<CompetitionDraftDto> | "not-found";
}): void {
  if (next.saveDraft !== undefined) saveDraft = next.saveDraft;
  if (next.competitions !== undefined) competitions = next.competitions;
  if (next.explore !== undefined) {
    explore = next.explore;
    if (next.exploreNext === undefined) exploreNext = null;
  }
  if (next.exploreNext !== undefined) exploreNext = next.exploreNext;
  if (next.exploreDetail !== undefined) exploreDetail = next.exploreDetail;
  if (next.application !== undefined) application = next.application;
  if (next.organizationCompetitions !== undefined) {
    organizationCompetitions = next.organizationCompetitions;
  }
  if (next.organizationTeams !== undefined) organizationTeams = next.organizationTeams;
  if (next.organizationParticipants !== undefined) {
    organizationParticipants = next.organizationParticipants;
  }
  if (next.competitionDraft !== undefined) competitionDraft = next.competitionDraft;
}

export function getMyCompetitionApplication(): Promise<GetMyCompetitionApplicationResponse> {
  return resolveQuery(application);
}

export async function applyToCompetition(
  _competitionId: string,
  input: ApplyToCompetitionRequest,
): Promise<ApplyToCompetitionResponse> {
  const created: ApplyToCompetitionResponse = {
    entryId: "entry-story",
    status: "pending",
    teamId: "team-story",
    teamName: input.teamName,
    createdAt: "2026-09-27T12:00:00.000Z",
  };
  application = { application: created };
  return created;
}

function resolveQuery<T>(value: CompetitionsStoryQueryState<T>): Promise<T> {
  if (value === "pending") return hang();
  if (value === "error") {
    return Promise.reject(new CompetitionsClientError(503, "competitions.unavailable"));
  }
  return Promise.resolve(value);
}

export function listMyAccessibleCompetitions(): Promise<ListAccessibleCompetitionsResponse> {
  return resolveQuery(competitions);
}

export function exploreCompetitions(
  query: ExploreCompetitionsQueryInput = {},
): Promise<ExploreCompetitionsResponse> {
  if (query.cursor && exploreNext) return Promise.resolve(exploreNext);
  return resolveQuery(explore);
}

export async function getExploreCompetition(
  competitionId?: string,
): Promise<GetExploreCompetitionResponse> {
  if (exploreDetail === "denied") throw new CompetitionsClientError(403, "competitions.denied");
  if (exploreDetail === "not-found") {
    return Promise.reject(new CompetitionsClientError(404, "competitions.not_discoverable"));
  }
  if (exploreDetail !== "pending" && exploreDetail !== "error" && competitionId) {
    if (exploreDetail.competition.id === competitionId) return exploreDetail;
    if (explore !== "pending" && explore !== "error") {
      const found = explore.items.find((item) => item.competition.id === competitionId);
      if (found) return found;
    }
  }
  return resolveQuery(exploreDetail);
}

export function listOrganizationCompetitions(): Promise<ListOrganizationCompetitionsResponse> {
  if (organizationCompetitions === "forbidden") {
    return Promise.reject(new CompetitionsClientError(403, "authorization.forbidden"));
  }
  return resolveQuery(organizationCompetitions);
}

export async function getCompetitionDraft(): Promise<CompetitionDraftDto> {
  if (competitionDraft === "not-found") {
    throw new CompetitionsClientError(404, "competitions.not_found");
  }
  return resolveQuery(competitionDraft);
}

let lastCreateInput: CreateCompetitionDraftRequest | null = null;
let uploadedCovers: string[] = [];

/** Storybook assertions read what the form actually sent. */
export function competitionsStoryRequests() {
  return { lastCreateInput, uploadedCovers };
}

export function resetCompetitionsStoryRequests(): void {
  lastCreateInput = null;
  uploadedCovers = [];
}

export async function uploadCompetitionCover(
  organizationId: string,
  creationKey: string,
  file: File,
): Promise<{ readonly key: string }> {
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const key = `competition-covers/${organizationId}/${creationKey}.${ext}`;
  uploadedCovers = [...uploadedCovers, key];
  return { key };
}

export async function updateCompetitionCover() {
  throw new CompetitionsClientError(503, "competitions.unavailable");
}

export async function listOpenCompetitions() {
  return { items: [] };
}

export async function updateCompetitionExploreListing() {
  throw new CompetitionsClientError(503, "competitions.unavailable");
}

export async function createCompetitionDraft(
  organizationId: string,
  input: CreateCompetitionDraftRequest,
): Promise<CreateCompetitionDraftResponse> {
  lastCreateInput = input;
  const draft: CompetitionDraftDto = {
    competition: {
      id: "competition-created",
      organizationId,
      name: input.name,
      status: "draft",
      modality: "fc-clubs",
      exploreListing: "listed",
      resultSource: input.resultSource ?? "ea-clubs",
      manualPlayerStatsEnabled: input.manualPlayerStatsEnabled ?? false,
      gameEdition: input.gameEdition,
      platform: input.platform,
      region: input.region,
      timeZone: input.timeZone,
      format: input.format,
      teams: input.teams ?? { min: 2, max: null },
      schedule: input.schedule ?? { startsOn: null, endsOn: null },
      cover: input.cover ?? { kind: "preset", preset: "cup" },
      createdAt: "2026-09-28T12:00:00.000Z",
      updatedAt: "2026-09-28T12:00:00.000Z",
    },
    rules: {
      version: 1,
      regularStage: null,
      knockoutStage: null,
      awayGoalsEnabled: false,
      maxRosterSize: null,
      rankingEligibility: null,
      createdAt: "2026-09-28T12:00:00.000Z",
    },
  };
  return saveDraft ? storeDraft(draft) : draft;
}

function storeDraft(draft: CompetitionDraftDto) {
  if (!saveDraft) throw new CompetitionsClientError(503, "competitions.unavailable");
  competitionDraft = draft;
  organizationCompetitions = { competitions: [draft.competition] };
  saveDraft(draft);
  return draft;
}

export async function updateCompetitionDraft(
  _org: string,
  _id: string,
  { rules, ...input }: UpdateCompetitionDraftRequest,
) {
  const draft = await getCompetitionDraft();
  return storeDraft({
    competition: { ...draft.competition, ...input },
    rules: { ...draft.rules, ...rules },
  });
}

export function listCompetitionParticipants(
  _organizationId: string,
  competitionId: string,
): Promise<ListCompetitionParticipantsResponse> {
  return resolveQuery(organizationParticipants[competitionId] ?? { participants: [] });
}

export function listOrganizationTeams(): Promise<ListOrganizationTeamsResponse> {
  return resolveQuery(organizationTeams);
}

export async function removeCompetitionParticipant(): Promise<void> {
  return undefined;
}

export async function publishCompetition() {
  const draft = await getCompetitionDraft();
  return storeDraft({ ...draft, competition: { ...draft.competition, status: "published" } });
}

export async function setCompetitionRegistration(
  _org: string,
  _id: string,
  action: "open" | "close",
) {
  const draft = await getCompetitionDraft();
  return storeDraft({
    ...draft,
    competition: { ...draft.competition, status: action === "open" ? "registration" : "draft" },
  });
}

export async function runCompetitionLifecycleCommand() {
  throw new CompetitionsClientError(503, "competitions.unavailable");
}
