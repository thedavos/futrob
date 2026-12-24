import { randomUUID } from "node:crypto";
import type { Screen } from "@e2e-dev/core";
import { beforeEach, test, type Browser } from "@e2e-dev/web";
import { expect, secrets } from "e2e";
import { requireIsolatedStack } from "../isolated-stack.ts";
import { capture } from "../evidence.ts";

beforeEach(({ app }) => {
  requireIsolatedStack();
  if (app.baseUrl !== "http://localhost:3000") {
    throw new Error("Las altas requieren la instalación local aislada de Futrob.");
  }
});

function newEmail() {
  return `e2e-${randomUUID()}@futrob.test`;
}

async function signup(screen: Screen, email: string) {
  await expect(screen.getByRole("heading", "Crea tu cuenta")).toBeVisible();
  await expect(screen.getByRole("region", "Notificaciones")).toBeAttached();
  await expect(screen.getByRole("button", "Crear cuenta")).toBeEnabled();
  await screen.getByLabel("Nombre completo").fill("Futrob E2E");
  await screen.getByLabel("Correo electrónico").fill(email);
  await screen.getByLabel("Contraseña").fill(secrets.get("signupPassword"));
  await screen.getByLabel("Repetir contraseña").fill(secrets.get("signupPassword"));
  await screen.getByRole("button", "Crear cuenta").tap();
}

async function signOut(screen: Screen, browser: Browser) {
  await screen.getByRole("button", /Abrir menú de cuenta/).tap();
  await screen.getByRole("menuitem", "Cerrar sesión").tap();
  await expect(browser).toHaveURL("/login");
  await expect(screen.getByRole("heading", "Inicia sesión")).toBeVisible();
  expect(
    await browser.evaluate(
      async () => (await (await fetch("/api/auth/get-session")).json()) === null,
    ),
  ).toBe(true);
}

async function checkCompletion(browser: Browser, path: "organization" | "player") {
  const status = await browser.evaluate(async () => {
    const response = await fetch("/api/v1/identity/onboarding");
    if (!response.ok) throw new Error("No se pudo leer el estado del onboarding");
    const data = await response.json();
    return {
      completed: data.completed,
      path: data.path,
      dated: !!data.completedAt,
      versioned: data.version > 0,
    };
  });
  expect(status).toEqual({ completed: true, path, dated: true, versioned: true });
}

test("AUT-01 · El registro valida la contraseña y la confirmación", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/signup");
  await expect(screen.getByRole("link", "Términos de servicio")).toHaveAttribute("href", "/terms");
  await expect(screen.getByRole("link", "Política de privacidad")).toHaveAttribute(
    "href",
    "/privacy",
  );
  await expect(screen.getByRole("region", "Notificaciones")).toBeAttached();
  await expect(screen.getByRole("button", "Crear cuenta")).toBeEnabled();
  await screen.getByLabel("Nombre completo").fill("Futrob E2E");
  await screen.getByLabel("Correo electrónico").fill(newEmail());
  await screen.getByLabel("Contraseña").fill("corta");
  await screen.getByLabel("Repetir contraseña").fill("distinta");
  await screen.getByRole("button", "Crear cuenta").tap();
  await expect(screen.getByText("Usa al menos 8 caracteres.")).toBeVisible();
  await expect(screen.getByText("Las contraseñas no coinciden.")).toBeVisible();
  await expect(browser).toHaveURL("/signup");
});

