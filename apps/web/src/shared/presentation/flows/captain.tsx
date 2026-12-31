import { useState } from "react";
import { Caption, Text } from "@futrob/ui";
import { InvitationForm } from "@/modules/teams/presentation/captain/invitation-form.tsx";
import { useRoleLabels } from "@/modules/teams/presentation/roster-role-labels.ts";
import { Action, Actions, Entry, Menu, Panel, Row, Submit } from "./controls.tsx";
import { useFlow } from "./session.tsx";

export function Captain({ path }: { path: string }) {
  const { league: l, go, update } = useFlow();
  const roles = useRoleLabels();
  const [error, setError] = useState(false);
  if (l.denied)
    return (
      <Panel title="Sin acceso al equipo">
        <Action onClick={() => go("/player")}>Volver al espacio personal</Action>
      </Panel>
    );
  if (path === "/captain/invite")
    return (
      <Panel title="Invitar a la plantilla" kicker={l.home}>
        <InvitationForm
          canManageRoles={!l.vice}
          onReset={() => setError(false)}
          onCreate={async (invitation) =>
            go("/captain/link", { invitation, inviteStatus: "open" }, "Invitación creada")
          }
        />
      </Panel>
    );
  if (path === "/captain/link" && l.invitation) {
    const invite = l.invitation;
    return (
      <Panel
        title={
          l.inviteStatus === "open"
            ? "Invitación pendiente"
            : l.inviteStatus === "revoked"
              ? "Invitación revocada"
              : l.inviteStatus === "accepted"
                ? "Invitación aceptada"
                : "Invitación rechazada"
        }
        kicker={l.home}
      >
        <Row
          label={
            invite.inviteeIdentifier ??
            (invite.redeemPolicy === "multi" ? "Enlace grupal" : "Enlace individual")
          }
        >
          {roles[invite.role]}
        </Row>
        {invite.message && <Text>{invite.message}</Text>}
        {l.inviteStatus === "open" ? (
          <>
            <Caption>Código de demostración · NORTE26</Caption>
            <Submit
              label="Aceptar como jugador"
              save={(read) => {
                if (read("code") !== "NORTE26") {
                  setError(true);
                  return;
                }
                go(
                  "/captain/roster",
                  { member: invite.inviteeIdentifier ?? read("player"), inviteStatus: "accepted" },
                  "Invitación aceptada",
                );
              }}
            >
              {!invite.inviteeIdentifier && (
                <Entry name="player" label="Identificador del jugador" value="Pibe_9" />
              )}
              <Entry name="code" label="Código de invitación" value="NORTE26" />
              {error && <Text role="alert">El código no coincide con la invitación.</Text>}
            </Submit>
            <Actions>
              <Action
                secondary
                onClick={() => update({ inviteStatus: "declined" }, "Invitación rechazada")}
              >
                Rechazar invitación
              </Action>
              <Action
                secondary
                onClick={() => update({ inviteStatus: "revoked" }, "Invitación revocada")}
              >
                Revocar invitación
              </Action>
            </Actions>
          </>
        ) : (
          <Action onClick={() => go("/captain/invite")}>Crear otra invitación</Action>
        )}
      </Panel>
    );
  }
  if (path === "/captain/roster")
    return (
      <Panel title="Plantilla" kicker={l.home}>
        <Row label="Alex">{l.vice ? "Subcapitán" : "Capitán"}</Row>
        {l.member && (
          <>
            <Row label={l.member}>{roles[l.invitation?.role ?? "player"]}</Row>
            {!l.vice && (
              <Actions>
                <Action
                  secondary
                  onClick={() =>
                    update(
                      {
                        vice: true,
                        invitation: l.invitation ? { ...l.invitation, role: "captain" } : null,
                      },
                      "Capitanía transferida a " + l.member,
                    )
                  }
                >
                  Transferir capitanía
                </Action>
                <Action
                  secondary
                  onClick={() => update({ member: "", invitation: null }, "Baja de " + l.member)}
                >
                  Retirar jugador
                </Action>
              </Actions>
            )}
          </>
        )}
        {l.vice && (
          <Caption>
            Como subcapitán puedes invitar jugadores. Solo el capitán cambia los roles.
          </Caption>
        )}
        <Menu
          items={[
            ["Invitar a la plantilla", "/captain/invite"],
            ["Volver a mi equipo", "/captain"],
          ]}
        />
      </Panel>
    );
  return (
    <Panel title={l.home} kicker={l.vice ? "Subcapitán" : "Capitán"}>
      <Row label={l.name}>vs. {l.away}</Row>
      <Menu
        items={[
          ["Centro de partido", "/match"],
          ["Solicitar reprogramación", "/reschedule"],
          ["Plantilla", "/captain/roster"],
          ["Crear invitación", "/captain/invite"],
        ]}
      />
      {l.invitation && (
        <Action secondary onClick={() => go("/captain/link")}>
          Consultar invitación
        </Action>
      )}
    </Panel>
  );
}
