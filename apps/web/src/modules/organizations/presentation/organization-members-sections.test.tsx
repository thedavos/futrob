// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { OrganizationInvitationDto } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { InvitationsMoreState } from "./organization-invitations-section.tsx";
import { OrganizationMembersSections } from "./organization-members-sections.tsx";
import {
  INVITATIONS_FIXTURE,
  MEMBERS_FIXTURE,
  MEMBERS_ACCESS_FIXTURE,
} from "./organization-members-page.fixtures.ts";
import type { MembersSectionState, OrganizationMemberView } from "./organization-members-model.ts";

afterEach(cleanup);
function sections(
  members: MembersSectionState<OrganizationMemberView>,
  invitations?: Parameters<typeof OrganizationMembersSections>[0]["invitations"],
) {
  return (
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <OrganizationMembersSections invitations={invitations} members={members} />
    </I18nProvider>
  );
}
const ready = { kind: "data" as const, items: MEMBERS_FIXTURE, refresh: { kind: "idle" as const } };

describe("member selection", () => {
  it("closes the selected member with its group and reopens matching groups on search", () => {
    render(sections(ready));
    const group = screen.getByRole("button", { name: /^Miembros\s*2$/ });
    fireEvent.click(screen.getByRole("button", { name: /Lucía Pérez/ }));
    fireEvent.click(group);
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Detalle del miembro" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Lucía Pérez/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar miembros" }), {
      target: { value: "lucia@" },
    });
    expect(screen.getByRole("button", { name: /Lucía Pérez/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("clears filtered detail immediately and does not restore it when the filter clears", () => {
    render(sections(ready));
    fireEvent.click(screen.getByRole("button", { name: /Lucía Pérez/ }));
    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));
    expect(detail.getByRole("heading", { name: "Accesos a competiciones" })).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Buscar miembros" });
    fireEvent.change(search, { target: { value: "Ana" } });
    expect(screen.queryByRole("region", { name: "Detalle del miembro" })).toBeNull();
    fireEvent.change(search, { target: { value: "" } });
    expect(screen.queryByRole("region", { name: "Detalle del miembro" })).toBeNull();
  });

  it("clears detail when authorization is lost and keeps it cleared after data returns", () => {
    const view = render(sections(ready));
    fireEvent.click(screen.getByRole("button", { name: /Lucía Pérez/ }));
    view.rerender(sections({ kind: "denied" }));
    expect(screen.queryByText("lucia@example.com")).toBeNull();
    view.rerender(sections(ready));
    expect(screen.queryByRole("region", { name: "Detalle del miembro" })).toBeNull();
  });
  it("renders restrictions, denied read bits, null roles and vice captain honestly", () => {
    render(sections({ ...ready, items: MEMBERS_ACCESS_FIXTURE }));
    expect(
      within(screen.getByRole("button", { name: /Marcos Díaz/ })).getByText("Con restricciones"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Marcos Díaz/ }));
    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));
    expect(detail.getByText("Acceso heredado con restricciones")).toBeVisible();
    expect(detail.getByText("Sin permiso de lectura")).toBeVisible();
    expect(detail.getByText("Acceso autorizado")).toBeVisible();
    expect(detail.getByText("Subcapitán")).toBeVisible();
    expect(detail.queryByText("Todas las competiciones")).toBeNull();
  });

  it("keeps an inherited restriction explicit when no competition names are visible", () => {
    const restricted = {
      ...MEMBERS_FIXTURE[0]!,
      access: { kind: "inherited-with-restriction" as const, competitions: [] },
    };
    render(sections({ ...ready, items: [restricted] }));
    fireEvent.click(screen.getByRole("button", { name: /Ana Torres/ }));
    const detail = within(screen.getByRole("region", { name: "Detalle del miembro" }));
    expect(detail.getByText("Acceso heredado con restricciones")).toBeVisible();
    expect(detail.getByText("No hay competiciones visibles para mostrar")).toBeVisible();
    expect(detail.queryByText("Todas las competiciones")).toBeNull();
  });
});

