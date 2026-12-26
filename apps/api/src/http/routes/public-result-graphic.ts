import { createHash } from "node:crypto";
import {
  STANDINGS_GRAPHIC_PAGE_SIZE,
  getPublicResultResponseSchema,
  getPublicFixtureResponseSchema,
  type GetPublicResultGraphicQuery,
} from "@futrob/api-contracts";
import {
  asPublicCompetitionKey,
  type PublicCompetition,
  type PublicResult,
  type PublicFixture,
  type PublicStandingTable,
} from "@futrob/public-portal";
import { ok, err } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import type { PublicPortalModule } from "@/di/public-portal.module.ts";
import { logCorrelatedInfo, logCorrelatedError } from "@/context/request-correlation.ts";
import { failureToHttp } from "@/http/errors.ts";

type Address = { organizationSlug: string; competitionKey: string; resultRef: string };

export async function readPublicResult(
  portal: PublicPortalModule,
  webBaseUrl: string,
  params: Address,
) {
  const read = await portal.getResult.execute({
    key: asPublicCompetitionKey(params.organizationSlug, params.competitionKey),
    resultRef: params.resultRef,
  });
  if (!read.isOk()) return err(read.error);
  const result = versionedResult(read.value, params, webBaseUrl, portal.graphics.template);
  return ok(getPublicResultResponseSchema.parse({ result }));
}

function versionedResult(
  detail: PublicResult,
  params: Omit<Address, "resultRef">,
  webBaseUrl: string,
  template: string,
) {
  const {
    ref,
    revision,
    competitionName,
    stageKind,
    roundNumber,
    home,
    away,
    score,
    resultOrigin,
  } = detail;
  const url = `${webBaseUrl}/${encodeURIComponent(params.organizationSlug)}/${encodeURIComponent(params.competitionKey)}/results/${ref}`;
  const result = {
    ref,
    url,
    competitionName,
    stageKind,
    roundNumber,
    home,
    away,
    score,
    resultOrigin,
  };
  const version = createHash("sha256")
    .update(JSON.stringify([template, revision, result]))
    .digest("hex");
  return { ...result, version };
}

type FixtureAddress = Omit<Address, "resultRef"> & { fixtureRef: string };
export async function readPublicFixture(
  deps: AppDeps,
  webBaseUrl: string,
  params: FixtureAddress,
  portal = deps.modules.publicPortal,
) {
  if (!deps.resultGraphicsEnabled)
    return err({ code: "public_portal.competition_not_found" } as const);
  const read = await portal.getFixture.execute({
    key: asPublicCompetitionKey(params.organizationSlug, params.competitionKey),
    fixtureRef: params.fixtureRef,
  });
  if (read.isErr()) return err(read.error);
  const fixture = versionedFixture(read.value, params, webBaseUrl, portal.graphics.template);
  return ok(getPublicFixtureResponseSchema.parse({ fixture }));
}

function versionedFixture(
  detail: PublicFixture,
  params: Omit<Address, "resultRef">,
  webBaseUrl: string,
  template: string,
) {
  const { ref, competitionName, stageKind, roundNumber, scheduledStartAt, timeZone, home, away } =
    detail;
  const url = `${webBaseUrl}/${encodeURIComponent(params.organizationSlug)}/${encodeURIComponent(params.competitionKey)}/calendar`;
  const fixture = {
    ref,
    competitionName,
    stageKind,
    roundNumber,
    scheduledStartAt: scheduledStartAt.toISOString(),
    timeZone,
    home,
    away,
    url,
  };
  const version = createHash("sha256")
    .update(JSON.stringify(["fixture-v2", template, fixture]))
    .digest("hex");
  return { ...fixture, version };
}

export function roundGraphicVersions(
  details: readonly (PublicFixture | PublicResult)[] | undefined,
  params: Omit<Address, "resultRef">,
  webBaseUrl: string,
  template: string,
) {
  if (!details) return undefined;
  return Object.fromEntries(
    details.map((detail) => {
      const { ref, version } =
        "score" in detail
          ? versionedResult(detail, params, webBaseUrl, template)
          : versionedFixture(detail, params, webBaseUrl, template);
      return [ref, version];
    }),
  );
}

type ChampionAddress = Omit<Address, "resultRef"> & { championRef: string };

export function championGraphic(
  share: PublicCompetition["championShare"],
  competitionName: string,
  params: Omit<Address, "resultRef">,
  base: string,
  template: string,
) {
  if (!share) return undefined;
  const url = `${base}/${encodeURIComponent(params.organizationSlug)}/${encodeURIComponent(params.competitionKey)}`;
  const { ref, revision, name, crestUrl } = share;
  const data = { ref, url, competitionName, champion: { name, crestUrl } };
  const version = createHash("sha256")
    .update(JSON.stringify(["champion-v1", template, data, revision]))
    .digest("hex");
  return { ...data, version };
}

type StandingsAddress = Omit<Address, "resultRef"> & { tableRef: string };

