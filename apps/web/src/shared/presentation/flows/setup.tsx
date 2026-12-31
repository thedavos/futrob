import { useState } from "react";
import { applyStyles, Caption, PageHeaderTitle } from "@futrob/ui";
import {
  updateCompetitionDraftRequestSchema,
  type UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import { RulesStep } from "@/modules/competitions/presentation/competition-rules-step.tsx";
import { regularRules } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import { competitionsStoryRequests } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { hasBracket } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { Action, Actions, Row, styles } from "./controls.tsx";
import { profiles, useFlow } from "./session.tsx";

export function Setup() {
  const { league: l, go } = useFlow();
  const draft = competitionsStoryRequests().lastCreateInput;
  const name = draft?.name ?? l.name;
  const source = draft?.resultSource ?? l.source;
  const format = draft?.format ?? l.format;
  const [rules, setRules] = useState<UpdateCompetitionDraftRequest["rules"]>(
    () =>
      l.rules ?? {
        regularStage: format === "knockout" ? null : regularRules,
        knockoutStage: hasBracket(format) ? regularRules : null,
        maxRosterSize: 11,
      },
  );
  const form = {
    name,
    format,
    resultSource: source,
    platform: draft?.platform ?? "playstation",
    gameEdition: draft?.gameEdition ?? "fc27",
    timeZone: draft?.timeZone ?? "America/Lima",
    region: draft?.region ?? "south-america",
    rules,
  };
  const valid = updateCompetitionDraftRequestSchema.safeParse(form).success;
  const stage = rules.regularStage ?? rules.knockoutStage ?? regularRules;
  const saved = { name, source, format, rules, games: stage.officialMatchesPerEncounter };
  return (
    <main {...applyStyles(styles.stack)}>
      <PageHeaderTitle>{name}</PageHeaderTitle>
      <Row label="Fuente de resultados">{source === "manual" ? "Registro manual" : "EA Clubs"}</Row>
      <RulesStep disabled={false} form={form} onChange={setRules} />
      {!valid && <Caption role="alert">Revisa las reglas antes de continuar.</Caption>}
      <Actions>
        <Action
          disabled={!valid}
          onClick={() =>
            go(
              "/entries",
              {
                ...saved,
                stage: "registration",
                kickoff: "",
                decision: "open",
                proposal: [],
                candidates: [],
                sanction: 0,
                requested: "",
                member: "",
                invitation: null,
                accepted: [],
              },
              "Inscripciones abiertas en " + name,
            )
          }
        >
          Abrir inscripciones
        </Action>
        <Action
          secondary
          disabled={!valid}
          onClick={() =>
            go(profiles.Organizer.home, { ...saved, stage: "draft" }, "Borrador guardado")
          }
        >
          Guardar borrador
        </Action>
      </Actions>
    </main>
  );
}
