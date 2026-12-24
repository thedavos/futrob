import type {
  ExternalReference,
  ProviderMatch,
  ProviderMatchRepository,
  GameDataProviderKey,
} from "@futrob/game-data";
import { externalReferenceKey } from "@futrob/game-data";
import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import type { Pool } from "pg";
import { z } from "zod";
import { parseJsonColumn, type PgJsonInput } from "@/adapters/persistence/parse-json-column.ts";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { inBatches, uniqueInKeyOrder } from "@/adapters/persistence/write-batches.ts";

const providerPlayerSchema = z.object({
  externalPlayerId: z.string(),
  displayName: z.string(),
  externalClubId: z.string(),
  position: z.string().nullable(),
  minutesPlayed: z.number().nullable(),
  goals: z.number().nullable(),
  assists: z.number().nullable(),
  shots: z.number().nullable(),
  passAttempts: z.number().nullable(),
  passesMade: z.number().nullable(),
  tackleAttempts: z.number().nullable(),
  tacklesMade: z.number().nullable(),
  saves: z.number().nullable(),
  yellowCards: z.number().nullable(),
  redCards: z.number().nullable(),
  isMvp: z.boolean().nullable(),
  rating: z.number().nullable(),
});

const providerMatchRowSchema = z.object({
  id: pgTextSchema,
  provider_key: gameDataProviderKeyQuerySchema,
  external_match_id: pgTextSchema,
  game_edition: pgTextSchema,
  platform: pgTextSchema,
  mode: pgTextSchema,
  occurred_at: pgTimestampSchema,
  home_external_club_id: pgTextSchema,
  home_name: pgTextSchema,
  home_goals: z.coerce.number(),
  away_external_club_id: pgTextSchema,
  away_name: pgTextSchema,
  away_goals: z.coerce.number(),
  players: z.custom<PgJsonInput>((value) => value !== undefined),
  metadata: z.custom<PgJsonInput>((value) => value !== undefined),
});

const providerMatchMetadataSchema = z.object({
  durationSeconds: z.number().nullable(),
  wasDisconnected: z.boolean(),
  winnerByForfeit: z.boolean(),
  completeness: z.enum(["complete", "partial", "unknown"]),
});

export class PostgresProviderMatchRepository implements ProviderMatchRepository {
  constructor(private readonly pool: Pool) {}

  async upsertMany(matches: readonly ProviderMatch[]): Promise<void> {
    const unique = uniqueInKeyOrder(
      matches,
      (match) => externalReferenceKey(providerReference(match)),
      "last",
    );
    for (const batch of inBatches(unique)) {
      await getPgExecutor(this.pool).query(
        `INSERT INTO provider_matches (
           id, provider_key, external_match_id, game_edition, platform, mode, occurred_at,
           home_external_club_id, home_name, home_goals,
           away_external_club_id, away_name, away_goals,
           players, metadata
         )
         SELECT id, provider_key, external_match_id, game_edition, platform, mode, occurred_at,
                home_external_club_id, home_name, home_goals,
                away_external_club_id, away_name, away_goals,
                players::jsonb, metadata::jsonb
         FROM UNNEST(
           $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
           $7::timestamptz[], $8::text[], $9::text[], $10::int[], $11::text[], $12::text[],
           $13::int[], $14::text[], $15::text[]
         ) AS input(
           id, provider_key, external_match_id, game_edition, platform, mode, occurred_at,
           home_external_club_id, home_name, home_goals,
           away_external_club_id, away_name, away_goals,
           players, metadata
         )
         ON CONFLICT (provider_key, external_match_id) DO UPDATE SET
           id = EXCLUDED.id,
           game_edition = EXCLUDED.game_edition,
           platform = EXCLUDED.platform,
           mode = EXCLUDED.mode,
           occurred_at = EXCLUDED.occurred_at,
           home_external_club_id = EXCLUDED.home_external_club_id,
           home_name = EXCLUDED.home_name,
           home_goals = EXCLUDED.home_goals,
           away_external_club_id = EXCLUDED.away_external_club_id,
           away_name = EXCLUDED.away_name,
           away_goals = EXCLUDED.away_goals,
           players = EXCLUDED.players,
           metadata = EXCLUDED.metadata`,
        [
          batch.map((match) => match.id),
          batch.map((match) => match.provider.key),
          batch.map((match) => match.provider.externalMatchId),
          batch.map((match) => match.game.edition),
          batch.map((match) => match.game.platform),
          batch.map((match) => match.game.mode),
          batch.map((match) => match.occurredAt.toISOString()),
          batch.map((match) => match.home.externalClubId),
          batch.map((match) => match.home.name),
          batch.map((match) => match.home.goals),
          batch.map((match) => match.away.externalClubId),
          batch.map((match) => match.away.name),
          batch.map((match) => match.away.goals),
          batch.map((match) => JSON.stringify(match.players)),
          batch.map((match) => JSON.stringify(match.metadata)),
        ],
      );
    }
  }

  async findByExternalId(input: {
    readonly providerKey: GameDataProviderKey;
    readonly externalMatchId: string;
  }): Promise<ProviderMatch | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, provider_key, external_match_id, game_edition, platform, mode, occurred_at,
              home_external_club_id, home_name, home_goals,
              away_external_club_id, away_name, away_goals,
              players, metadata
       FROM provider_matches
       WHERE provider_key = $1 AND external_match_id = $2`,
      [input.providerKey, input.externalMatchId],
    );
    const row = result.rows[0];
    return row ? rehydrateMatch(providerMatchRowSchema.parse(row)) : null;
  }

  async listBetweenClubs(input: {
    readonly providerKey: GameDataProviderKey;
    readonly homeExternalClubId: string;
    readonly awayExternalClubId: string;
    readonly from: Date;
    readonly to: Date;
  }): Promise<ProviderMatch[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, provider_key, external_match_id, game_edition, platform, mode, occurred_at,
              home_external_club_id, home_name, home_goals,
              away_external_club_id, away_name, away_goals,
              players, metadata
       FROM provider_matches
       WHERE provider_key = $1
         AND occurred_at >= $2
         AND occurred_at <= $3
         AND (
           (home_external_club_id = $4 AND away_external_club_id = $5)
           OR (home_external_club_id = $5 AND away_external_club_id = $4)
         )
       ORDER BY occurred_at ASC, provider_key ASC, external_match_id ASC`,
      [
        input.providerKey,
        input.from.toISOString(),
        input.to.toISOString(),
        input.homeExternalClubId,
        input.awayExternalClubId,
      ],
    );
    return result.rows.map((row) => rehydrateMatch(providerMatchRowSchema.parse(row)));
  }
}

function providerReference(match: ProviderMatch): ExternalReference {
  return { providerKey: match.provider.key, externalId: match.provider.externalMatchId };
}

function rehydrateMatch(row: z.infer<typeof providerMatchRowSchema>): ProviderMatch {
  return {
    id: row.id,
    provider: {
      key: row.provider_key,
      externalMatchId: row.external_match_id,
    },
    game: {
      edition: row.game_edition,
      platform: row.platform,
      mode: row.mode,
    },
    occurredAt: row.occurred_at,
    home: {
      externalClubId: row.home_external_club_id,
      name: row.home_name,
      goals: row.home_goals,
      imageUrl: null,
    },
    away: {
      externalClubId: row.away_external_club_id,
      name: row.away_name,
      goals: row.away_goals,
      imageUrl: null,
    },
    players: parseJsonColumn(z.array(providerPlayerSchema), row.players),
    metadata: parseJsonColumn(providerMatchMetadataSchema, row.metadata),
  };
}
