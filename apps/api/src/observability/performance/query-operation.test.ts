import { describe, expect, it } from "vite-plus/test";
import { queryOperationName } from "./query-operation.ts";

describe("queryOperationName", () => {
  it.each([
    ["SELECT id FROM official_results WHERE id = $1", "select official_results"],
    ["SELECT * FROM jsonb_array_elements($1) AS e JOIN teams ON true", "select teams"],
    ["WITH recent AS (SELECT id FROM competitions) SELECT * FROM recent", "select competitions"],
    [
      "WITH bounded AS MATERIALIZED (SELECT 1) INSERT INTO app_rate_limit_windows SELECT $1 FROM bounded ON CONFLICT (a) DO UPDATE SET a = 1",
      "insert app_rate_limit_windows",
    ],
    ["SELECT id FROM encounters WHERE id = $1 FOR UPDATE SKIP LOCKED", "select encounters"],
    ["SELECT id FROM encounters FOR NO KEY UPDATE OF encounters", "select encounters"],
    ["UPDATE official_results SET status = 'voided'", "update official_results"],
    ["DELETE FROM ranking_snapshots WHERE competition_id = $1", "delete ranking_snapshots"],
    ["SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", "select"],
    ["BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", "begin"],
    ["ROLLBACK TO SAVEPOINT futrob_scope_12", "rollback"],
    ["", "other"],
  ])("names %s", (sql, expected) => {
    expect(queryOperationName(sql)).toBe(expected);
  });

  it("never repeats a literal", () => {
    const sql = "SELECT 'from ana@club.mx' FROM auth_users WHERE email = 'ana@club.mx'";
    expect(queryOperationName(sql)).toBe("select auth_users");
    expect(queryOperationName("SELECT 'from secret_token'")).toBe("select");
  });
});