export function standingGraphic(
  table: PublicStandingTable,
  updatedAt: Date | null,
  params: Omit<Address, "resultRef">,
  base: string,
  template: string,
  includeCrests = false,
) {
  if (!table.share || !updatedAt) return undefined;
  const { ref, competitionName } = table.share;
  const url = `${base}/${encodeURIComponent(params.organizationSlug)}/${encodeURIComponent(params.competitionKey)}/standings#table-${ref}`;
  // A change anywhere in the ordering invalidates every page together.
  const source = createHash("sha256")
    .update(
      JSON.stringify([
        "standings-v2",
        template,
        table,
        updatedAt,
        url,
        STANDINGS_GRAPHIC_PAGE_SIZE,
      ]),
    )
    .digest("hex");
  const versions = Array.from(
    { length: Math.ceil(table.rows.length / STANDINGS_GRAPHIC_PAGE_SIZE) },
    (_, index) =>
      createHash("sha256")
        .update(source + "/" + index)
        .digest("hex"),
  );
  return {
    ref,
    competitionName,
    url,
    versions,
    crestUrls: includeCrests ? table.share.crestUrls : undefined,
  };
}

async function standingsPage(
  portal: PublicPortalModule,
  base: string,
  params: StandingsAddress,
  version: string,
) {
  const read = await portal.getStandings.execute({
    key: asPublicCompetitionKey(params.organizationSlug, params.competitionKey),
    graphics: true,
  });
  if (!read.isOk() || !read.value.updatedAt) return null;
  const table = read.value.tables.find((t) => t.share?.ref === params.tableRef);
  if (!table?.share) return null;
  const { crestUrls } = table.share;
  const graphic = standingGraphic(
    table,
    read.value.updatedAt,
    params,
    base,
    portal.graphics.template,
  );
  if (!graphic) return null;
  const page = graphic.versions.indexOf(version);
  if (page < 0) return null;
  const start = page * STANDINGS_GRAPHIC_PAGE_SIZE;
  return {
    version,
    competitionName: graphic.competitionName,
    url: graphic.url,
    updatedAt: read.value.updatedAt.toISOString(),
    stageKind: table.stageKind,
    groupLabel: table.groupLabel,
    page: page + 1,
    pages: graphic.versions.length,
    rows: table.rows
      .slice(start, start + STANDINGS_GRAPHIC_PAGE_SIZE)
      .map(
        (
          {
            position,
            teamName,
            played,
            goalDifference,
            points,
            pointsDeducted,
            withdrawn,
            buchholz,
          },
          index,
        ) => ({
          crestUrl: crestUrls[start + index] ?? null,
          position,
          teamName,
          played,
          goalDifference,
          points,
          pointsDeducted,
          withdrawn: withdrawn ?? false,
          buchholz: buchholz ?? null,
        }),
      ),
  };
}

const unavailable = () => failureToHttp({ code: "public_portal.competition_not_found" }, 404);
const busy = () => failureToHttp({ code: "api.rate_limited", retryAfterSeconds: 1 }, 429);

export async function resultGraphicResponse(
  deps: AppDeps,
  webBaseUrl: string,
  params: Address | FixtureAddress | StandingsAddress | ChampionAddress,
  query: GetPublicResultGraphicQuery,
  signal: AbortSignal,
) {
  const { publicPortal } = deps.modules;
  const portal = { ...publicPortal, ...publicPortal.versionReads };
  if (!deps.resultGraphicsEnabled) return unavailable();
  if (!portal.graphics.admit()) return busy();
  const current = async () => {
    if ("championRef" in params) {
      const read = await portal.getCompetition.execute({
        key: asPublicCompetitionKey(params.organizationSlug, params.competitionKey),
        includeChampion: true,
        graphics: true,
      });
      if (!read.isOk()) return null;
      const image = championGraphic(
        read.value.championShare,
        read.value.name,
        params,
        webBaseUrl,
        portal.graphics.template,
      );
      return image?.ref === params.championRef && image.version === query.v ? image : null;
    }
    if ("tableRef" in params) return standingsPage(portal, webBaseUrl, params, query.v);
    if ("fixtureRef" in params) {
      const read = await readPublicFixture(deps, webBaseUrl, params, portal);
      return read.isOk() && read.value.fixture.version === query.v ? read.value.fixture : null;
    }
    const read = await readPublicResult(portal, webBaseUrl, params);
    return read.isOk() && read.value.result.version === query.v ? read.value.result : null;
  };
  const result = await current();
  if (!result || signal.aborted) return unavailable();
  const { locale, format } = query;
  const input = { result, locale, format };
  const started = performance.now();
  let image;
  try {
    image = await portal.graphics.get(input);
  } catch {
    logCorrelatedError("public_portal.graphic_failed", { format, locale });
    return failureToHttp({ code: "api.unexpected_error" }, 503);
  }
  if (!image) return busy();
  // Recheck the same anonymous gate after any wait, including joined work and cache hits.
  if (signal.aborted) return unavailable();
  if (!(await current())) {
    portal.graphics.discard(input);
    return unavailable();
  }
  logCorrelatedInfo("public_portal.graphic", {
    format,
    locale,
    cache: image.cache,
    elapsedMs: Math.round(performance.now() - started),
    fallback: image.fallback,
    bytes: image.png.byteLength,
  });
  return new Response(new Uint8Array(image.png), {
    headers: {
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-length": String(image.png.byteLength),
    },
  });
}
