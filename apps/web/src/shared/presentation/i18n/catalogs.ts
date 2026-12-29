export {
  SUPPORTED_LOCALES,
  type Locale,
  type Message,
  type TranslationParams,
} from "./catalog-shared.ts";
import type { Locale, Message } from "./catalog-shared.ts";
import type { es } from "./catalog.es.ts";

export type MessageKey = keyof typeof es;
export type Catalog = Readonly<{ [K in MessageKey]: Message }>;

/** Every `audit.narrative.*` headline names who acted, even when its copy leaves them out. */
type AuditNarrativeParams = {
  readonly [
    K in Exclude<
      Extract<MessageKey, `audit.narrative.${string}`>,
      "audit.narrative.unknown" | "audit.narrative.someone" | "audit.narrative.unrecorded"
    >
  ]: { readonly actor: string };
};

export interface MessageParamsByKey extends AuditNarrativeParams {
  readonly "publicAccountDeletion.rateLimited": { readonly seconds: number };
  readonly "publicAccountDeletion.scheduledDescription": { readonly date: string };
  readonly "competitions.entryInvitation.organizer": { readonly name: string };
  readonly "competitions.entryInvitation.deadline": { readonly date: string };
  readonly "competitions.entryInvitation.shareText": { readonly name: string };
  readonly "competitions.entryInvitation.accept.alreadyEntered": { readonly name: string };
  readonly "competitions.entryInvitation.dialog.description": { readonly name: string };
  readonly "competitions.entryInvitation.candidate.captain": { readonly gamertag: string };
  readonly "competitions.entryInvitation.futrob.sent": { readonly name: string };
  readonly "competitions.entryInvitation.futrob.searchHint": { readonly min: number };
  readonly "competitions.entryInvitation.futrob.characters": {
    readonly count: number;
    readonly max: number;
  };
  readonly "competitions.entryInvitation.sent.pending": { readonly count: number };
  readonly "competitions.entryInvitation.sent.revokeLabel": { readonly name: string };
  readonly "organizations.members.grants.revoke.label": {
    readonly permission: string;
    readonly scope: string;
  };
  readonly "organizations.members.grants.revoke.description": {
    readonly permission: string;
    readonly scope: string;
  };
  readonly "competitions.setup.participants.missing": { readonly count: number };
  readonly "competitions.setup.review.teamCount": { readonly count: number };
  readonly "competitions.setup.review.matchesPerEncounter": { readonly count: number };
  readonly "competitions.setup.review.points": {
    readonly win: number;
    readonly draw: number;
    readonly loss: number;
  };
  readonly "competitions.setup.review.stageValue": {
    readonly stage: string;
    readonly value: string;
  };
  readonly "competitions.setup.review.editSection": { readonly section: string };
  readonly "competitions.setup.format.matches": { readonly count: number };
  readonly "competitions.setup.format.matchesSplit": {
    readonly opening: string;
    readonly regular: string;
    readonly closing: string;
    readonly knockout: string;
  };
  readonly "competitions.setup.estimate.withTeams": { readonly count: number };
  readonly "landing.openCompetitions.subtitlePlatform": { readonly platform: string };
  readonly "landing.openCompetitions.joinLabel": { readonly competition: string };
  readonly "landing.openCompetitions.placesLeft": { readonly count: number };
  readonly "landing.openCompetitions.emptyPlatform": { readonly platform: string };
  readonly "landing.openCompetitions.emptyQuery": { readonly query: string };
  readonly "landing.search.clubCount": { readonly count: number; readonly platform: string };
  readonly "landing.search.clubCtaLabel": { readonly club: string };
  readonly "landing.search.clubEmpty": { readonly query: string; readonly platform: string };
  readonly "landing.search.clubId": { readonly id: string };
  readonly "audit.correlation": { readonly id: string };
  readonly "audit.detail.openFor": { readonly action: string };
  readonly "audit.detail.copyLabel": { readonly field: string };
  readonly "audit.detail.position": { readonly index: number; readonly total: number };
  readonly "audit.detail.unnamedObject": { readonly type: string };
  readonly "audit.narrative.unknown": { readonly actor: string; readonly action: string };
  readonly "audit.view.count": { readonly count: number };
  readonly "audit.showing": { readonly count: number };
  readonly "pagination.page": { readonly page: number };
  readonly "pagination.competitions": { readonly count: number; readonly total: number };
  readonly "pagination.matches": { readonly count: number; readonly total: number };
  readonly "pagination.events": { readonly count: number };
  readonly "pagination.teams": { readonly count: number };
  readonly "pagination.invitations": { readonly count: number };
  readonly "filters.count": { readonly count: number };
  readonly "filters.chip": { readonly name: string; readonly value: string };
  readonly "filters.remove": { readonly filter: string };
  readonly "audit.filter.dateRangeSummary": { readonly from: string; readonly to: string };
  readonly "audit.filter.dateFromSummary": { readonly from: string };
  readonly "audit.filter.dateToSummary": { readonly to: string };
  readonly "audit.filter.actorIdTooLong": { readonly max: number };
  readonly "bracket.progress": { readonly count: number; readonly total: number };
  readonly "bracket.semiWinner": { readonly number: number };
  readonly "bracket.tie.rival": { readonly team: string };
  readonly "bracket.tie.teams": { readonly teams: string };
  readonly "bracket.next": { readonly round: string };
  readonly "bracket.rounds.other": { readonly count: number };
  readonly "bracket.encounters.other": { readonly count: number };
  readonly "bracket.byes.other": { readonly count: number };
  readonly "bracket.canvasLabel": { readonly stage: string };
  readonly "bracket.summary.official": { readonly count: number };
  readonly "bracket.summary.awaiting": { readonly count: number };
  readonly "bracket.summary.upcoming": { readonly count: number };
  readonly "bracket.score": { readonly away: string; readonly home: string };
  readonly "bracket.score.aggregate": { readonly away: string; readonly home: string };
  readonly "bracket.legs": { readonly first: string; readonly second: string };
  readonly "bracket.unlinked.other": { readonly count: number };
  readonly "bracket.node.number": { readonly number: number };
  readonly "bracket.node.label": {
    readonly away: string;
    readonly home: string;
    readonly kickoff: string;
    readonly number: number;
    readonly round: string;
    readonly status: string;
  };
  readonly "bracket.filter.summary": { readonly shown: number; readonly total: number };
  readonly "bracket.list.matchup": { readonly away: string; readonly home: string };

