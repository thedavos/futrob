import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { capture } from "../evidence.ts";

test("PRO-05 · Resultado oficial y tabla de una liga pública de dos equipos", async ({
  app,
  screen,
  browser,
}) => {
  const path = process.env.FUTROB_E2E_LEAGUE;
  if (!path || !/^\/[\w-]+\/[\w-]+$/.test(path)) {
    throw new Error("FUTROB_E2E_LEAGUE debe ser /organizacion/competicion.");
  }
  await app.open(path.slice(0, path.lastIndexOf("/")));
  const league = browser.locator(`a[href="${path}"]`).first();
  await expect(league).toBeVisible();
  await league.tap();
  await expect(browser).toHaveURL(path);
  const score = screen.getByLabel("Resultado oficial 3–1");
  await expect(score).toBeVisible();
  await capture(app, screen, "PRO-05-portada");
  await screen.getByRole("link", "Ver calendario completo").tap();
  await expect(browser).toHaveURL(path + "/calendar");
  const match = screen.getByRole("article", / contra /);
  await expect(match.getByLabel("Resultado oficial 3–1")).toBeVisible();
  const teams = await match.getAttribute("aria-label");
  if (!teams) throw new Error("Faltan los equipos del encuentro");
  const [home, away] = teams.split(" contra ");
  await capture(app, screen, "PRO-05-calendario");
  await screen.getByRole("link", "Tabla").first().tap();
  await expect(browser).toHaveURL(path + "/standings");
  for (const [team, difference, points] of [
    [home, "+2", "3"],
    [away, "-2", "0"],
  ] as const) {
    const row = screen.getByRole("row").filter({ hasText: team });
    await expect(row.getByRole("cell", difference)).toBeVisible();
    await expect(row.getByRole("cell").last()).toHaveText(points);
  }
  await capture(app, screen, "PRO-05-tabla");
});
