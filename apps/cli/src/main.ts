#!/usr/bin/env tsx
import { run as resultVoid } from "./commands/void-official-result.ts";
import { run as resultAdministrative } from "./commands/administrative-result.ts";
import type { Effect } from "effect";
import { HELP_TEXT, run as help } from "./commands/help.ts";
import { run as ping } from "./commands/ping.ts";
import { run as domainSmoke } from "./commands/domain-smoke.ts";
import { run as domainSmokeGameData } from "./commands/domain-smoke-game-data.ts";
import { run as statisticsSmoke } from "./commands/statistics-smoke.ts";
import { run as resultsSmoke } from "./commands/results-smoke.ts";
import { run as swissSmoke } from "./commands/swiss-smoke.ts";
import { run as emailSmoke } from "./commands/email-smoke.ts";
import { run as apiHealth } from "./commands/api-health.ts";
import { run as clubSearch } from "./commands/search-clubs.ts";
import {
  orgCreate,
  orgInvitationRevoke,
  orgInvitations,
  orgInvite,
  orgMine,
  orgNameCheck,
  orgProfile,
  orgSlugCheck,
} from "./commands/organizations.ts";
import { run as onboardingStatus } from "./commands/onboarding.ts";
import { orgMemberGrant, orgMemberGrantRevoke, orgMemberGrants } from "./commands/member-grants.ts";
import {
  accountDeletionCancel,
  accountDeletionRequest,
  accountDeletionStatus,
} from "./commands/account-deletion.ts";
import { compCreate } from "./commands/competition-create.ts";
import {
  statisticsRebuild,
  compExplore,
  compExploreShow,
  compList,
  compPublish,
  compRegistrationOpen,
  compRegistrationClose,
  compPause,
  compResume,
  compFinish,
  compArchive,
  compDeleteDraft,
  compApply,
  compApplication,
  compShow,
  entryApprove,
  entryRegister,
  entryReject,
  participantAdd,
  participantList,
  standings,
} from "./commands/competitions.ts";
import {
  clubLink,
  rosterAdd,
  rosterClose,
  rosterList,
  rosterOpen,
  teamCreate,
  teamList,
} from "./commands/teams.ts";
import {
  fixtureCurrent,
  fixtureGenerate,
  fixtureShow,
  snapshotSet,
  swissCloseRound,
  fixtureResolveTie,
  swissWithdraw,
} from "./commands/scheduling.ts";
import {
  clubGet,
  clubMatches,
  providerHealth,
  syncJobEnqueue,
  syncJobRun,
  syncJobRunNext,
  teamCrestsRun,
} from "./commands/game-data.ts";
import { compInviteLink, compInviteTeam, entryInviteAccept } from "./commands/entry-invitations.ts";
import { myMatches, myNextEncounter, myStats, playerMe } from "./commands/players.ts";
import { sanctionList, sanctionsSmoke } from "./commands/sanctions.ts";
import { auditList, auditSmoke } from "./commands/audit.ts";
import { run as e2eGoldenPath } from "./commands/e2e-golden-path.ts";
import {
  billingSmoke,
  orgEntitlements,
  orgPlan,
  orgPlanAssign,
  plans,
} from "./commands/billing.ts";
import type { CliError } from "./lib/errors.ts";
import { printError } from "./lib/print.ts";
import { runProgram } from "./lib/run-program.ts";

type Handler = (args: string[]) => Effect.Effect<number, CliError>;