  readonly "billing.plan.status.trialing": { readonly date: string };
  readonly "billing.plan.status.lapsed": { readonly plan: string };
  readonly "billing.pay.via": { readonly provider: string };
  readonly "pricing.plus.price": { readonly price: number };
  readonly "plus.few": { readonly missing: number; readonly required: number };
  readonly "insights.coverage.missingLineups": { readonly count: number };
  readonly "insights.coverage.startsAfter": { readonly date: string };
  readonly "insights.denied.description": { readonly price: string };
  readonly "insights.sample.ratings": { readonly count: number };
  readonly "insights.report.mvp": { readonly count: number; readonly matches: number };
  readonly "insights.report.unknown": { readonly count: number };
  readonly "insights.report.best": { readonly rating: string };
  readonly "insights.report.against": { readonly opponent: string };
  readonly "insights.report.goals": { readonly count: number };
  readonly "insights.report.assists": { readonly count: number };
  readonly "insights.finding.attribute": { readonly name: string; readonly score: string };
  readonly "insights.finding.attempts": { readonly attempts: string; readonly count: number };
  readonly "insights.withheld.ratings": { readonly observed: number; readonly required: number };
  readonly "insights.withheld.attempts": { readonly observed: number; readonly required: number };
  readonly "insights.withheld.matches": { readonly observed: number; readonly required: number };
  readonly "insights.advice.rating.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.rating.attack": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.rating.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.rating.defense": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.rating.goalkeeper": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.pass.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.pass.attack": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.pass.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.pass.defense": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.pass.goalkeeper": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.shot.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.shot.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.involvement.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.involvement.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.tackle.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.tackle.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.red.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.red.defense": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.red.goalkeeper": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.maintain.any": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.maintain.attack": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.maintain.midfield": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.maintain.defense": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.advice.maintain.goalkeeper": {
    readonly metric: string;
    readonly current: string;
    readonly target: string;
  };
  readonly "insights.chemistry.best": { readonly name: string };
  readonly "insights.chemistry.bestDetail": {
    readonly count: number;
    readonly percent: string;
    readonly rating: string;
  };
  readonly "insights.chemistry.bestMissing": { readonly required: number; readonly most: number };
  readonly "insights.chemistry.change": { readonly change: string };
  readonly "insights.chemistry.all": { readonly count: number };
  readonly "insights.compare.with": { readonly name: string };
  readonly "insights.compare.notFound": { readonly name: string };
  readonly "insights.compare.notFoundPartial": { readonly name: string };
  readonly "insights.compare.together": { readonly record: string };
  readonly "insights.compare.sampleOf": { readonly count: number; readonly shared: number };
  readonly "insights.compare.total": { readonly total: string };
  readonly "insights.streaks.window": { readonly count: number };
  readonly "insights.streaks.atLeast": { readonly count: number };
  readonly "insights.consistency.deviation": { readonly value: string };
  readonly "insights.consistency.formula": { readonly count: number };
  readonly "insights.consistency.insufficient_sample": {
    readonly count: number;
    readonly required: number;
  };
  readonly "insights.consistency.missing_data": {
    readonly count: number;
    readonly required: number;
  };
  readonly "insights.card.alt": {
    readonly gamertag: string;
    readonly position: string;
    readonly club: string;
    readonly rating: string;
  };
  readonly "insights.card.ratingMissing": { readonly attributes: string };
  readonly "insights.card.formula": {
    readonly max: number;
    readonly role: string;
    readonly weights: string;
  };
  readonly "insights.card.sample": { readonly count: number };
  readonly "insights.card.shareTitle": { readonly gamertag: string };
  readonly "billing.pay.buy": { readonly plan: string; readonly price: number };
  readonly "billing.request.action": { readonly plan: string };
  readonly "billing.request.pending": {
    readonly current: string;
    readonly date: string;
    readonly plan: string;
  };
  readonly "billing.admin.review.different": { readonly plan: string };
  readonly "billing.admin.queue.assign": {
    readonly organization: string;
    readonly plan: string;
  };
  readonly "billing.admin.form.success": {
    readonly organizationId: string;
    readonly plan: string;
  };
  readonly "billing.usage.value": { readonly limit: number; readonly used: number };
  readonly "billing.usage.unlimited": { readonly used: number };
  readonly "billing.usage.resets": { readonly date: string };
  readonly "billing.features.formatCount": { readonly count: number };
  readonly "billing.features.formats": { readonly formats: string };
  readonly "providerHealth.cache.rate": { readonly rate: string };
  readonly "providerHealth.window.observedAt": { readonly time: string };
  readonly "billing.features.teamsPerCompetition": { readonly count: number };
  readonly "billing.features.notifications": { readonly channels: string };
  readonly "billing.changes.assigned": { readonly plan: string; readonly status: string };
  readonly "billing.changes.from": { readonly after: string; readonly before: string };
  readonly "pricing.perMonth": { readonly count: number };
  readonly "pricing.fairUse": { readonly count: number };
  readonly "pricing.note.paid": { readonly plan: string };
  readonly "pricing.competitions": { readonly count: number };
  readonly "pricing.format": { readonly format: string };
  readonly "pricing.staff": { readonly count: number };
  readonly "competition.overview.lifecycle.finishUnofficial": { readonly count: number };
  readonly "competition.overview.progress.encounters": {
    readonly official: number;
    readonly total: number;
  };
  readonly "competition.overview.progress.completed": {
    readonly official: number;
    readonly total: number;
  };
  readonly "competition.overview.progress.teams": {
    readonly approved: number;
    readonly max: number;
  };
  readonly "competition.overview.pending.count": { readonly count: number };
  readonly "competition.overview.pending.countAtLeast": { readonly count: number };
  readonly "competition.overview.pending.applications": { readonly count: number };
  readonly "competition.overview.pending.awaiting": { readonly count: number };
  readonly "competition.overview.teams.roster": { readonly count: number; readonly max: number };
  readonly "competition.rankings.select": { readonly slot: string; readonly player: string };
  readonly "competition.rankings.nextSlot": { readonly slot: string };
  readonly "competition.rankings.switch": { readonly slot: string };
  readonly "competition.rankings.add": {
    readonly slot: string;
    readonly player: string;
    readonly position: string;
  };
  readonly "competition.rankings.field": { readonly players: string; readonly teams: string };
  readonly "competition.rankings.range": {
    readonly start: string;
    readonly end: string;
    readonly total: string;
  };
  readonly "statistics.dataSource.unavailable": { readonly metrics: string };
  readonly "competition.rankings.eligibility.appearances": {
    readonly matches: number;
    readonly percent: string;
  };
  readonly "competition.rankings.eligibility": {
    readonly matches: number;
    readonly percent: string;
  };
  readonly "competition.rankings.meta.updated": { readonly time: string };
  readonly "competition.rankings.summary.join": { readonly first: string; readonly second: string };
  readonly "competition.rankings.summary.leadValue": { readonly value: string };
  readonly "competition.rankings.summary.leadOver": { readonly player: string };
  readonly "competition.rankings.summary.leadLevelWith": { readonly player: string };
  readonly "competition.rankings.summary.teams": { readonly count: string };
  readonly "competition.rankings.filters.count": {
    readonly shown: string;
    readonly total: string;
  };
  readonly "competition.rankings.detail.position": {
    readonly position: string;
    readonly total: string;
  };
  readonly "competition.rankings.detail.per90": { readonly rate: string };
  readonly "competitionRules.format.teamsRange": { readonly min: number; readonly max: number };
  readonly "competitionRules.format.teamsAtLeast": { readonly min: number };
  readonly "competitionRules.value.points": { readonly count: number };
  readonly "competitionRules.roster.limit": { readonly players: string };
  readonly "competitionRules.value.matches": { readonly count: number };
  readonly "competitionRules.value.hours": { readonly count: number };
  readonly "competitionRules.value.players": { readonly count: number };
  readonly "competitionRules.roster.default": { readonly players: string };
  readonly "organizations.members.accessCount": { readonly count: number };
  readonly "organizations.members.actionsFor": { readonly name: string };
  readonly "organizations.members.list.noMatchesFor": { readonly query: string };
  readonly "org.teams.count": { readonly count: number };
  readonly "org.teams.countFiltered": { readonly shown: number; readonly total: number };
  readonly "org.teams.created": { readonly date: string };
  readonly "org.teams.status.approved": { readonly count: number };
  readonly "org.teams.status.pending": { readonly count: number };
  readonly "org.teams.status.rejected": { readonly count: number };
  readonly "org.teams.entriesCount": { readonly count: number };
  readonly "org.teams.link": {
    readonly competition: string;
    readonly status: string;
    readonly team: string;
  };
  readonly "org.teams.noMatches.description": { readonly query: string };
  "reschedule.scope.slot": { slot: number };
  "reschedule.requestedBy": { team: string };
  "reschedule.proposedBy": { team: string };
  "reschedule.deadline": { date: string };
  "reschedule.summary.encounter": { team: string; from: string; to: string };
  "reschedule.summary.slot": { team: string; slot: number; from: string; to: string };
  "reschedule.summary.applied.encounter": { from: string; to: string };
  "reschedule.summary.applied.slot": { slot: number; from: string; to: string };
  "reschedule.summary.closed.encounter": { team: string; to: string };
  "reschedule.summary.closed.slot": { team: string; slot: number; to: string };
  "reschedule.respondBy": { date: string };
  "reschedule.proposal": { number: number };
  "reschedule.consent": { actor: string };
  "reschedule.rejection": { actor: string };
  "reschedule.expiredAt": { deadline: string; processed: string };
  "reschedule.resolvedAt": { date: string; actor: string };
  "reschedule.zone": { zone: string };
  "reschedule.create.actingAs": { team: string };
  "reschedule.create.currentStart": { date: string };
  "reschedule.create.blocked.limit_reached": { team: string };
  "reschedule.respondAs": { team: string };
  "reschedule.accept.body": { scope: string; from: string; to: string };
  "reschedule.reject.body": { date: string };
  "reschedule.counter.actingAs": { team: string };
  "reschedule.counter.body": { team: string };
  "reschedule.counter.success": { team: string };
  readonly "manual.encounter.overview.quickSummary": {
    readonly candidates: number;
    readonly requests: number;
    readonly actions: number;
  };
  readonly "manual.encounter.overview.pendingDescription": { readonly tab: string };
  readonly "manual.encounter.slot.clear": { readonly slot: number };
  readonly "manual.encounter.next.pick": { readonly slot: number };
  readonly "manual.encounter.selection.slot.played": { readonly time: string };
  readonly "manual.encounter.selection.slot.empty": { readonly slot: number };
  readonly "manual.encounter.selection.slot.missing": { readonly slot: number };
  readonly "manual.encounter.selection.slot.unmatched": { readonly slot: number };
  readonly "encounter.manual.form.goals": { readonly team: string };
  readonly "encounter.manual.early.description": { readonly time: string };
  readonly "encounter.manual.players.team": { readonly team: string; readonly count: number };
  readonly "encounter.manual.players.label": { readonly team: string; readonly slot: number };
  readonly "encounter.manual.line.goals": { readonly count: number };
  readonly "encounter.manual.line.assists": { readonly count: number };
  readonly "encounter.manual.line.yellowCards": { readonly count: number };
  readonly "encounter.manual.line.redCards": { readonly count: number };
  readonly "encounter.manual.line.appearances": { readonly count: number };
  readonly "encounter.manual.captured": { readonly author: string; readonly time: string };
  readonly "encounter.title": { readonly home: string; readonly away: string };
  readonly "encounter.round": { readonly number: number };
  readonly "encounter.roundOf": { readonly number: number; readonly total: number };
  readonly "encounter.timeZone": { readonly zone: string };
  readonly "encounters.manage.summary": { readonly count: number; readonly rounds: number };
  readonly "encounters.manage.progress": { readonly count: number; readonly total: number };
  readonly "encounters.manage.awaiting": { readonly count: number };
  readonly "encounters.manage.showRound": { readonly round: string };
  readonly "encounters.manage.showTeam": { readonly team: string };
  readonly "encounters.list.timeZone": { readonly zone: string };
  readonly "encounters.list.open": { readonly home: string; readonly away: string };
  readonly "encounters.list.stageRound": { readonly stage: string; readonly round: string };
  readonly "encounters.list.slots": { readonly count: number };
  readonly "encounters.list.summary": { readonly count: number; readonly rounds: number };
  readonly "encounters.list.roundProgress.official": {
    readonly official: number;
    readonly total: number;
  };
  readonly "encounters.list.roundProgress.attention": {
    readonly awaiting: number;
    readonly official: number;
    readonly total: number;
  };
  readonly "encounters.list.roundProgress.partial": {
    readonly official: number;
    readonly total: number;
  };
  readonly "encounters.list.score.singleAria": { readonly home: number; readonly away: number };
  readonly "encounters.list.score.aggregateAria": {
    readonly home: number;
    readonly away: number;
    readonly legs: string;
  };
  readonly "encounters.list.score.aggregateMeta": { readonly legs: string };
  readonly "encounters.list.score.seriesAria": { readonly legs: string };
  readonly "disputes.list.pending": { readonly count: number };
  readonly "disputes.list.timeZone": { readonly zone: string };
  readonly "disputes.list.open": { readonly home: string; readonly away: string };
  readonly "disputes.list.since": { readonly since: string };
  readonly "disputes.list.waiting": { readonly since: string };
  readonly "sanctions.group.count": { readonly count: number };
  readonly "sanctions.group.active": { readonly count: number };
  readonly "sanctions.group.revoked": { readonly count: number };
  readonly "sanctions.detail.summary": { readonly target: string; readonly date: string };
  readonly "sanctions.detail.points": { readonly count: number };
  readonly "sanctions.detail.matches": { readonly count: number };
  readonly "sanctions.impose.encounterOption": {
    readonly round: number;
    readonly home: string;
    readonly away: string;
  };
  readonly "sanctions.revoke.description": { readonly type: string; readonly target: string };
  readonly "teamPerformance.pick": { readonly slot: string; readonly team: string };
  readonly "teamPerformance.choose": { readonly slot: string };
  readonly "teamPerformance.replace": { readonly team: string; readonly slot: string };
  readonly "teamPerformance.target": { readonly slot: string };
  readonly "teamPerformance.selected": { readonly slot: string };
  readonly "teamPerformance.place": { readonly position: string; readonly count: number };
  readonly "teamPerformance.draw": { readonly score: string };
  readonly "teamPerformance.lead": { readonly team: string; readonly gap: number };
  readonly "teamPerformance.advantage": { readonly metric: string };
  readonly "teamPerformance.approved": { readonly count: number };
  readonly "teamPerformance.fallback": { readonly position: string };
  readonly "teamPerformance.unmatched": { readonly count: number };
  readonly "teamPerformance.criteria.windowValue": { readonly recent: number };
  readonly "teamPerformance.criteria.eligibilityValue": { readonly minimum: number };
  readonly "teamPerformance.criteria.sourcesValue": {
    readonly approved: number;
    readonly voided: number;
  };
  readonly "teamPerformance.criteria.versions": {
    readonly formula: string;
    readonly normalization: string;
    readonly window: string;
  };
  readonly "teamPerformance.criteria.compactWindow": { readonly recent: number };
  readonly "teamPerformance.criteria.compactEligibility": { readonly minimum: number };
  readonly "teamPerformance.weight": { readonly weight: number };
  readonly "teamPerformance.summary.leader.ahead": { readonly points: string };
  readonly "teamPerformance.summary.coverageValue": {
    readonly scored: string;
    readonly total: string;
  };
  readonly "teamPerformance.summary.coverageAll": { readonly approved: string };
  readonly "teamPerformance.summary.coveragePartial": {
    readonly incomplete: string;
    readonly approved: string;
  };
  readonly "teamPerformance.summary.join": { readonly first: string; readonly second: string };
  readonly "teamPerformance.summary.tiedTeams": { readonly team: string; readonly count: number };
  readonly "teamPerformance.summary.pointsRatio": {
    readonly points: string;
    readonly maximum: string;
  };
  readonly "teamPerformance.summary.defenseRatio": {
    readonly conceded: string;
    readonly shots: string;
  };
  readonly "teamPerformance.table.summary": {
    readonly scored: number;
    readonly incomplete: number;
  };
  readonly "teamPerformance.table.expandRow": { readonly team: string };
  readonly "teamPerformance.table.collapseRow": { readonly team: string };
  readonly "teamPerformance.evidence.contribution": { readonly points: string };
  readonly "teamPerformance.evidence.contributionApprox": { readonly points: string };
  readonly "teamPerformance.evidence.results": {
    readonly points: string;
    readonly maximum: string;
  };
  readonly "teamPerformance.evidence.goalDifference": { readonly perUnit: string };
  readonly "teamPerformance.evidence.recentForm": {
    readonly points: string;
    readonly maximum: string;
    readonly encounters: number;
  };
  readonly "teamPerformance.evidence.offensive": {
    readonly goals: string;
    readonly shots: string;
  };
  readonly "teamPerformance.evidence.defensive": {
    readonly conceded: string;
    readonly shots: string;
  };
  readonly "teamPerformance.evidence.formula": { readonly terms: string; readonly score: string };
  readonly "teamPerformance.evidence.failClosed": { readonly reason: string };
  readonly "teamPerformance.evidence.sample": {
    readonly encounters: number;
    readonly matches: number;
  };
  readonly "teamPerformance.reason.insufficient_sample": {
    readonly count: number;
    readonly minimum: number;
  };
  readonly "teamPerformance.missing": { readonly metrics: string };
  readonly "encounter.slot.label": { readonly slot: number };
  readonly "encounter.slot.clear": { readonly slot: number };
  readonly "encounter.outcome.win": { readonly team: string };
  readonly "encounter.candidates.window": { readonly ranges: string };
  readonly "encounter.candidates.windowRange": { readonly from: string; readonly to: string };
  readonly "encounter.candidates.updated": { readonly time: string };
  readonly "encounter.sync.lastSynced": { readonly time: string };
  readonly "encounter.sync.cooldown": { readonly time: string };
  readonly "encounter.sync.retrying": { readonly time: string };
  readonly "encounter.candidates.notConnected.side": { readonly team: string };
  readonly "encounter.next.pick": { readonly slot: number };
  readonly "encounter.next.wait": { readonly team: string };
  readonly "encounter.next.respond": { readonly team: string };
  readonly "encounter.next.expires": { readonly date: string };
  readonly "encounter.candidate.before": { readonly minutes: number };
  readonly "encounter.candidate.after": { readonly minutes: number };
  readonly "encounter.candidate.proposed": { readonly slot: number };
  readonly "encounter.candidate.reference": { readonly match: string };
  readonly "encounter.selection.changed": { readonly slot: number };
  readonly "encounter.candidate.label": {
    readonly home: string;
    readonly away: string;
    readonly time: string;
  };
  readonly "encounter.candidate.duration": { readonly minutes: number };
  readonly "encounter.candidate.players": { readonly count: number };
  readonly "encounter.candidate.useIn": { readonly slot: number };
  readonly "encounter.candidate.usedIn": { readonly slot: number };
  readonly "encounter.selection.version": { readonly version: number };
  readonly "encounter.selection.round": { readonly round: number };
  readonly "encounter.selection.deadline": { readonly date: string };
  readonly "encounter.selection.dispute.openedBy": { readonly team: string };
  readonly "encounter.selection.flags.provider_data_incomplete": { readonly match: string };
  readonly "encounter.selection.flags.provider_match_disconnected": { readonly match: string };
  readonly "encounter.selection.proposal.label": {
    readonly sequence: number;
    readonly round: number;
  };
  readonly "encounter.selection.proposal.by": { readonly team: string };
  readonly "encounter.selection.slot.score": {
    readonly slot: number;
    readonly home: string;
    readonly homeGoals: number;
    readonly awayGoals: number;
    readonly away: string;
  };
  readonly "encounter.selection.slot.unmatched": { readonly slot: number };
  readonly "encounter.selection.slot.missing": { readonly slot: number };
  readonly "encounter.selection.slot.match": { readonly match: string };
  readonly "encounter.selection.slot.played": { readonly match: string; readonly time: string };
  readonly "encounter.selection.slot.empty": { readonly slot: number };
  readonly "encounter.selection.conflict": { readonly from: number; readonly to: number };
  readonly "encounter.selection.conflictStale": { readonly from: number };
  readonly "encounter.selection.history.selected": { readonly proposal: string };
  readonly "encounter.review.by": { readonly team: string };
  readonly "encounter.review.actionCount": { readonly count: number };
  readonly "encounter.selection.history.winner": { readonly team: string };
  readonly "encounter.administrative.slot.label": { readonly slot: number };
  readonly "encounter.administrative.slot.goals": { readonly team: string };
  readonly "encounter.administrative.badge": { readonly kind: string };
  readonly "encounter.selection.history.acknowledged": { readonly count: number };
  readonly "common.seconds": { readonly seconds: number };
  readonly "legal.sections": { readonly count: number };
  readonly "legal.updated": { readonly date: string };
  readonly "gameData.clubSearch.retryIn": { readonly seconds: number };
  readonly "landing.cup.lost": { readonly score: string };
  readonly "landing.cup.champion": { readonly club: string };
  readonly "landing.cup.finalAgainst": { readonly score: string; readonly opponent: string };
  readonly "landing.cup.won": { readonly score: string };
  readonly "organizations.settings.preview.savedSlugHint": { readonly path: string };
  readonly "organizations.profile.slug.useSuggestion": { readonly slug: string };
  readonly "organizations.profile.logo.alt": { readonly name: string };
  readonly "competitions.setup.step": { readonly step: number; readonly total: number };
  readonly "support.retryAfter": { readonly seconds: number };
  readonly "shell.commandPalette.resultsCount": { readonly count: number };
  readonly "shell.commandPalette.noMatchesDescription": { readonly query: string };
  readonly "onboarding.shell.stepSummary": {
    readonly current: number;
    readonly label: string;
    readonly total: number;
  };
  readonly "player.gameData.setup.steps.summary": {
    readonly current: number;
    readonly label: string;
    readonly total: number;
  };
  readonly "player.gameData.clubs.meta": { readonly id: string };
  readonly "player.gameData.clubs.associatedOn": { readonly date: string };
  readonly "player.competitions.teamLabel": { readonly name: string };
  readonly "invitations.accept.retryIn": { readonly seconds: number };
  readonly "player.invitations.offer": { readonly name: string; readonly role: string };
  readonly "player.invitations.expires": { readonly date: string };
  readonly "player.invitations.confirmAccept": { readonly club: string };
  readonly "player.invitations.confirmDecline": { readonly club: string };
  readonly "player.invitations.detail.ariaLabel": { readonly club: string };
  readonly "player.invitations.detail.acceptNote": { readonly club: string };
  readonly "player.invitations.received.daysAgo": { readonly days: number };
  readonly "player.invitations.received.onDate": { readonly date: string };
  readonly "onboarding.club.search.retry": { readonly seconds: number };
  readonly "onboarding.club.search.loadingStatus": { readonly query: string };
  readonly "onboarding.club.search.empty": { readonly query: string };
  readonly "onboarding.club.search.results": { readonly count: number };
  readonly "onboarding.invitation.retry": { readonly seconds: number };
  readonly "onboarding.review.edit": { readonly label: string };
  readonly "onboarding.review.retry": { readonly seconds: number };
  readonly "player.home.greeting": { readonly name: string };
  readonly "player.home.invitation.title": { readonly team: string };
  readonly "player.home.shortcuts.gameData": { readonly id: string };
  readonly "player.home.respondBy": { readonly time: string };
  readonly "player.home.formSample": { readonly count: number };
  readonly "player.home.firstMatch.title": { readonly club: string };
  readonly "player.home.firstMatch.copy": { readonly id: string };
  readonly "player.home.hero.next.round": {
    readonly competition: string;
    readonly matchday: number;
  };
  readonly "player.home.invitations.pendingCount": { readonly count: number };
  readonly "player.home.updatedAgo": { readonly time: string };
  readonly "picker.open": { readonly label: string };
  readonly "picker.days": { readonly count: number };
  readonly "player.statistics.period.summary": { readonly from: string; readonly to: string };
  readonly "player.matches.period.sample": { readonly total: number; readonly played: number };
  readonly "player.statistics.matchesCount": { readonly count: number };
  readonly "captain.invitations.recipient": { readonly name: string };
  readonly "captain.team.capacity": { readonly used: number; readonly max: number };
  readonly "captain.stats.spotsLeft": { readonly count: number };
  readonly "roster.role.aria": { readonly name: string };
  readonly "roster.role.transferOther": { readonly name: string };
  readonly "roster.role.confirmDescription": {
    readonly name: string;
    readonly role: string;
  };
  readonly "player.statistics.record.hint": { readonly percent: string };
  readonly "player.statistics.assists.hint": { readonly average: string };
  readonly "player.competitionStats.fraction": { readonly made: string; readonly attempts: string };
  readonly "player.competitionStats.total": { readonly value: string };
  readonly "player.competitionStats.matches": { readonly count: number };
  readonly "player.statistics.goals.hint": { readonly average: string };
  readonly "player.statistics.form.winShare": { readonly percent: string };
  readonly "player.statistics.form.winShare.percent": { readonly percent: string };
  readonly "player.statistics.form.wins": { readonly count: number };
  readonly "player.statistics.form.draws": { readonly count: number };
  readonly "player.statistics.form.losses": { readonly count: number };
  readonly "player.statistics.form.unknowns": { readonly count: number };
  readonly "player.statistics.component.points": { readonly points: number };
  readonly "player.statistics.component.confidence": { readonly percent: number };
  readonly "player.statistics.component.weightedMatches": { readonly count: number };
  readonly "player.matches.playedCount": { readonly count: number };
  readonly "player.matches.results.count": { readonly count: number };
  readonly "player.competitions.apply.description": { readonly organizer: string };
  readonly "player.competitions.explore.count": { readonly count: number };
  readonly "player.competitions.explore.card.teams": { readonly count: number };
  readonly "player.competitions.explore.card.teamsOf": {
    readonly count: number;
    readonly max: number;
  };
  readonly "player.competitions.explore.card.organizer": { readonly name: string };
  readonly "player.competitions.explore.card.teamsFull": { readonly count: number };
  readonly "player.competitions.explore.card.startsOn": { readonly date: string };
  readonly "player.competitions.explore.card.endsOn": { readonly date: string };
  readonly "player.competitions.apply.status.pending.description": { readonly team: string };
  readonly "player.competitions.apply.status.approved.description": { readonly team: string };
  readonly "player.competitions.apply.status.rejected.description": { readonly team: string };
  readonly "player.matches.openMatchLabel": {
    readonly home: string;
    readonly homeGoals: number;
    readonly awayGoals: number;
    readonly away: string;
  };
  readonly "player.matches.mvp.named": { readonly name: string };
  readonly "player.matches.appearance.goalsUnit": { readonly count: number };
  readonly "player.matches.appearance.assistsUnit": { readonly count: number };
  readonly "player.matches.record.balanceHint": {
    readonly percent: string;
    readonly total: number;
  };
  readonly "player.matches.record.playedHint": { readonly count: number };
  readonly "player.matches.record.goalsWithShareHint": {
    readonly average: string;
    readonly percent: string;
  };
  readonly "player.matches.record.assistsWithGaHint": {
    readonly average: string;
    readonly ga: string;
  };
  readonly "player.matches.record.ratingTrendHint": {
    readonly delta: string;
    readonly count: number;
  };
  readonly "player.matches.performance.vsLast": { readonly count: number };
  readonly "player.matches.performance.trendAria": {
    readonly status: string;
    readonly delta: string;
    readonly count: number;
  };
  readonly "player.matches.form.win": { readonly score: string; readonly opponent: string };
  readonly "player.matches.form.draw": { readonly score: string; readonly opponent: string };
  readonly "player.matches.form.loss": { readonly score: string; readonly opponent: string };
  readonly "player.matches.form.unknownMatch": {
    readonly home: string;
    readonly score: string;
    readonly away: string;
  };
  readonly "player.matches.contributions.composition": {
    readonly goals: number;
    readonly assists: number;
  };
  readonly "player.matches.contributions.goalsOnly": { readonly count: number };
  readonly "player.matches.contributions.assistsOnly": { readonly count: number };
  readonly "player.matches.contributions.contributedValue": {
    readonly contributed: string;
    readonly played: string;
  };
  readonly "player.matches.contributions.shareValue": { readonly percent: string };
  readonly "player.matches.contributions.contributedTooltip": {
    readonly contributed: string;
    readonly played: string;
    readonly playedCount: number;
  };
  readonly "player.matches.contributions.paceTooltip": { readonly rate: string };
  readonly "player.matches.contributions.shareTooltip": { readonly percent: string };
  readonly "player.matchDetail.highlights.passAccuracy": { readonly percent: string };
  readonly "player.matchDetail.highlights.assists": { readonly count: number };
  readonly "player.matchDetail.highlights.shots": { readonly count: number };
  readonly "player.matchDetail.highlights.tackles": { readonly count: number };
  readonly "player.matchDetail.highlights.rating": { readonly rating: string };
  readonly "player.matchDetail.minutesPlayed": { readonly minutes: number };
  readonly "player.matchDetail.provider": { readonly provider: string };
  readonly "player.matchDetail.duration.seconds": { readonly seconds: number };
  readonly "player.matchDetail.duration.minutes": { readonly minutes: number };
  readonly "player.matchDetail.duration.minutesSeconds": {
    readonly minutes: number;
    readonly seconds: number;
  };
  readonly "player.matchDetail.rosters.registered": { readonly count: number };
  readonly "player.matchDetail.rosters.playerCount": { readonly count: number };
  readonly "activity.personal.today": { readonly time: string };
  readonly "activity.personal.tomorrow": { readonly time: string };
  readonly "activity.personal.deadline": { readonly date: string; readonly time: string };
  readonly "activity.personal.updated": { readonly time: string };
  readonly "org.home.activity.team": { readonly time: string };
  readonly "org.home.activity.competition": { readonly status: string; readonly time: string };
  readonly "activity.recent.more": { readonly count: number };
  readonly "org.home.actions.menu": { readonly name: string };
  readonly "competition.teamStats.teams": { readonly count: number };
  readonly "competition.teamStats.record": { readonly matches: number; readonly minutes: string };
  readonly "competition.teamStats.summary.updated": { readonly date: string };
  readonly "competition.teamStats.table.label": { readonly view: string };
  readonly "connection.lastRead": { readonly time: string };
  readonly "standings.table.updated": { readonly time: string };
  readonly "standings.table.formula": { readonly version: string };
  readonly "standings.sanction.deducted": { readonly points: string };
  readonly "standings.sanction.deducted.title": { readonly points: string };
  readonly "standings.summary.points": { readonly points: string };
  readonly "standings.summary.leader.ahead": { readonly points: string };
  readonly "standings.summary.perMatch": { readonly rate: string };
  readonly "standings.summary.tiedTeams": { readonly team: string; readonly count: number };
  readonly "standings.summary.join": { readonly first: string; readonly second: string };
  readonly "standings.summary.counts": { readonly teams: number; readonly results: number };
  readonly "standings.detail.team": { readonly team: string };
  readonly "standings.summary.gap": { readonly points: number };
  readonly "standings.playoffCut": { readonly count: number };
  readonly "standings.groupCut": { readonly count: number };
  readonly "standings.group.title": { readonly label: string };
  readonly "standings.swiss.round": { readonly current: number; readonly total: number };
  readonly "standings.swiss.completed": { readonly completed: number; readonly total: number };
  readonly "standings.swiss.byes": { readonly count: number };
  readonly "fixture.timeZone": { readonly zone: string };
  readonly "fixture.round.matchday": { readonly number: number };
  readonly "fixture.round.number": { readonly number: number };
  readonly "fixture.side.winner.semifinal": { readonly order: number };
  readonly "fixture.side.winner.quarterfinal": { readonly order: number };
  readonly "fixture.side.winner.roundOf16": { readonly order: number };
  readonly "fixture.side.winner.matchday": { readonly number: number; readonly order: number };
  readonly "fixture.side.winner.round": { readonly number: number; readonly order: number };
  readonly "fixture.side.groupRank": { readonly place: string; readonly group: string };
  readonly "fixture.side.stageRank": { readonly place: string; readonly stage: string };
  readonly "fixture.slots": { readonly count: number };
  readonly "fixture.group": { readonly group: string };
  readonly "fixture.open": { readonly home: string; readonly away: string };
  readonly "fixture.openAt": {
    readonly home: string;
    readonly away: string;
    readonly date: string;
  };
  readonly "fixture.filters.roundOption": { readonly stage: string; readonly round: string };
  readonly "fixture.encounters": { readonly count: number };
  readonly "fixture.summary": { readonly count: number; readonly dates: number };
  readonly "fixture.month.activeDates": { readonly count: number };
  readonly "fixture.month.day": { readonly date: string; readonly count: number };
  readonly "fixture.month.more": { readonly count: number };
  readonly "fixture.month.goTo": { readonly month: string };
  readonly "fixture.rounds.count": { readonly count: number };
  readonly "fixture.rounds.scroll": { readonly stage: string };
  readonly "fixture.round.pending": { readonly number: number };
  readonly "fixture.round.expected": { readonly date: string };
  readonly "fixture.bye": { readonly team: string };
  readonly "fixture.swiss.progress": { readonly paired: number; readonly total: number };
  readonly "fixture.swiss.withdrawn": { readonly teams: string };
  readonly "fixture.generate.description.league": { readonly count: number };
  readonly "fixture.generate.description.knockout": { readonly count: number };
  readonly "fixture.generate.description.groups-knockout": { readonly count: number };
  readonly "fixture.generate.description.league-playoffs": { readonly count: number };
  readonly "fixture.generate.description.swiss": { readonly count: number };
  readonly "fixture.generate.groupCountHint": { readonly max: number };
  readonly "fixture.generate.groupCountInvalid": { readonly max: number };
  readonly "fixture.generate.needTeams": { readonly count: number };
  readonly "fixture.generate.qualifiersHint": { readonly max: number };
  readonly "fixture.generate.qualifiersInvalid": { readonly max: number };
  readonly "fixture.generate.playoffTeamsHint": { readonly max: number };
  readonly "fixture.generate.playoffTeamsInvalid": { readonly max: number };
  readonly "fixture.preview.summary": {
    readonly rounds: number;
    readonly encounters: number;
    readonly first: string;
    readonly last: string;
  };
  readonly "fixture.rounds.position": { readonly round: string; readonly total: number };
  readonly "fixture.rounds.open": { readonly round: string };
  readonly "fixture.rounds.short": { readonly number: number };
  readonly "fixture.perEncounter": { readonly count: number };
  readonly "fixture.actions.for": { readonly home: string; readonly away: string };
  readonly "fixture.edit.description": { readonly home: string; readonly away: string };
  readonly "fixture.generate.roundsHint": { readonly recommended: number; readonly max: number };
  readonly "fixture.generate.roundsInvalid": { readonly max: number };
  readonly "fixture.close.title": { readonly number: number };
  readonly "fixture.close.done": { readonly number: number };
  readonly "fixture.withdraw.done": { readonly team: string };
  readonly "fixture.tie.pending": { readonly place: string; readonly teams: string };
  readonly "fixture.tie.decided": { readonly place: string; readonly team: string };
  readonly "fixture.tie.dialogTitle": { readonly place: string };
  readonly "fixture.tie.encounter": { readonly round: string; readonly number: string };
  readonly "fixture.tie.done": { readonly team: string };
  readonly "fixture.side.pendingTie": { readonly place: string };
  readonly "settings.lengthRule": { readonly min: number; readonly max: number };
  readonly "settings.emailCurrent": { readonly email: string };
  readonly "settings.emailSent": { readonly email: string };
  readonly "settings.lastActivity": { readonly lastActive: string };
  readonly "settings.confirmSession": { readonly device: string };
  readonly "settings.confirmOtherSessions": { readonly count: number };
  readonly "settings.sessionClosed": { readonly device: string };
  readonly "encounter.detail.changes": { readonly count: number };
  readonly "encounter.hero.officialMeta": { readonly outcome: string };
  readonly "encounter.hero.officialAggregate": { readonly outcome: string };
  readonly "encounter.hero.seriesAggregate": { readonly count: number };
  readonly "encounter.hero.seriesUnknown": { readonly count: number };
  readonly "encounter.hero.seriesIndependent": { readonly count: number };
  readonly "encounter.overview.officialSubtitle": {
    readonly proposal: string;
    readonly basis: string;
  };
  readonly "encounter.overview.quickSummary": {
    readonly candidates: number;
    readonly requests: number;
    readonly actions: number;
  };
  readonly "encounter.overview.pendingDescription": { readonly tab: string };
  readonly "encounter.overview.scheduleAlert": { readonly count: number };
  readonly "encounter.candidate.officialIn": { readonly slot: number };
  readonly "settings.sessionRevokeLabel": { readonly device: string };
  readonly "settings.deviceOn": { readonly client: string; readonly os: string };
  readonly "settings.deleteBlockerOrganizer": { readonly organization: string };
  readonly "settings.deleteBlockerCaptain": { readonly team: string; readonly competition: string };
  readonly "settings.deleteGraceTitle": { readonly days: number };
  readonly "settings.deleteScheduled": { readonly date: string };
  readonly "settings.deleteConfirmDescription": { readonly date: string };
  readonly "accountDeletion.title": { readonly date: string };
  readonly "emailVerification.notice.body": { readonly email: string };
  readonly "portal.header.teams": { readonly count: number };
  readonly "portal.header.timeZone": { readonly zone: string };
  readonly "portal.header.champion": { readonly team: string };
  readonly "portal.header.progress": { readonly official: number; readonly total: number };
  readonly "portal.header.progressCompleted": { readonly official: number; readonly total: number };
  readonly "portal.meta.description": { readonly name: string };
  readonly "portal.cover.podium.record": {
    readonly wins: number;
    readonly draws: number;
    readonly losses: number;
  };
  readonly "portal.rankings.teamLeader": { readonly position: number };
  readonly "portal.rankings.ahead": { readonly value: string; readonly player: string };
  readonly "portal.rankings.sameValue": { readonly player: string };
  readonly "portal.cover.viewRound": { readonly round: number };
  readonly "portal.cover.matchesPlayed": { readonly count: number };
  readonly "portal.cover.tournamentTime": { readonly city: string };
  readonly "portal.cover.viewerTime": { readonly city: string };
  readonly "portal.cover.standingsGap": { readonly count: number };
  readonly "portal.calendar.empty.teams": { readonly count: number };
  readonly "portal.calendar.jump": { readonly round: string; readonly match: string };
  readonly "portal.calendar.roundRange": { readonly first: number; readonly last: number };
  readonly "portal.calendar.round": { readonly round: number };
  readonly "portal.calendar.roundShort": { readonly round: number };
  readonly "portal.calendar.filteredEmpty.teamTitle": {
    readonly round: number | "";
    readonly status: string;
  };
  readonly "portal.calendar.filteredEmpty.teamDescription": {
    readonly team: string;
    readonly count: number;
  };
  readonly "portal.calendar.filteredEmpty.teamAction": {
    readonly team: string;
    readonly count: number;
  };
  readonly "portal.calendar.summary": { readonly shown: number; readonly total: number };
  readonly "portal.calendar.roundSummary": { readonly official: number; readonly total: number };
  readonly "portal.calendar.groupOfficial": { readonly official: number; readonly total: number };
  readonly "portal.encounter.label": { readonly home: string; readonly away: string };
  readonly "portal.encounter.matchShort": { readonly number: number };
  readonly "portal.encounter.score": { readonly score: string };
  readonly "portal.bracket.openTie": {
    readonly round: number;
    readonly order: number;
    readonly home: string;
    readonly away: string;
  };
  readonly "portal.bracket.jump": { readonly round: number };
  readonly "portal.bracket.locate": { readonly label: string };
  readonly "portal.bracket.back": { readonly team: string };
  readonly "portal.bracket.follow": { readonly team: string };
  readonly "portal.bracket.returnToTie": { readonly round: number; readonly order: number };
  readonly "portal.bracket.homeWon": { readonly home: string; readonly away: string };
  readonly "portal.bracket.awayWon": { readonly home: string; readonly away: string };
  readonly "portal.bracket.kickoff": { readonly date: string; readonly city: string };
  readonly "portal.bracket.round": { readonly round: number };
  readonly "portal.bracket.encounter": { readonly order: number };
  readonly "portal.bracket.side.winner": { readonly round: number; readonly order: number };
  readonly "portal.bracket.side.winnerShort": { readonly order: number };
  readonly "portal.bracket.side.groupRank": { readonly group: string; readonly rank: number };
  readonly "portal.bracket.side.stageRank": { readonly rank: number };
  readonly "portal.team.position": { readonly position: number; readonly table: string };
  readonly "portal.teams.position": { readonly position: number };
  readonly "portal.resultShare.limited": { readonly seconds: number | undefined };
  readonly "portal.roundShare.zipWaiting": { readonly seconds: number };
  readonly "portal.standingsShare.zipLimited": { readonly seconds: number | undefined };
  readonly "portal.standingsShare.zipDetails": { readonly count: number; readonly format: string };
  readonly "portal.standingsShare.page": { readonly page: number; readonly total: number };
  readonly "portal.standings.shareGroup": { readonly group: string };
  readonly "portal.standings.deducted": { readonly count: number };
  readonly "portal.standings.deducted.label": { readonly count: number };
  readonly "portal.header.organizationLink": { readonly name: string };
  readonly "portal.organization.meta.description": { readonly name: string };
  readonly "portal.organization.calendar": { readonly name: string };
  readonly "portal.organization.otherStatuses": { readonly count: number };
  readonly "portal.organization.competitionCount": { readonly count: number };
  readonly "portal.organization.showAll": { readonly count: number };
  readonly "portal.team.calendar": { readonly team: string };
  readonly "portal.team.meta.description": { readonly team: string; readonly competition: string };
  readonly "portal.confirmedTeams": { readonly count: number };
  readonly "portal.rules.pointValue": { readonly points: string; readonly count: number };
  readonly "portal.rules.matchesPerTie": { readonly count: number };
  readonly "portal.rules.teams.range": { readonly min: number; readonly max: number };
  readonly "portal.rules.teams.min": { readonly min: number };
  readonly "portal.rules.roster.value": { readonly count: number };
  readonly "portal.rules.rescheduling.limited": { readonly count: number; readonly hours: number };
  readonly "portal.rules.rescheduling.unlimited": { readonly hours: number };
  readonly "competition.teams.kpi.partialScope": { readonly count: number };
  readonly "competition.teams.registered": { readonly count: number };
  readonly "competition.teams.players": { readonly count: number };
  readonly "competition.teams.detail.stat.spotsLeft": { readonly count: number };
  readonly "competition.teams.detail.stat.captaincyMany": { readonly count: number };
  readonly "competition.teams.detail.rosterHeading": { readonly count: number };
  readonly "organizations.members.invitations.uses": {
    readonly used: number;
    readonly max: number;
  };
  readonly "organizations.members.invitations.usesUnlimited": { readonly used: number };
  readonly "organizations.members.invitations.noMatches": { readonly status: string };
  readonly "organizations.members.inviteCreated": { readonly reference: string };
  readonly "organizations.members.invitations.reference": { readonly reference: string };
  readonly "organizations.members.invitations.revokeFor": {
    readonly recipient: string;
    readonly reference: string;
  };
  readonly "organizations.members.invitations.revokeEmail": {
    readonly email: string;
    readonly reference: string;
  };
  readonly "organizations.members.invitations.revokeLink": { readonly reference: string };
  readonly "org.competitions.capacity.ratio": {
    readonly approved: string;
    readonly max: string;
  };
  readonly "billing.usage.remaining": { readonly count: number };
}

