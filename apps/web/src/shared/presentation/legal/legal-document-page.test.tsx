// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ACCOUNT_DELETION_GRACE_DAYS } from "@futrob/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LegalDocumentPage } from "./legal-document-page.tsx";
import { LEGAL_DOCUMENT_ID, type LegalDocumentId } from "./legal-hrefs.ts";

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderDocument(documentId: LegalDocumentId, locale: "es" | "en" = "es", hash = "") {
  const root = createRootRoute({ component: Outlet });
  const terms = createRoute({
    getParentRoute: () => root,
    path: "/terms",
    component: () => <LegalDocumentPage documentId={LEGAL_DOCUMENT_ID.terms} />,
  });
  const privacy = createRoute({
    getParentRoute: () => root,
    path: "/privacy",
    component: () => <LegalDocumentPage documentId={LEGAL_DOCUMENT_ID.privacy} />,
  });
  const refunds = createRoute({
    getParentRoute: () => root,
    path: "/refunds",
    component: () => <LegalDocumentPage documentId={LEGAL_DOCUMENT_ID.refunds} />,
  });
  const deleteAccount = createRoute({
    getParentRoute: () => root,
    path: "/account/delete",
    component: () => <div />,
  });
  const href = `/${documentId}${hash}`;
  const router = createRouter({
    routeTree: root.addChildren([terms, privacy, refunds, deleteAccount]),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
  return render(
    <I18nProvider initialLocale={locale}>
      <RouterProvider router={router} />
    </I18nProvider>,
  );
}

describe("LegalDocumentPage", () => {
  it("shows the draft banner, last-updated date, and account-deletion heading", async () => {
    renderDocument(LEGAL_DOCUMENT_ID.privacy);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Política de privacidad" }),
    ).toBeTruthy();
    expect(screen.getByText("Última actualización: 18 de diciembre de 2026")).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("Borrador pendiente de revisión legal");
    const deletion = screen.getByRole("heading", {
      level: 2,
      name: "Eliminación de la cuenta",
    });
    expect(deletion.closest("section")?.id).toBe("account-deletion");
    expect(screen.getByRole("link", { name: "Términos de servicio" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: "Reembolsos" })).toHaveAttribute("href", "/refunds");
    expect(
      screen.getByRole("link", { name: "Solicitar eliminación sin iniciar sesión" }),
    ).toHaveAttribute("href", "/account/delete");
  });

  it("expands and collapses the full document and updates the action for individual sections", async () => {
    const user = userEvent.setup();
    renderDocument("refunds");
    await user.click(await screen.findByRole("button", { name: "Expandir todo" }));
    const charges = screen.getByText(/Cancelar detiene renovaciones/);
    expect(charges).toBeVisible();
    await user.click(screen.getByRole("heading", { name: "Cancelaciones y devoluciones" }));
    expect(charges).not.toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Expandir todo" }));
    await user.click(screen.getByRole("button", { name: "Contraer todo" }));
    expect(screen.getByText(/Al contratar Player Plus/)).not.toBeVisible();
    expect(charges).not.toBeVisible();
  });

  it("reveals a direct link, reopens it and follows shortcuts across documents", async () => {
    const user = userEvent.setup();
    renderDocument("privacy", "es", "#account-deletion");
    const deletion = await screen.findByText(
      new RegExp("Tienes " + ACCOUNT_DELETION_GRACE_DAYS + " días"),
    );
    expect(deletion).toBeVisible();
    await user.click(screen.getByRole("heading", { name: "Eliminación de la cuenta" }));
    expect(deletion).not.toBeVisible();
    await user.click(screen.getByRole("link", { name: "Eliminar cuenta" }));
    expect(deletion).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Datos de EA" }));
    expect(screen.getByText(/Si asocias un club/)).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Cancelaciones" }));
    expect(await screen.findByText(/Cancelar detiene renovaciones/)).toBeVisible();
  });

  it("renders English terms copy without claiming legal counsel", async () => {
    renderDocument(LEGAL_DOCUMENT_ID.terms, "en");

    expect(await screen.findByRole("heading", { level: 1, name: "Terms of service" })).toBeTruthy();
    expect(screen.getByText("Last updated: December 18, 2026")).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This text describes how Futrob works today. It is not legal advice",
    );
  });
});