const commands = {
  "result-administrative": (args) => resultAdministrative(args),
  "result-void": (args) => resultVoid(args),
  help: () => help(),
  ping: () => ping(),
  "domain-smoke": () => domainSmoke(),
  "domain-smoke-game-data": () => domainSmokeGameData(),
  "statistics-rebuild": (args) => statisticsRebuild(args),
  "statistics-smoke": () => statisticsSmoke(),
  "results-smoke": () => resultsSmoke(),
  "swiss-smoke": () => swissSmoke(),
  "email-smoke": () => emailSmoke(),

  "api-health": (args) => apiHealth(args),

  "org-name-check": (args) => orgNameCheck(args),
  "org-create": (args) => orgCreate(args),
  "org-slug-check": (args) => orgSlugCheck(args),
  "org-profile": (args) => orgProfile(args),
  "org-mine": (args) => orgMine(args),
  "org-invite": (args) => orgInvite(args),
  "org-invitations": (args) => orgInvitations(args),
  "org-invitation-revoke": (args) => orgInvitationRevoke(args),
  "org-member-grants": (args) => orgMemberGrants(args),
  "org-member-grant": (args) => orgMemberGrant(args),
  "org-member-grant-revoke": (args) => orgMemberGrantRevoke(args),

  "onboarding-status": (args) => onboardingStatus(args),
  "account-deletion-status": (args) => accountDeletionStatus(args),
  "account-deletion-request": (args) => accountDeletionRequest(args),
  "account-deletion-cancel": (args) => accountDeletionCancel(args),

  "comp-create": (args) => compCreate(args),
  "comp-list": (args) => compList(args),
  "comp-show": (args) => compShow(args),
  "comp-publish": (args) => compPublish(args),
  "comp-registration-open": (args) => compRegistrationOpen(args),
  "comp-registration-close": (args) => compRegistrationClose(args),
  "comp-pause": (args) => compPause(args),
  "comp-resume": (args) => compResume(args),
  "comp-finish": (args) => compFinish(args),
  "comp-archive": (args) => compArchive(args),
  "comp-delete-draft": (args) => compDeleteDraft(args),
  "comp-apply": (args) => compApply(args),
  "comp-application": (args) => compApplication(args),
  "comp-invite-team": (args) => compInviteTeam(args),
  "comp-invite-link": (args) => compInviteLink(args),
  "entry-invite-accept": (args) => entryInviteAccept(args),
  "comp-explore": (args) => compExplore(args),
  "comp-explore-show": (args) => compExploreShow(args),
  "participant-add": (args) => participantAdd(args),
  "participant-list": (args) => participantList(args),
  "entry-register": (args) => entryRegister(args),
  "entry-approve": (args) => entryApprove(args),
  "entry-reject": (args) => entryReject(args),
  standings: (args) => standings(args),
  "sanction-list": (args) => sanctionList(args),
  "sanctions-smoke": (args) => sanctionsSmoke(args),
  "audit-list": (args) => auditList(args),
  "audit-smoke": (args) => auditSmoke(args),

  "team-create": (args) => teamCreate(args),
  "team-list": (args) => teamList(args),
  "roster-list": (args) => rosterList(args),
  "roster-add": (args) => rosterAdd(args),
  "roster-close": (args) => rosterClose(args),
  "roster-open": (args) => rosterOpen(args),
  "club-link": (args) => clubLink(args),

  "fixture-generate": (args) => fixtureGenerate(args),
  "fixture-current": (args) => fixtureCurrent(args),
  "fixture-show": (args) => fixtureShow(args),
  "swiss-withdraw": (args) => swissWithdraw(args),
  "swiss-close-round": (args) => swissCloseRound(args),
  "fixture-resolve-tie": (args) => fixtureResolveTie(args),
  "snapshot-set": (args) => snapshotSet(args),

  "club-search": (args) => clubSearch(args),
  "club-get": (args) => clubGet(args),
  "club-matches": (args) => clubMatches(args),
  "sync-job-enqueue": (args) => syncJobEnqueue(args),
  plans: (args) => plans(args),
  "org-plan": (args) => orgPlan(args),
  "org-entitlements": (args) => orgEntitlements(args),
  "org-plan-assign": (args) => orgPlanAssign(args),
  "billing-smoke": (args) => billingSmoke(args),
  "sync-job-run": (args) => syncJobRun(args),
  "sync-job-run-next": (args) => syncJobRunNext(args),
  "team-crests-run": (args) => teamCrestsRun(args),
  "provider-health": (args) => providerHealth(args),

  "player-me": (args) => playerMe(args),
  "my-stats": (args) => myStats(args),
  "my-matches": (args) => myMatches(args),
  "my-next-encounter": (args) => myNextEncounter(args),

  "e2e-golden-path": (args) => e2eGoldenPath(args),
} satisfies Record<string, Handler>;

function isCommandName(name: string): name is keyof typeof commands {
  return name in commands;
}

async function main(): Promise<number> {
  const [commandName = "help", ...args] = process.argv.slice(2);

  if (!isCommandName(commandName)) {
    printError(`Unknown command: ${commandName}`);
    printError(HELP_TEXT);
    return 1;
  }

  return runProgram(commands[commandName](args));
}

const code = await main();
process.exit(code);
