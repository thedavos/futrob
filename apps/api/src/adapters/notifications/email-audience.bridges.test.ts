import { EnqueueEmailsUseCase } from "@futrob/notifications";
import { RESULT_PERMISSION } from "@futrob/results";
import { asCompetitionId, type ActorId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import {
  createRbacMatrixFixture,
  RBAC_MATRIX_NOW,
} from "@/adapters/authorization/rbac-matrix.fixture.ts";
import { ALL_PERMISSIONS } from "@/adapters/authorization/contextual-authorization.adapter.ts";
import { OrganizationAudienceAccessAdapter } from "@/adapters/authorization/organization-audience-access.ts";
import type { RbacScopeKey } from "@/adapters/authorization/rbac-matrix.fixture.ts";
import { InMemoryOrganizationRosterActorReader } from "@/adapters/teams/organization-roster-actor.reader.ts";
import { ActivityAudienceEmailRecipients } from "./email-audience.bridges.ts";
import { InMemoryEmailOutboxRepository } from "./email-outbox.in-memory.repository.ts";

async function setup() {
  const fixture = await createRbacMatrixFixture();
  const outbox = new InMemoryEmailOutboxRepository();
  const audienceAccess = new OrganizationAudienceAccessAdapter({
    ...fixture.sources,
    rosters: new InMemoryOrganizationRosterActorReader(fixture.rosters, fixture.profiles),
  });
  let next = 0;
  const enqueue = new EnqueueEmailsUseCase({
    outbox,
    recipients: new ActivityAudienceEmailRecipients({
      memberships: fixture.organizationMemberships,
      rosters: fixture.rosters,
      profiles: fixture.profiles,
      audienceAccess,
    }),
    clock: { now: () => RBAC_MATRIX_NOW },
    ids: { generate: () => `delivery-${++next}` },
  });
  const disputeToOrganization = (eventId: string, competitionId: string | null = null) =>
    enqueue.execute({
      eventId,
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.rivalCaptain,
      audiences: [
        {
          audience: {
            audience: "organization",
            audienceId: fixture.ids.orgA,
            organizationId: fixture.ids.orgA,
            competitionId: competitionId === null ? null : asCompetitionId(competitionId),
          },
          intent: {
            template: "result_or_dispute",
            result: "disputed",
            path: "/orgs/a",
            competitionName: "Comp A",
            encounterLabel: null,
            teamName: null,
          },
        },
      ],
    });
  /** Competition staff review results only where an organizer delegated it (ADR-0017). */
  const delegateReviewInCompA = () =>
    fixture.grants.upsert({
      id: "allow-result-approve-competition-staff",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.competitionStaff,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "allow",
      scopeType: "competition",
      scopeId: fixture.ids.compA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
  return { fixture, audienceAccess, outbox, disputeToOrganization, delegateReviewInCompA };
}

describe("ActivityAudienceEmailRecipients", () => {
  it("emails the organization to the members the organization feed admits", async () => {
    const { fixture, disputeToOrganization } = await setup();

    const deliveries = await disputeToOrganization("event-allowed");

    expect(deliveries.map((delivery) => delivery.recipientActorId).sort()).toEqual(
      [fixture.actors.organizer, fixture.actors.organizationStaff].sort(),
    );
  });

  it("does not email a staff member with an explicit deny of the feed permission", async () => {
    const { fixture, outbox, disputeToOrganization } = await setup();
    await fixture.grants.upsert({
      id: "deny-result-approve",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.organizationStaff,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "deny",
      scopeType: "organization",
      scopeId: fixture.ids.orgA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
    const decision = await fixture.authorization.decide({
      actorId: fixture.actors.organizationStaff,
      permission: RESULT_PERMISSION.resultApprove,
      scope: { organizationId: fixture.ids.orgA },
    });
    expect(decision).toMatchObject({ allowed: false, reason: "denied" });

    await disputeToOrganization("event-denied");

    expect(
      (await outbox.listByEvent("event-denied")).map((delivery) => delivery.recipientActorId),
    ).toEqual([fixture.actors.organizer]);
  });

  it("emails a competition fact to its staff only once they review it, decided in its scope", async () => {
    const { fixture, disputeToOrganization, delegateReviewInCompA } = await setup();
    const undelegated = await disputeToOrganization("event-undelegated", fixture.ids.compA);
    expect(undelegated.map((delivery) => delivery.recipientActorId).sort()).toEqual(
      [fixture.actors.organizer, fixture.actors.organizationStaff].sort(),
    );
    await delegateReviewInCompA();

    const deliveries = await disputeToOrganization("event-competition", fixture.ids.compA);

    expect(deliveries.map((delivery) => delivery.recipientActorId).sort()).toEqual(
      [
        fixture.actors.organizer,
        fixture.actors.organizationStaff,
        fixture.actors.competitionStaff,
      ].sort(),
    );
  });

  it("does not email a competition fact to an operator denied in that competition", async () => {
    const { fixture, outbox, disputeToOrganization, delegateReviewInCompA } = await setup();
    await delegateReviewInCompA();
    await fixture.grants.upsert({
      id: "deny-result-approve-competition",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.organizationStaff,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "deny",
      scopeType: "competition",
      scopeId: fixture.ids.compA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });

    await disputeToOrganization("event-competition-denied", fixture.ids.compA);
    await disputeToOrganization("event-organization-allowed");

    expect(
      (await outbox.listByEvent("event-competition-denied"))
        .map((delivery) => delivery.recipientActorId)
        .sort(),
    ).toEqual([fixture.actors.organizer, fixture.actors.competitionStaff].sort());
    expect(
      (await outbox.listByEvent("event-organization-allowed"))
        .map((delivery) => delivery.recipientActorId)
        .sort(),
    ).toEqual([fixture.actors.organizer, fixture.actors.organizationStaff].sort());
  });

  it("decides a whole audience as each member's own decision would, every permission and scope", async () => {
    const { fixture, audienceAccess, delegateReviewInCompA } = await setup();
    await delegateReviewInCompA();
    await fixture.grants.upsert({
      id: "deny-result-approve-sibling",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.organizer,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "deny",
      scopeType: "competition",
      scopeId: fixture.ids.compSibling,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
    const scopes: readonly RbacScopeKey[] = [
      "orgA",
      "orgA.compA",
      "orgA.compSibling",
      "orgB",
      "orgB.compB",
    ];
    const mismatches: string[] = [];

    for (const key of scopes) {
      const scope = fixture.scope(key);
      const organizationId = scope.organizationId ?? fixture.ids.orgA;
      const members = await fixture.organizationMemberships.listByOrganization(organizationId, 500);
      for (const permission of ALL_PERMISSIONS) {
        const expected: ActorId[] = [];
        for (const member of members) {
          const decision = await fixture.authorization.decide({
            actorId: member.actorId,
            permission,
            scope,
          });
          if (decision.allowed) expected.push(member.actorId);
        }
        const actual = await audienceAccess.allowedMembers({
          members,
          permission,
          scope: { organizationId, competitionId: scope.competitionId ?? null },
        });
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          mismatches.push(`${key} ${permission}: ${actual.join(",")} != ${expected.join(",")}`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it("emails nobody of an organization audience in a competition that does not exist", async () => {
    const { disputeToOrganization } = await setup();

    expect(await disputeToOrganization("event-unknown", "missing-competition")).toEqual([]);
  });
});