test("AUT-01 ONB-01 AUT-05 AUT-03 · Alta de jugador, acceso protegido, salida y reingreso", async ({
  app,
  browser,
  screen,
}) => {
  const email = newEmail();
  await app.open("/signup");
  await signup(screen, email);
  await expect(browser).toHaveURL("/onboarding/intention");
  await expect(screen.getByRole("button", /Empezar como jugador/)).toBeVisible();
  await app.open("/player");
  await expect(screen.getByRole("heading", "¿Cómo quieres empezar?")).toBeVisible();
  await capture(app, screen, "ONB-01-intencion");
  await screen.getByRole("button", /Empezar como jugador/).tap();
  await expect(screen.getByRole("heading", "¿Con qué cuenta juegas?")).toBeVisible();
  await screen.getByRole("button", "Omitir por ahora").tap();
  await expect(screen.getByRole("heading", "¿Cuál es tu club?")).toBeVisible();
  await screen.getByRole("button", "Omitir por ahora").tap();
  await expect(screen.getByRole("heading", "Confirma tu configuración")).toBeVisible();
  await capture(app, screen, "ONB-01-revision");
  await screen.getByRole("button", "Entrar a mi espacio").tap();
  await expect(browser).toHaveURL("/player");
  await expect(screen.getByRole("heading", "Inicio")).toBeVisible();
  await checkCompletion(browser, "player");
  // AUT-05: only the browser session read fails. The server still knows the actor.
  const sessionRoute = /\/api\/auth\/get-session(?:\?.*)?$/;
  await browser.route(sessionRoute, (route) =>
    route.fulfill({
      status: 503,
      json: { code: "SERVICE_UNAVAILABLE", message: "Temporalmente no disponible" },
    }),
  );
  await browser.reload();
  await expect(screen.getByText("No se pudo verificar tu acceso")).toBeVisible();
  await expect(screen.getByRole("button", /Abrir menú de cuenta/)).toBeHidden();
  await expect(screen.getByRole("heading", "Inicio")).toBeHidden();
  await capture(app, screen, "AUT-05-auth-no-disponible");
  await browser.unroute(sessionRoute);
  await screen.getByRole("button", "Reintentar").tap();
  await expect(screen.getByRole("heading", "Inicio")).toBeVisible();
  await checkCompletion(browser, "player");
  await signOut(screen, browser);
  await app.open("/player");
  await expect(screen.getByRole("heading", "Inicia sesión")).toBeVisible();
  await app.open("/signup");
  await signup(screen, email);
  await expect(screen.getByText("Ya existe una cuenta con este correo.")).toBeVisible();
  await expect(screen.getByRole("button", "Crear cuenta")).toBeEnabled();
  await app.open("/login");
  await expect(screen.getByRole("region", "Notificaciones")).toBeAttached();
  await expect(screen.getByRole("button", "Iniciar sesión")).toBeEnabled();
  await screen.getByLabel("Correo electrónico").fill(email);
  await screen.getByLabel("Contraseña").fill("incorrecta123");
  await screen.getByRole("button", "Iniciar sesión").tap();
  await expect(screen.getByRole("alert")).toContainText(
    "El correo o la contraseña no son correctos.",
  );
  await screen.getByLabel("Contraseña").fill(secrets.get("signupPassword"));
  await screen.getByRole("button", "Iniciar sesión").tap();
  await expect(browser).toHaveURL("/player");
  await expect(screen.getByRole("heading", "Inicio")).toBeVisible();
  await checkCompletion(browser, "player");
});

test("ONB-02 COM-01 COM-08 · Alta de organizador, borrador y bloqueo sin participantes", async ({
  app,
  screen,
  browser,
}) => {
  const name = "Liga E2E " + randomUUID().slice(0, 8);
  await app.open("/");
  await screen.getByRole("navigation", "Acceso").getByRole("button", "Crear competición").tap();
  await signup(screen, newEmail());
  await expect(screen.getByRole("heading", "Dale nombre a tu organización")).toBeVisible();
  await screen.getByLabel("Nombre de la organización").fill(name);
  await screen.getByRole("button", "Continuar").tap();
  await expect(screen.getByRole("heading", "Confirma tu configuración")).toBeVisible();
  await expect(screen.getByText(name)).toBeVisible();
  await capture(app, screen, "ONB-02-revision");
  await screen.getByRole("button", "Crear organización").tap();
  await expect(browser).toHaveURL(/\/orgs\/[^/?]+\/?$/);
  await browser.reload();
  const create = screen.getByRole("button", "Crear competición").first();
  await expect(create).toBeVisible();
  await checkCompletion(browser, "organization");
  const memberships = await browser.evaluate(async () => {
    const { memberships } = await (await fetch("/api/v1/organizations/mine")).json();
    return memberships.map(
      ({ role, organizationName }: { role: string; organizationName: string }) => ({
        role,
        organizationName,
      }),
    );
  });
  expect(memberships).toEqual([{ role: "organizer", organizationName: name }]);
  const start = new URL(await browser.url()).pathname.replace(/\/$/, "");
  const list = await browser.evaluate(
    async (org) => {
      const response = await fetch("/api/v1/organizations/" + org + "/competitions");
      return response.json();
    },
    start.split("/").at(-1) ?? "",
  );
  expect(list).toMatchObject({ competitions: [] });
  await create.tap();
  const title = "Apertura " + name;
  await screen.getByLabel("Nombre de la competición").fill(title);
  await screen.getByRole("radio", "PlayStation").tap();
  await screen.getByRole("combobox", /Región deportiva/).tap();
  await screen.getByRole("option", "América").tap();
  await screen.getByRole("combobox", /Formato inicial/).tap();
  await screen.getByRole("option", "Liga").tap();
  await screen.getByRole("button", "Crear borrador").tap();
  await expect(browser).toHaveURL(/\/competitions\/[^/]+\/setup/);
  await expect(screen.getByLabel("Nombre de la competición")).toHaveValue(title);
  const steps = screen.getByRole("navigation", "Configuración de competición");
  for (const step of ["Formato", "Reglas", "Participantes", "Revisión"]) {
    const button = steps.getByRole("button", step, { exact: false });
    await button.tap();
    await expect(button).toHaveAttribute("aria-current", "step");
  }
  await browser.reload();
  await expect(screen.getByRole("heading", "Resumen de configuración")).toBeVisible();
  await expect(screen.getByText(title).first()).toBeVisible();
  await expect(screen.getByRole("button", "Publicar competición")).toBeDisabled();
  await capture(app, screen, "COM-08-borrador");
});