describe("invitations section", () => {
  function invitations(
    state: MembersSectionState<OrganizationInvitationDto>,
    status: OrganizationInvitationDto["status"] = "pending",
    more?: InvitationsMoreState,
  ) {
    const onStatusChange = vi.fn();
    render(
      sections(ready, {
        state,
        status,
        onStatusChange,
        onRevoke: vi.fn(async () => undefined),
        more,
      }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Invitaciones" }));
    return {
      onStatusChange,
      section: within(screen.getByRole("region", { name: "Invitaciones" })),
    };
  }

  it("announces loading without showing rows", () => {
    const { section } = invitations({ kind: "loading" });
    expect(section.getByRole("status")).toHaveTextContent("Cargando invitaciones…");
    expect(section.queryByRole("table")).toBeNull();
  });

  it("points to «Invitar miembro» when nothing is pending", () => {
    const { section } = invitations({ kind: "data", items: [], refresh: { kind: "idle" } });
    expect(section.getByRole("heading", { name: "No hay invitaciones pendientes" })).toBeVisible();
    expect(section.getByText(/Usa «Invitar miembro»/)).toBeVisible();
  });

  it("offers a way back to pending when another status is empty", () => {
    const { section, onStatusChange } = invitations(
      { kind: "data", items: [], refresh: { kind: "idle" } },
      "expired",
    );
    expect(
      section.getByRole("heading", { name: "No hay invitaciones en «Caducadas»" }),
    ).toBeVisible();
    fireEvent.click(section.getByRole("button", { name: "Ver pendientes" }));
    expect(onStatusChange).toHaveBeenCalledWith("pending");
  });

  it("retries a failed load", () => {
    const retry = vi.fn();
    const { section } = invitations({ kind: "error", retry });
    expect(section.getByText("No se pudo cargar el listado de invitaciones.")).toBeVisible();
    fireEvent.click(section.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("explains a refusal without a status filter", () => {
    const { section } = invitations({ kind: "denied" });
    expect(section.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    expect(section.queryByRole("radiogroup")).toBeNull();
  });

  it("shows recipient, role, uses and a revoke action for each pending row", () => {
    const { section } = invitations({
      kind: "data",
      items: INVITATIONS_FIXTURE,
      refresh: { kind: "idle" },
    });
    const email = within(section.getByRole("row", { name: /sofia@example.com/ }));
    expect(email.getByText("Staff")).toBeVisible();
    expect(
      email.getByRole("button", { name: /^Revocar la invitación #\w+ de sofia@example.com$/ }),
    );
    const link = within(section.getByRole("row", { name: /Enlace/ }));
    expect(link.getByText("Usos: 3 de 20")).toBeVisible();
    expect(link.getByText("Miembro")).toBeVisible();
  });

  it("keeps the shown rows while a refresh fails", () => {
    const retry = vi.fn();
    const { section } = invitations({
      kind: "data",
      items: INVITATIONS_FIXTURE,
      refresh: { kind: "error", retry },
    });
    expect(section.getByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    fireEvent.click(section.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("keeps «Ver más» busy while the next page loads and retries a failed one", () => {
    const loaded = {
      kind: "data" as const,
      items: INVITATIONS_FIXTURE,
      refresh: { kind: "idle" as const },
    };
    const { section } = invitations(loaded, "pending", { kind: "pending" });
    expect(section.getByRole("button", { name: "Cargando…" })).toBeDisabled();
    cleanup();

    const retry = vi.fn();
    const failed = invitations(loaded, "pending", { kind: "error", retry });
    expect(failed.section.getByRole("alert")).toHaveTextContent(
      "No se pudieron cargar más invitaciones.",
    );
    expect(failed.section.getByRole("row", { name: /sofia@example.com/ })).toBeVisible();
    fireEvent.click(failed.section.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("offers no revoke action outside pending invitations", () => {
    const { section } = invitations(
      {
        kind: "data",
        items: INVITATIONS_FIXTURE.map((invitation) => ({
          ...invitation,
          status: "revoked" as const,
        })),
        refresh: { kind: "idle" },
      },
      "revoked",
    );
    expect(section.getAllByRole("row")).toHaveLength(3);
    expect(section.queryByRole("button", { name: /Revocar/ })).toBeNull();
  });
});
