import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import {
  createIsolatedSchema,
  insertTenant,
  MIGRATIONS_DIRECTORY,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("0092-0094 upgrade of player contributions", () => {
  let isolated: IsolatedSchema | undefined;
  let directory: string | undefined;

  afterAll(async () => {
    await isolated?.drop();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it("keeps existing rows as provider ones and lets a matched row lose its game account", async () => {
    isolated = await createIsolatedSchema(databaseUrl!, "manual_contributions_upgrade");
    const { pool } = isolated;
    directory = await mkdtemp(resolve(tmpdir(), "futrob-483-premanual-"));
    for (const file of await readdir(MIGRATIONS_DIRECTORY)) {
      if (file.endsWith(".sql") && Number.parseInt(file.slice(0, 4), 10) <= 91) {
        await copyFile(resolve(MIGRATIONS_DIRECTORY, file), resolve(directory, file));
      }
    }
    await migrateIsolatedSchema(pool, directory);
    const client = await pool.connect();
    try {
      await insertTenant(client, "org-1", "comp-1");
    } finally {
      client.release();
    }
    await pool.query(
      `INSERT INTO player_profiles (id, actor_id, created_at)
       VALUES ('profile-1', 'tenant-organizer', NOW())`,
    );
    await pool.query(
      `INSERT INTO player_game_accounts (id, player_profile_id, identifier,
         normalized_identifier, platform, game_edition, created_at)
       VALUES ('account-1', 'profile-1', 'Striker', 'striker', 'playstation', 'fc26', NOW())`,
    );
    await pool.query(
      `INSERT INTO official_results (id, encounter_id, organization_id, competition_id, revision,
         status, slots, approved_at, approved_by)
       VALUES ('result-1', 'enc-1', 'org-1', 'comp-1', 1, 'approved', '[]', NOW(),
         'tenant-organizer')`,
    );
    await pool.query(
      `INSERT INTO player_match_contributions (id, official_result_id, revision, encounter_id,
         competition_id, organization_id, official_slot, player_profile_id, game_account_id,
         correlation_status, external_player_id, display_name, external_club_id, platform,
         game_edition, goals)
       VALUES ('contribution-1', 'result-1', 1, 'enc-1', 'comp-1', 'org-1', 1, 'profile-1',
         'account-1', 'matched', 'ea-1', 'Striker', 'club-1', 'common-gen5', 'fc26', 2)`,
    );
    const deleteAccount = () =>
      pool.query("DELETE FROM player_game_accounts WHERE id = 'account-1'");
    // What 0023 enforced and 0067 could not satisfy.
    await expect(deleteAccount()).rejects.toMatchObject({ code: "23514" });

    const upgraded = await migrateIsolatedSchema(pool);

    expect(upgraded.applied.slice(0, 3)).toEqual([
      "0092_manual_match_captures.sql",
      "0093_manual_player_contributions.sql",
      "0094_validate_manual_player_contributions.sql",
    ]);
    await deleteAccount();
    const { rows } = await pool.query(
      "SELECT source, player_profile_id, game_account_id, goals FROM player_match_contributions",
    );
    expect(rows).toEqual([
      { source: "provider", player_profile_id: "profile-1", game_account_id: null, goals: 2 },
    ]);
    await expect(
      pool.query("UPDATE player_match_contributions SET player_profile_id = NULL"),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
