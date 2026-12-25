import { describe, expect, it } from "vite-plus/test";
import { asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { CompetitionEntry } from "@futrob/competitions";
import { InMemoryCompetitionEntryRepository } from "./competition-entry.repositories.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");

describe("approved competition entry count", () => {
  it("counts only approved entries within the requested tenant and competition", async () => {
    const repository = new InMemoryCompetitionEntryRepository();
    const entries: readonly Pick<
      CompetitionEntry,
      "organizationId" | "competitionId" | "status"
    >[] = [
      { organizationId, competitionId, status: "approved" },
      { organizationId, competitionId, status: "pending" },
      { organizationId, competitionId, status: "rejected" },
      { organizationId, competitionId: asCompetitionId("competition-2"), status: "approved" },
      { organizationId: asOrganizationId("org-2"), competitionId, status: "approved" },
    ];
    for (const [index, entry] of entries.entries()) {
      await repository.save({
        ...entry,
        id: `entry-${index}`,
        teamId: asTeamId(`team-${index}`),
        creationKey: null,
        createdAt: new Date("2026-09-28T00:00:00Z"),
      });
    }
    await expect(
      repository.countApprovedByCompetition(organizationId, competitionId),
    ).resolves.toBe(1);
    await expect(
      repository.countApprovedByCompetition(organizationId, asCompetitionId("empty")),
    ).resolves.toBe(0);
  });
});

describe("competition entry batch read", () => {
  it("returns the entry the single read returns when a team has several", async () => {
    const repository = new InMemoryCompetitionEntryRepository();
    const teams = [asTeamId("team-1"), asTeamId("team-2")] as const;
    const entries = [
      { id: "entry-1", teamId: teams[0], status: "pending" },
      { id: "entry-2", teamId: teams[0], status: "approved" },
      { id: "entry-3", teamId: teams[1], status: "approved" },
      { id: "entry-4", teamId: teams[1], status: "rejected" },
    ] as const;
    for (const entry of entries) {
      await repository.save({
        ...entry,
        organizationId,
        competitionId,
        creationKey: null,
        createdAt: new Date("2026-09-28T00:00:00Z"),
      });
    }
    const single = await Promise.all(
      teams.map((teamId) =>
        repository.findByCompetitionAndTeam(organizationId, competitionId, teamId),
      ),
    );
    const refs = teams.map((teamId) => ({ organizationId, competitionId, teamId }));

    expect(single.map((entry) => entry?.id)).toEqual(["entry-1", "entry-3"]);
    // A repeated ref does not repeat its entry.
    await expect(repository.listByCompetitionTeams([...refs, ...refs])).resolves.toEqual(single);
  });
});
