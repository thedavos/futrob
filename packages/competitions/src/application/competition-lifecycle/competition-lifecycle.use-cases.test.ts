import { describe, expect, it } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  type AuthorizationPort,
  type CompetitionId,
} from "@futrob/shared-kernel";
import type { CompetitionStatus } from "../../domain/entities/competition.ts";
import type { CompetitionLifecycleAuditEntry } from "../../domain/ports/competition-lifecycle.ports.ts";
import { allowAllAuthorization } from "../allow-all-authorization.test-helper.ts";
import { CreateCompetitionDraftUseCase } from "../create-competition-draft/create-competition-draft.use-case.ts";
import { FakeCompetitionRepository } from "../fake-competition-repository.test-helper.ts";
import { fixedPlanLimits } from "../plan-limits.test-helper.ts";
import { inlineTransaction, serialQuotaLock } from "../quota-lock.test-helper.ts";
import { UpdateCompetitionDraftUseCase } from "../update-competition-draft/update-competition-draft.use-case.ts";
import {
  ArchiveCompetitionUseCase,
  DeleteCompetitionDraftUseCase,
  FinishCompetitionUseCase,
  PauseCompetitionUseCase,
  ResumeCompetitionUseCase,
} from "./competition-lifecycle.use-cases.ts";

const organizationId = asOrganizationId("org-1");
const organizer = asActorId("organizer-1");
const player = asActorId("player-1");
const NOW = new Date("2026-12-02T12:00:00.000Z");

const denyPlayer: AuthorizationPort = {
  ...allowAllAuthorization,
  decide: async (request) => ({
    ...request,
    allowed: request.actorId !== player,
    reason: request.actorId === player ? "no-assignment" : "allowed",
  }),
};

function harness(
  options: {
    readonly maxActiveCompetitions?: number | null;
    readonly unofficialEncounters?: number;
  } = {},
) {
  const competitions = new FakeCompetitionRepository();
  const audit: CompetitionLifecycleAuditEntry[] = [];
  const planLimits = fixedPlanLimits({
    maxActiveCompetitions: options.maxActiveCompetitions ?? 1,
  });
  const quotaLock = serialQuotaLock();
  let nextId = 0;
  const deps = {
    competitions,
    authorization: denyPlayer,
    clock: { now: () => NOW },
    transaction: inlineTransaction,
    quotaLock,
    audit: { record: async (entry: CompetitionLifecycleAuditEntry) => void audit.push(entry) },
  };
  const create = new CreateCompetitionDraftUseCase({
    competitions,
    planLimits,
    authorization: denyPlayer,
    clock: deps.clock,
    ids: { generate: () => `competition-${++nextId}` },
    transaction: inlineTransaction,
    quotaLock,
  });
  return {
    audit,
    competitions,
    create: (name = "Liga") =>
      create.execute({
        organizationId,
        actorId: organizer,
        name,
        gameEdition: "FC 26",
        platform: "playstation",
        region: "south-america",
        timeZone: "America/Lima",
        format: "league",
      }),
    pause: new PauseCompetitionUseCase(deps),
    resume: new ResumeCompetitionUseCase(deps),
    finish: new FinishCompetitionUseCase({
      ...deps,
      encounters: { countUnofficialEncounters: async () => options.unofficialEncounters ?? 0 },
    }),
    archive: new ArchiveCompetitionUseCase(deps),
    deleteDraft: new DeleteCompetitionDraftUseCase(deps),
    async seed(status: CompetitionStatus, name = "Liga Uno"): Promise<CompetitionId> {
      const created = await this.create(name);
      if (!created.isOk()) throw created.error;
      const draft = created.value;
      competitions.rows.set(draft.competition.id, {
        ...draft,
        competition: { ...draft.competition, status },
      });
      return draft.competition.id;
    },
  };
}

const target = (competitionId: CompetitionId, actorId = organizer) => ({
  actorId,
  organizationId,
  competitionId,
});

