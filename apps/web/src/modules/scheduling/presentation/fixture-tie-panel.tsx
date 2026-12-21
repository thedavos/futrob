"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useId, useRef, useState, type ReactNode } from "react";
import { ScalesIcon, TrophyIcon } from "@phosphor-icons/react";
import { FutrobApiError } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  applyStyles,
  Button,
  Caption,
  Field,
  FieldError,
  FieldLabel,
  Heading,
  Text,
  Textarea,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { fixtureRoundLabel, fixtureTieTeamsLabel } from "./competition-fixture-labels.ts";
import type { FixtureTieCommands } from "./fixture-tie-commands.ts";
import { fixtureTieRecovery } from "./fixture-tie-commands.ts";
import type { FixtureTie } from "./fixture-ties.ts";
import { swissRecoveryText, type SwissCommandRecovery } from "./swiss-fixture-commands.ts";
import { styles } from "./fixture-tie-panel.styles.ts";

type Notice = { readonly tone: "success" | "warning"; readonly text: string };

/**
 * The places a tie left for the organizer (DEC-017, #357). Everyone sees which Teams are level;
 * only an actor who manages the schedule gets the commands, which the server checks again.
 */
export function FixtureTiePanel({
  commands,
  fixturePlanId,
  ties,
  renderPending,
}: {
  readonly renderPending?: (tie: FixtureTie, action: ReactNode) => ReactNode;
  /** Absent for anyone who cannot manage the schedule: the panel only reads. */
  readonly commands?: FixtureTieCommands;
  readonly fixturePlanId: string;
  readonly ties: readonly FixtureTie[];
}) {
  const { t } = useI18n();
  const headingId = useId();
  const [notice, setNotice] = useState<Notice | null>(null);
  // Without commands, a decided place is just a Team in the draw.
  const shown = commands ? ties : ties.filter((tie) => !tie.decided);
  if (shown.length === 0 && !notice) return null;
  const pending = shown.length === 1 ? shown[0] : undefined;
  if (renderPending && pending && !pending.decided) {
    return (
      <>
        {notice && (
          <Alert variant={notice.tone}>
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        )}
        {renderPending(
          pending,
          commands ? (
            <TieDialog
              dense
              key={pending.key}
              commands={commands}
              fixturePlanId={fixturePlanId}
              onNotice={setNotice}
              tie={pending}
            />
          ) : null,
        )}
      </>
    );
  }
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <div {...applyStyles(styles.header)}>
        <Heading as="h2" id={headingId}>
          {t("fixture.tie.title")}
        </Heading>
        <Caption as="p">
          {commands ? t("fixture.tie.description") : t("fixture.tie.waiting")}
        </Caption>
      </div>
      {notice ? (
        <Alert variant={notice.tone}>
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      ) : null}
      {shown.length > 0 ? (
        <ul {...applyStyles(styles.list)}>
          {shown.map((tie) => (
            <li key={tie.key} {...applyStyles(styles.item)}>
              <span {...applyStyles(styles.itemText)}>
                <ScalesIcon aria-hidden="true" {...applyStyles(styles.icon)} />
                <Text as="span" weight={tie.decided ? "medium" : "semibold"}>
                  {tieSummary(tie, t)}
                </Text>
              </span>
              {commands ? (
                <TieDialog
                  commands={commands}
                  fixturePlanId={fixturePlanId}
                  onNotice={setNotice}
                  tie={tie}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** «Semifinales · cruce 1 · Visitante»: the place the tie fills, read the same way in the panel and dialog. */
export function tiePlaceLabel(tie: FixtureTie, t: Translator): string {
  const round = fixtureRoundLabel(tie.round, t);
  const number =
    tie.round.kind === "final"
      ? round
      : t("fixture.tie.encounter", { round, number: String(tie.position) });
  return `${number} · ${t(tie.side === "home" ? "encounter.side.home" : "encounter.side.away")}`;
}

export function tieSummary(tie: FixtureTie, t: Translator): string {
  const place = tiePlaceLabel(tie, t);
  return tie.decided
    ? t("fixture.tie.decided", {
        place,
        team: tie.decided.name ?? t("fixture.side.unknownTeam"),
      })
    : t("fixture.tie.pending", { place, teams: fixtureTieTeamsLabel(tie.candidates, t) });
}

type TieDialogProps = {
  readonly dense?: boolean;
  readonly commands: FixtureTieCommands;
  readonly fixturePlanId: string;
  readonly onNotice: (notice: Notice) => void;
  readonly tie: FixtureTie;
};

function TieDialog(props: TieDialogProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  return (
    <AlertDialog
      onOpenChange={(next) => {
        if (next || !busy.current) setOpen(next);
      }}
      open={open}
    >
      <AlertDialogTrigger
        render={<Button dense={props.dense} variant={props.tie.decided ? "outline" : "default"} />}
      >
        {props.tie.decided ? t("fixture.tie.changeTrigger") : t("fixture.tie.resolveTrigger")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        {/* The popup unmounts on close, so every open starts clean with its own request id. */}
        <TieForm {...props} busy={busy} onClose={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TieForm({
  busy,
  commands,
  fixturePlanId,
  onClose,
  onNotice,
  tie,
}: TieDialogProps & { readonly busy: { current: boolean }; readonly onClose: () => void }) {
  const { t } = useI18n();
  const id = useId();
  // One id per dialog open: a retry of this form replays instead of applying twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState("");
  const [teamId, setTeamId] = useState(tie.decided?.teamId ?? "");
  const [invalid, setInvalid] = useState<readonly ("reason" | "team")[]>([]);
  const [failure, setFailure] = useState<SwissCommandRecovery | null>(null);
  const [pending, setPending] = useState<"resolve" | "clear" | null>(null);
  // After an unknown outcome, only the same request can replay it: the form is frozen.
  const [uncertain, setUncertain] = useState<"resolve" | "clear" | null>(null);
  const items = tie.candidates.map((team) => ({
    value: team.teamId,
    label: team.name ?? t("fixture.side.unknownTeam"),
  }));

  async function submit(action: "resolve" | "clear") {
    if (busy.current) return;
    setFailure(null);
    const trimmed = reason.trim();
    const missing = [
      ...(action === "resolve" && !teamId ? (["team"] as const) : []),
      ...(trimmed ? [] : (["reason"] as const)),
    ];
    if (missing.length > 0) {
      setInvalid(missing);
      return;
    }
    setInvalid([]);
    busy.current = true;
    setPending(action);
    try {
      await commands.resolve(fixturePlanId, tie.encounterId, {
        side: tie.side,
        teamId: action === "resolve" ? teamId : null,
        reason: trimmed,
        requestId,
      });
      busy.current = false;
      const chosen = items.find((item) => item.value === teamId)?.label ?? "";
      onNotice({
        tone: "success",
        text:
          action === "resolve" ? t("fixture.tie.done", { team: chosen }) : t("fixture.tie.cleared"),
      });
      onClose();
    } catch (cause) {
      busy.current = false;
      const recovery = fixtureTieRecovery(cause instanceof FutrobApiError ? cause : null);
      if (recovery.draft === "close") {
        onNotice({ tone: "warning", text: swissRecoveryText(recovery, t) });
        onClose();
        return;
      }
      if (recovery.uncertain) setUncertain(action);
      setFailure(recovery);
    } finally {
      setPending(null);
    }
  }

  const teamInvalid = invalid.includes("team") || failure?.field === "team";
  const place = tiePlaceLabel(tie, t);
  return (
    <form
      aria-busy={pending !== null}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit(uncertain ?? "resolve");
      }}
    >
      <AlertDialogHeader icon={<TrophyIcon size={21} />} tone="primary">
        <AlertDialogTitle>{t("fixture.tie.dialogTitle", { place })}</AlertDialogTitle>
        <AlertDialogDescription>
          {t("fixture.tie.pending", { place, teams: fixtureTieTeamsLabel(tie.candidates, t) })}.{" "}
          {t("fixture.tie.dialogDescription")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div {...applyStyles(styles.dialogFields)}>
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{swissRecoveryText(failure, t)}</AlertDescription>
          </Alert>
        ) : null}
        <Field disabled={pending !== null || uncertain !== null} invalid={teamInvalid}>
          <FieldLabel htmlFor={`${id}-team`}>{t("fixture.tie.team")}</FieldLabel>
          <OptionSelect
            disabled={pending !== null || uncertain !== null}
            items={items}
            onValueChange={(value) => {
              if (value === null) return;
              setTeamId(value);
              setInvalid((current) => current.filter((entry) => entry !== "team"));
            }}
            value={teamId || null}
            aria-invalid={teamInvalid}
            id={`${id}-team`}
            teamOptions
            placeholder={t("fixture.tie.teamPlaceholder")}
          />
          {invalid.includes("team") ? (
            <FieldError match>{t("fixture.tie.teamRequired")}</FieldError>
          ) : null}
        </Field>
        <Field
          disabled={pending !== null || uncertain !== null}
          invalid={invalid.includes("reason")}
        >
          <FieldLabel htmlFor={`${id}-reason`}>{t("fixture.action.reason")}</FieldLabel>
          <Textarea
            aria-invalid={invalid.includes("reason")}
            id={`${id}-reason`}
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              setInvalid((current) => current.filter((entry) => entry !== "reason"));
            }}
            required
            rows={3}
            value={reason}
          />
          {invalid.includes("reason") ? (
            <FieldError match>{t("fixture.action.reasonRequired")}</FieldError>
          ) : null}
        </Field>
      </div>
      <AlertDialogFooter className={styles.footer}>
        <AlertDialogCancel disabled={pending !== null} render={<Button dense variant="ghost" />}>
          {t("common.cancel")}
        </AlertDialogCancel>
        {tie.decided && uncertain !== "resolve" ? (
          <Button
            dense
            disabled={pending !== null}
            onClick={() => void submit("clear")}
            type="button"
            variant="outline"
          >
            {t("fixture.tie.clear")}
          </Button>
        ) : null}
        {uncertain !== "clear" ? (
          <Button dense disabled={pending !== null} type="submit">
            {t("fixture.tie.confirm")}
          </Button>
        ) : null}
      </AlertDialogFooter>
    </form>
  );
}