export type ParameterizedMessageKey = keyof MessageParamsByKey;
export type ParameterlessMessageKey = Exclude<MessageKey, ParameterizedMessageKey>;

type CatalogImporters = Readonly<Record<Locale, () => Promise<Catalog>>>;

export interface CatalogStore {
  get(locale: Locale): Catalog | undefined;
  load(locale: Locale): Promise<Catalog>;
}

/**
 * Caches loaded catalogs and dedupes concurrent loads. A failed load is forgotten so the next
 * call (a retry or a later `setLocale`) imports again instead of replaying the rejection.
 */
export function createCatalogStore(importers: CatalogImporters): CatalogStore {
  const loaded: Partial<Record<Locale, Catalog>> = {};
  const inflight: Partial<Record<Locale, Promise<Catalog>>> = {};
  return {
    get: (locale) => loaded[locale],
    load(locale) {
      const cached = loaded[locale];
      if (cached) return Promise.resolve(cached);
      const pending = inflight[locale];
      if (pending) return pending;
      const next = importers[locale]().then(
        (catalog) => {
          loaded[locale] = catalog;
          delete inflight[locale];
          return catalog;
        },
        (error: unknown) => {
          delete inflight[locale];
          throw error;
        },
      );
      inflight[locale] = next;
      return next;
    },
  };
}

const catalogStore = createCatalogStore({
  es: () => import("./catalog.es.ts").then((module) => module.es),
  en: () => import("./catalog.en.ts").then((module) => module.en),
});

export function getLoadedCatalog(locale: Locale): Catalog | undefined {
  return catalogStore.get(locale);
}

export function loadCatalog(locale: Locale): Promise<Catalog> {
  return catalogStore.load(locale);
}
