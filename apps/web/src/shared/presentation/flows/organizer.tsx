import { Season, analysisPath, swissPath } from "./season.tsx";
import { Staff } from "./staff.tsx";
import { useState } from "react";
import { Caption, Text, Alert, AlertDescription } from "@futrob/ui";
import { CreateCompetitionForm } from "@/modules/competitions/presentation/create-competition-form.tsx";
import { Setup } from "./setup.tsx";
import { OrganizationSettingsPage } from "@/modules/organizations/presentation/organization-settings-page.tsx";
import { OrganizationPlanRoute } from "@/modules/billing/presentation/organization-plan-page.tsx";
import { Action, Actions, Entry, Menu, Panel, Row, Submit } from "./controls.tsx";
import { create, profiles, setup, useFlow, portal } from "./session.tsx";

const home = profiles.Organizer.home;
const stateLabels = {
  new: "Sin competición",
  draft: "Borrador",
  registration: "Inscripciones abiertas",
  published: "Publicada",
  paused: "En pausa",
  finished: "Finalizada",
  archived: "Archivada",
};
export function Organizer({ path }: { path: string }) {
  const { league: l, go, update, profile } = useFlow();
  if (profile === "Player" && path.includes("competition-invited"))
    return (
      <Panel title="Copa Invitación" kicker="Invitación aceptada">
        <Text>Ya formas parte de Liga invitante.</Text>
        <Menu
          items={[
            ["Mis competiciones", "/player/competitions"],
            ["Inicio del jugador", "/player"],
          ]}
        />
      </Panel>
    );
  if (l.denied || profile !== "Organizer")
    return (
      <Panel title="Sin permiso">
        <Text>Solo el organizador puede administrar esta competición.</Text>
        <Action onClick={() => go("/player")}>Ir a mi espacio</Action>
      </Panel>
    );
  if (path.startsWith(home + "/competitions/season")) return <Season path={path} />;
  if (path === create) return <CreateCompetitionForm organizationId="org-story" />;
  if (path === setup) return <Setup />;
  if (path === home + "/settings") return <OrganizationSettingsPage organizationId="org-story" />;
  if (path.endsWith("/settings/plan"))
    return <OrganizationPlanRoute organizationId="org-story" name={l.organization} />;
  if (path.endsWith("/settings/members")) return <Staff />;
  if (path.endsWith("/settings/audit"))
    return (
      <Panel title="Auditoría" kicker={l.organization}>
        {l.log.length === 0 ? (
          <Caption>Aún no hay actividad.</Caption>
        ) : (
          l.log.map((entry, i) => (
            <Row key={i} label={String(i + 1)}>
              <Text>{entry}</Text>
            </Row>
          ))
        )}
        <Action onClick={() => go(home)}>Volver a la organización</Action>
      </Panel>
    );
  if (path === "/entries") return <Entries />;
  if (path === "/schedule") return <Schedule />;
  if (path === "/sanctions")
    return (
      <Panel title="Sanciones" kicker={l.name}>
        <Row label={l.home}>{l.sanction ? "−" + l.sanction + " puntos" : "Sin sanciones"}</Row>
        {l.sanction ? (
          <Action onClick={() => update({ sanction: 0 }, "Sanción revocada")}>
            Revocar sanción
          </Action>
        ) : (
          <Submit
            label="Aplicar sanción"
            save={(read) =>
              update({ sanction: Number(read("points")) }, "Sanción por " + read("reason"))
            }
          >
            <Entry
              label="Puntos a descontar"
              type="number"
              name="points"
              value="1"
              min={1}
              max={9}
            />
            <Entry label="Motivo" name="reason" value="Alineación indebida" />
          </Submit>
        )}
        {l.decision === "official" && (
          <Action onClick={() => go(portal + "/standings")}>Ver clasificación</Action>
        )}
        <Action secondary onClick={() => go(home)}>
          Volver a la organización
        </Action>
      </Panel>
    );
  if (path === "/lifecycle")
    return (
      <Panel title={l.name} kicker={stateLabels[l.stage]}>
        {l.stage === "published" && (
          <Actions>
            <Action onClick={() => update({ stage: "paused" }, "Competición en pausa")}>
              Pausar competición
            </Action>
            <Action
              secondary
              onClick={() => update({ stage: "finished" }, "Competición finalizada")}
            >
              Finalizar competición
            </Action>
          </Actions>
        )}
        {l.stage === "paused" && (
          <Action onClick={() => update({ stage: "published" }, "Competición reanudada")}>
            Reanudar competición
          </Action>
        )}
        {l.stage === "finished" && (
          <Action onClick={() => update({ stage: "archived" }, "Competición archivada")}>
            Archivar competición
          </Action>
        )}
        {l.stage === "draft" && (
          <Action onClick={() => go(home, { stage: "new", name: "" }, "Borrador eliminado")}>
            Eliminar borrador
          </Action>
        )}
        <Menu
          items={[
            ["Ver auditoría", home + "/settings/audit"],
            ["Volver a la organización", home],
          ]}
        />
      </Panel>
    );
  const active = l.stage === "published";
  return (
    <Panel title={l.organization} kicker="Organizador">
      {l.name && (
        <Row label={stateLabels[l.stage]}>
          <Text weight="medium">{l.name}</Text>
        </Row>
      )}
      {(l.stage === "new" || l.stage === "archived") && (
        <Action onClick={() => go(create)}>Crear competición</Action>
      )}
      {l.stage === "draft" && <Action onClick={() => go(setup)}>Continuar configuración</Action>}
      {l.stage === "registration" && (
        <Action onClick={() => go("/entries")}>Revisar inscripciones</Action>
      )}
      {active && (
        <>
          <Action onClick={() => go(l.kickoff ? "/match" : "/schedule")}>
            {l.kickoff ? "Abrir enfrentamiento" : "Generar calendario"}
          </Action>
          <Menu
            items={[
              [l.kickoff ? "Editar calendario" : "Programar jornada", "/schedule"],
              ["Equipos y plantillas", "/teams"],
              ["Sanciones", "/sanctions"],
              ["Ver portal público", portal],
            ]}
          />
        </>
      )}
      {l.stage !== "new" && l.stage !== "registration" && (
        <Action secondary onClick={() => go("/lifecycle")}>
          Gestionar competición
        </Action>
      )}
      <Menu
        items={[
          ["Analizar temporada de ejemplo", analysisPath],
          ["Gestionar torneo suizo de ejemplo", swissPath],
          ["Configuración de la organización", home + "/settings"],
          ["Miembros y roles", home + "/settings/members"],
          ["Plan y uso", home + "/settings/plan"],
          ["Auditoría", home + "/settings/audit"],
        ]}
      />
    </Panel>
  );
}

