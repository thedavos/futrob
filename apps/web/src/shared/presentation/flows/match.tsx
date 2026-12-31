import { useState } from "react";
import { Alert, AlertDescription, Caption, Score, Text } from "@futrob/ui";
import { Action, Actions, Entry, Menu, Panel, Row, Submit } from "./controls.tsx";
import { Selection } from "./selection.tsx";
import {
  displayScore,
  eaCandidates,
  profiles,
  useFlow,
  portal,
  type Scoreline,
} from "./session.tsx";

function Board({ scores }: { scores: Scoreline[] }) {
  const { league: l } = useFlow();
  return (
    <div>
      <Row label="Jornada 1">{l.kickoff.replace("T", " ")} · Lima</Row>
      {(scores.length > 0 || l.source === "manual" || !l.candidates.length) && (
        <Row label={l.home}>{l.away}</Row>
      )}
      {scores.map((score, i) => (
        <Row key={i} label={"Partido " + (i + 1)}>
          <Score>{displayScore(score)}</Score>
        </Row>
      ))}
    </div>
  );
}

export function Match({ path }: { path: string }) {
  const { league: l, go, update, profile } = useFlow();
  if (l.denied || l.stage !== "published" || !l.kickoff)
    return (
      <Panel title="Enfrentamiento no disponible">
        <Action onClick={() => go(profiles[profile].home)}>Volver al inicio</Action>
      </Panel>
    );
  if (l.decision === "official")
    return (
      <Panel title="Resultado oficial" kicker={l.name}>
        <Board scores={l.proposal} />
        <Menu
          items={[
            ["Ver resultado público", portal + "/results/partido"],
            ["Ver clasificación", portal + "/standings"],
            ["Ver estadísticas", portal + "/rankings"],
          ]}
        />
        {profile === "Organizer" && (
          <>
            <Action secondary onClick={() => go(profiles.Organizer.home + "/settings/audit")}>
              Ver auditoría
            </Action>
            <Action
              secondary
              onClick={() =>
                update({ decision: "open", proposal: [], candidates: [] }, "Resultado anulado")
              }
            >
              Anular resultado
            </Action>
          </>
        )}
      </Panel>
    );
  const canReschedule =
    (l.rules?.regularStage ?? l.rules?.knockoutStage)?.allowRescheduling ?? true;
  if (canReschedule && l.decision === "open" && (path === "/reschedule" || l.requested))
    return <Reschedule />;
  if (l.decision === "dispute") return <Review />;
  if (l.decision === "pending")
    return (
      <Panel title="Confirmar selección" kicker={"Capitán rival · " + l.away}>
        <Board scores={l.proposal} />
        <Text>
          Confirma los partidos propuestos por {l.home} o solicita la revisión del organizador.
        </Text>
        <Actions>
          <Action
            onClick={() =>
              update({ decision: "official" }, "Resultado oficial confirmado por ambos capitanes")
            }
          >
            Confirmar resultado
          </Action>
          <Action
            secondary
            onClick={() => update({ decision: "dispute" }, "Disputa abierta por " + l.away)}
          >
            Disputar resultado
          </Action>
        </Actions>
      </Panel>
    );
  if (path === "/preview" && l.proposal.length === l.games)
    return (
      <Panel title="Revisar propuesta" kicker={l.home}>
        <Board scores={l.proposal} />
        <Caption>La clasificación se actualizará cuando el resultado sea oficial.</Caption>
        <Actions>
          <Action
            onClick={() => go("/match", { decision: "pending" }, "Selección enviada al rival")}
          >
            Enviar al rival
          </Action>
          <Action
            secondary
            onClick={() => go("/match", l.source === "manual" ? { proposal: [] } : undefined)}
          >
            Corregir selección
          </Action>
        </Actions>
      </Panel>
    );
  const selecting = l.source === "ea-clubs" && l.candidates.length > 0;
  const reschedule = canReschedule && (
    <Action secondary onClick={() => go("/reschedule")}>
      Solicitar reprogramación
    </Action>
  );
  return (
    <Panel title="Centro de partido" kicker={l.name}>
      <Board scores={[]} />
      {l.source === "manual" ? (
        <Manual />
      ) : selecting ? (
        <Selection>{reschedule}</Selection>
      ) : l.failure ? (
        <>
          <Alert variant="destructive">
            <AlertDescription>
              No se pudo sincronizar con EA. Conservamos el calendario.
            </AlertDescription>
          </Alert>
          <Action
            onClick={() =>
              update({ failure: false, candidates: eaCandidates }, "Sincronización recuperada")
            }
          >
            Reintentar sincronización
          </Action>
        </>
      ) : (
        <Action
          onClick={() => update({ candidates: eaCandidates }, "Partidos de EA sincronizados")}
        >
          Sincronizar con EA
        </Action>
      )}
      {!selecting && reschedule}
    </Panel>
  );
}
function Manual() {
  const { league: l, go } = useFlow();
  const slots = Array.from({ length: l.games }, (_, i) => String(i + 1));
  return (
    <Submit
      label="Revisar marcador"
      save={(read) =>
        go(
          "/preview",
          {
            proposal: slots.map((slot) => ({
              homeGoals: Number(read("a" + slot)),
              awayGoals: Number(read("b" + slot)),
            })),
          },
          "Marcador manual guardado",
        )
      }
    >
      {slots.map((slot) => (
        <Actions key={slot}>
          <Entry label={l.home + " · " + slot} name={"a" + slot} type="number" max={99} />
          <Entry label={l.away + " · " + slot} name={"b" + slot} type="number" max={99} />
        </Actions>
      ))}
    </Submit>
  );
}
function Review() {
  const { league: l, update, go } = useFlow();
  const [reviewing, setReviewing] = useState(false);
  return (
    <Panel title="Resultado en disputa" kicker="Revisión del organizador">
      <Board scores={l.proposal} />
      {reviewing ? (
        <>
          <Submit
            label="Aprobar resultado"
            save={(read) =>
              update({ decision: "official" }, "Aprobado en revisión · " + read("reason"))
            }
          >
            <Entry name="reason" label="Motivo de la resolución" value="Partidos verificados" />
          </Submit>
          <Action
            secondary
            onClick={() => go("/match", { decision: "open", proposal: [] }, "Devuelto a selección")}
          >
            Devolver a selección
          </Action>
        </>
      ) : (
        <Action onClick={() => setReviewing(true)}>Tomar el caso como organizador</Action>
      )}
    </Panel>
  );
}
function Reschedule() {
  const { league: l, update, go } = useFlow();
  const [counter, setCounter] = useState(false);
  const [error, setError] = useState(false);
  return (
    <Panel title="Reprogramar encuentro" kicker={l.name}>
      <Row label="Fecha actual">{l.kickoff.replace("T", " ")} · Lima</Row>
      {l.requested && !counter ? (
        <>
          <Row label="Propuesta">{l.requested.replace("T", " ")} · Lima</Row>
          <Action
            onClick={() =>
              go(
                "/match",
                { kickoff: l.requested, requested: "", candidates: [], proposal: [] },
                "Nueva fecha acordada · " + l.requested,
              )
            }
          >
            Aceptar como rival
          </Action>
          <Actions>
            <Action secondary onClick={() => setCounter(true)}>
              Proponer otra fecha
            </Action>
            <Action
              secondary
              onClick={() => go("/match", { requested: "" }, "Solicitud cancelada")}
            >
              Cancelar solicitud
            </Action>
          </Actions>
        </>
      ) : (
        <Submit
          label="Enviar propuesta"
          save={(read) => {
            const requested = read("time");
            if (requested === l.kickoff || requested === l.requested) {
              setError(true);
              return;
            }
            update({ requested }, "Cambio de fecha propuesto · " + requested);
            setCounter(false);
            setError(false);
          }}
        >
          <Entry
            label="Nueva fecha en Lima"
            name="time"
            type="datetime-local"
            value={counter ? "2026-11-06T20:00" : "2026-11-05T21:00"}
          />
          {error && <Text role="alert">Elige otra fecha.</Text>}
        </Submit>
      )}
    </Panel>
  );
}
