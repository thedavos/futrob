import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { capture } from "../evidence.ts";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`PRO-01 · Registro y acceso desde la portada a ${viewport.width}px`, async ({
    app,
    browser,
    screen,
  }) => {
    await browser.setViewport(viewport);
    await app.open("/");
    await expect(screen.getByRole("heading", /liga de Clubs/i)).toBeVisible();
    const access = screen.getByRole("navigation", "Acceso");
    await capture(app, screen, `PRO-01-${viewport.width}-inicio`);
    await access.getByRole("button", "Crear competición").tap();
    await expect(browser).toHaveURL(/\/signup\?/);
    await expect(screen.getByRole("heading", "Crea tu cuenta")).toBeVisible();
    await expect(screen.getByRole("button", "Crear cuenta")).toBeVisible();
    await capture(app, screen, `PRO-01-${viewport.width}-registro`);
    await app.open("/");
    if (viewport.width === 390) {
      // The notification region mounts on the client. The sheet trigger also needs hydration.
      await expect(screen.getByRole("region", "Notificaciones")).toBeAttached();
      await access.getByRole("button", "Abrir navegación").tap();
    }
    await screen.getByRole("button", "Iniciar sesión").tap();
    await expect(browser).toHaveURL("/login");
    await expect(screen.getByRole("heading", "Inicia sesión")).toBeVisible();
    await expect(screen.getByRole("button", "Iniciar sesión")).toBeVisible();
    await capture(app, screen, `PRO-01-${viewport.width}-acceso`);
  });
}

test("PRO-04 · El acceso anónimo a /player preserva el destino sin mostrar el perfil", async ({
  app,
  browser,
  screen,
  request,
}) => {
  const initial = await request.get("/player");
  expect(await initial.text()).not.toMatch(/Abrir menú de cuenta|Cerrar sesión|Mis estadísticas/);
  await app.open("/player");
  await expect(browser).toHaveURL(/\/login\?redirectTo=%2Fplayer$/i);
  await browser.reload();
  await expect(screen.getByRole("heading", "Inicia sesión")).toBeVisible();
  await expect(screen.getByRole("button", /Abrir menú de cuenta/)).toBeHidden();
  await capture(app, screen, "PRO-04-login");
});