describe("competition lifecycle", () => {
  it("frees the Free plan slot when the only published competition finishes", async () => {
    const h = harness({ maxActiveCompetitions: 1 });
    const first = await h.seed("published");

    const blocked = await h.create("Liga Dos");
    expect(blocked.isErr() && blocked.error.code).toBe("competitions.plan_limit_reached");

    const finished = await h.finish.execute(target(first));
    expect(finished.isOk() && finished.value.competition.status).toBe("finished");

    const second = await h.create("Liga Dos");
    expect(second.isOk() && second.value.competition.status).toBe("draft");
    expect(h.audit).toEqual([
      {
        organizationId,
        competitionId: first,
        competitionName: "Liga Uno",
        actorId: organizer,
        action: "finish",
        from: "published",
        to: "finished",
        reason: null,
        occurredAt: NOW,
      },
    ]);
  });

  it("deletes only a draft, frees its slot and audits the deletion", async () => {
    const h = harness({ maxActiveCompetitions: 2 });
    const draft = await h.seed("draft", "Borrador");
    const published = await h.seed("published");

    const deleted = await h.deleteDraft.execute(target(draft));
    expect(deleted.isOk()).toBe(true);
    expect(await h.competitions.findById(organizationId, draft)).toBeNull();
    expect(h.audit).toMatchObject([
      { competitionId: draft, competitionName: "Borrador", action: "delete_draft", to: "deleted" },
    ]);
    expect((await h.create("Otra")).isOk()).toBe(true);

    const refused = await h.deleteDraft.execute(target(published));
    expect(refused.isErr() && refused.error).toMatchObject({
      code: "competitions.transition_not_allowed",
      action: "delete_draft",
      status: "published",
    });
    expect(await h.competitions.findById(organizationId, published)).not.toBeNull();
  });

  it("never restores a draft deleted while an edit was in flight", async () => {
    const h = harness();
    const id = await h.seed("draft", "Borrador");
    const stale = await h.competitions.findById(organizationId, id);
    if (!stale) throw new Error("draft missing");
    // The edit read the draft just before the delete committed.
    const edit = new UpdateCompetitionDraftUseCase({
      competitions: Object.assign(Object.create(h.competitions), { findById: async () => stale }),
      entries: { countApprovedByCompetition: async () => 0 } as never,
      planLimits: fixedPlanLimits(),
      clock: { now: () => NOW },
      authorization: allowAllAuthorization,
    });

    expect((await h.deleteDraft.execute(target(id))).isOk()).toBe(true);
    const edited = await edit.execute({
      ...target(id),
      name: "Renombrado",
      gameEdition: "FC 26",
      platform: "playstation",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      rules: {
        regularStage: stale.rules.regularStage,
        knockoutStage: stale.rules.knockoutStage,
        maxRosterSize: stale.rules.maxRosterSize,
      },
    });

    expect(edited.isErr() && edited.error.code).toBe("competitions.not_found");
    expect(await h.competitions.findById(organizationId, id)).toBeNull();
    expect((await h.create("Otra")).isOk()).toBe(true);
  });

  it("keeps a paused competition counting and walks it to archived", async () => {
    const h = harness({ maxActiveCompetitions: 1 });
    const id = await h.seed("published");

    expect((await h.pause.execute(target(id))).isOk()).toBe(true);
    const blocked = await h.create("Liga Dos");
    expect(blocked.isErr() && blocked.error.code).toBe("competitions.plan_limit_reached");

    for (const step of [h.resume, h.finish, h.archive]) {
      const result = await step.execute(target(id));
      expect(result.isOk()).toBe(true);
    }
    expect((await h.competitions.findById(organizationId, id))?.competition.status).toBe(
      "archived",
    );
    expect(h.audit.map(({ action, from, to }) => [action, from, to])).toEqual([
      ["pause", "published", "paused"],
      ["resume", "paused", "published"],
      ["finish", "published", "finished"],
      ["archive", "finished", "archived"],
    ]);
  });

  it.each([
    ["finish", "draft"],
    ["resume", "finished"],
    ["pause", "registration"],
    ["archive", "published"],
  ] as const)("refuses %s from %s with a stable 409 code", async (action, status) => {
    const h = harness({ maxActiveCompetitions: null });
    const id = await h.seed(status);

    const result = await h[action].execute(target(id));

    expect(result.isErr() && result.error).toMatchObject({
      code: "competitions.transition_not_allowed",
      action,
      status,
    });
    expect((await h.competitions.findById(organizationId, id))?.competition.status).toBe(status);
    expect(h.audit).toEqual([]);
  });

  it("replays a command whose target status is already reached without auditing again", async () => {
    const h = harness();
    const id = await h.seed("paused");

    const result = await h.pause.execute(target(id));

    expect(result.isOk() && result.value.competition.status).toBe("paused");
    expect(h.audit).toEqual([]);
  });

  it("asks for confirmation before finishing with unofficial encounters", async () => {
    const h = harness({ unofficialEncounters: 3 });
    const id = await h.seed("paused");

    const unconfirmed = await h.finish.execute(target(id));
    expect(unconfirmed.isErr() && unconfirmed.error).toMatchObject({
      code: "competitions.finish_confirmation_required",
      unofficialEncounters: 3,
    });

    const confirmed = await h.finish.execute({
      ...target(id),
      confirmUnofficialEncounters: true,
      reason: "  Temporada cancelada  ",
    });
    expect(confirmed.isOk() && confirmed.value.competition.status).toBe("finished");
    expect(h.audit).toMatchObject([
      { action: "finish", from: "paused", reason: "Temporada cancelada" },
    ]);
  });

  it("rejects an over-long finish reason", async () => {
    const h = harness();
    const id = await h.seed("published");

    const result = await h.finish.execute({ ...target(id), reason: "x".repeat(501) });

    expect(result.isErr() && result.error.code).toBe("competitions.invalid_lifecycle_reason");
  });

  it("denies a player every command without writing the audit", async () => {
    const h = harness({ maxActiveCompetitions: null });
    const id = await h.seed("published");

    for (const command of [h.pause, h.finish, h.archive, h.deleteDraft]) {
      const result = await command.execute(target(id, player));
      expect(result.isErr() && result.error.code).toBe("authorization.forbidden");
    }
    expect((await h.competitions.findById(organizationId, id))?.competition.status).toBe(
      "published",
    );
    expect(h.audit).toEqual([]);
  });

  it("answers not found for a competition of another organization", async () => {
    const h = harness();
    const id = await h.seed("published");

    const result = await h.pause.execute({
      ...target(id),
      organizationId: asOrganizationId("org-2"),
    });

    expect(result.isErr() && result.error.code).toBe("competitions.not_found");
  });

  it("lets only one of two parallel creations take the last Free slot", async () => {
    const h = harness({ maxActiveCompetitions: 1 });

    const [left, right] = await Promise.all([h.create("A"), h.create("B")]);

    expect([left.isOk(), right.isOk()].sort()).toEqual([false, true]);
    const failure = left.isErr() ? left.error : right.isErr() ? right.error : null;
    expect(failure?.code).toBe("competitions.plan_limit_reached");
    expect(h.competitions.all()).toHaveLength(1);
  });

  it("answers not found for a missing competition", async () => {
    const h = harness();

    const result = await h.archive.execute(target(asCompetitionId("missing")));

    expect(result.isErr() && result.error.code).toBe("competitions.not_found");
  });
});