function Entries() {
  const { go, league: l, update } = useFlow();
  const [error, setError] = useState(false);
  return (
    <Panel title="Inscribir equipos" kicker={l.name}>
      <Text>
        Revisa los dos equipos de la jornada de demostración. Cada capitán acepta la invitación con
        su plantilla.
      </Text>
      <Submit
        label="Invitar equipos"
        save={(read) => {
          const a = read("a"),
            b = read("b");
          if (a.toLowerCase() === b.toLowerCase()) {
            setError(true);
            return;
          }
          go(
            "/teams",
            { home: a, away: b, accepted: l.accepted.filter((team) => team === a || team === b) },
            "Invitaciones enviadas a " + a + " y " + b,
          );
        }}
      >
        <Entry label="Equipo local" name="a" value={l.home} />
        <Entry label="Equipo visitante" name="b" value={l.away} />
        {error && (
          <Alert variant="destructive">
            <AlertDescription>Elige dos equipos distintos.</AlertDescription>
          </Alert>
        )}
      </Submit>
      <Action
        secondary
        onClick={() => {
          update({ stage: "draft" }, "Inscripciones cerradas");
          go(setup);
        }}
      >
        Cerrar inscripciones
      </Action>
    </Panel>
  );
}
export function Teams() {
  const { league: l, go, update } = useFlow();
  const ready = l.accepted;
  return (
    <Panel title="Equipos y plantillas" kicker={l.name}>
      {[l.home, l.away].map((team, i) => (
        <div key={team}>
          <Row label={team}>
            <Text>{i ? "Nico · Pibe_9" : "Alex · " + (l.member || "davos282")}</Text>
          </Row>
          {l.source === "ea-clubs" && (
            <Row label="Club EA">{i ? "Fera Barranco" : "Fera Night Owls"}</Row>
          )}
          {l.stage === "registration" && (
            <Action
              secondary
              onClick={() => {
                const accepted = ready.includes(team);
                update(
                  { accepted: accepted ? ready.filter((t) => t !== team) : [...ready, team] },
                  (accepted ? "Invitación revocada · " : "Invitación aceptada · ") + team,
                );
              }}
            >
              {ready.includes(team)
                ? "Revocar invitación de " + team
                : "Aceptar como capitán de " + team}
            </Action>
          )}
        </div>
      ))}
      {l.stage === "registration" ? (
        <>
          <Action
            disabled={ready.length !== 2}
            onClick={() => go("/schedule", { stage: "published" }, "Competición publicada")}
          >
            Aprobar equipos y publicar
          </Action>
          <Action secondary onClick={() => go("/entries")}>
            Editar participantes
          </Action>
        </>
      ) : (
        <Action onClick={() => go(home)}>Volver a la organización</Action>
      )}
    </Panel>
  );
}
function Schedule() {
  const { league: l, go } = useFlow();
  const [preview, setPreview] = useState("");
  return (
    <Panel title={preview ? "Vista previa de la jornada" : "Calendario"} kicker={l.name}>
      <Row label="Jornada 1">
        {l.home} · {l.away}
      </Row>
      {preview ? (
        <>
          <Text>{preview.replace("T", " ")} · Lima</Text>
          <Actions>
            <Action
              onClick={() =>
                go("/match", { kickoff: preview, requested: "" }, "Jornada programada · " + preview)
              }
            >
              Confirmar calendario
            </Action>
            <Action secondary onClick={() => setPreview("")}>
              Editar
            </Action>
          </Actions>
        </>
      ) : (
        <Submit label="Previsualizar calendario" save={(read) => setPreview(read("date"))}>
          <Entry
            type="datetime-local"
            name="date"
            label="Inicio en Lima"
            value={l.kickoff || "2026-11-02T20:00"}
          />
        </Submit>
      )}
    </Panel>
  );
}
