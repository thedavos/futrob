"use client";

import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import type { EditFixtureEncounterRequest } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { fixtureSideLabel } from "./competition-fixture-labels.ts";
import { styles } from "./competition-fixture-page.styles.ts";
import type { CompetitionFixtureView, FixtureEncounterView } from "./competition-fixture-view.ts";
import {
  encounterEditDefaults,
  encounterPairingTeams,
  isEditableEncounter,
  validateEncounterEdit,
  type EncounterEditField,
  type EncounterEditValues,
} from "./fixture-encounter-edit-model.ts";
import type { FixtureNotice } from "./fixture-generate-form.tsx";
import {
  swissCommandRecovery,
  swissRecoveryText,
  type FixtureCommands,
  type SwissCommandRecovery,
} from "./swiss-fixture-commands.ts";

type FixtureEditor = {
  readonly view: CompetitionFixtureView;
  readonly commands: Pick<FixtureCommands, "editEncounter">;
  readonly onNotice: (notice: FixtureNotice) => void;
};

const FixtureEditorContext = createContext<FixtureEditor | null>(null);

/** Offers «Editar» beside every Encounter of the calendar below; absent, the calendar only reads. */
export function FixtureEditorProvider({
  children,
  editor,
}: {
  readonly children: ReactNode;
  readonly editor: FixtureEditor | null;
}) {
  return <FixtureEditorContext value={editor}>{children}</FixtureEditorContext>;
}

/**
 * An Encounter row with its edit action beside it, never inside the link. Readers, byes and
 * Encounters closed without result keep the row as it was.
 */
export function EditableEncounter({
  children,
  encounter,
}: {
  readonly children: ReactNode;
  readonly encounter: FixtureEncounterView;
}) {
  const editor = useContext(FixtureEditorContext);
  if (!editor || !isEditableEncounter(encounter)) return children;
  return (
    <div {...applyStyles(styles.editableRow)}>
      {children}
      <EncounterEditDialog editor={editor} encounter={encounter} />
    </div>
  );
}

function EncounterEditDialog({
  editor,
  encounter,
}: {
  readonly editor: FixtureEditor;
  readonly encounter: FixtureEncounterView;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const home = fixtureSideLabel(encounter.home, t);
  const away = fixtureSideLabel(encounter.away, t);
  return (
    <Dialog
      onOpenChange={(next) => {
        if (next || !busy.current) setOpen(next);
      }}
      open={open}
    >
      <DialogTrigger
        render={<Button aria-label={t("fixture.edit.trigger", { home, away })} variant="ghost" />}
      >
        <PencilSimpleIcon aria-hidden="true" />
        {t("fixture.edit.action")}
      </DialogTrigger>
      <DialogContent>
        {/* The popup unmounts on close, so every open starts clean with its own request id. */}
        <EncounterEditForm
          away={away}
          busy={busy}
          editor={editor}
          encounter={encounter}
          home={home}
          onClose={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function EncounterEditForm({
  away,
  busy,
  editor,
  encounter,
  home,
  onClose,
}: {
  readonly away: string;
  readonly busy: { current: boolean };
  readonly editor: FixtureEditor;
  readonly encounter: FixtureEncounterView;
  readonly home: string;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const { view } = editor;
  // A retry resends exactly what was sent, with its id, so it replays instead of applying twice
  // even once the calendar rereads the saved kickoff. A field changed after a send is a
  // different edit, which takes its own id.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const sent = useRef<EditFixtureEncounterRequest | null>(null);
  const [values, setValues] = useState(() => encounterEditDefaults(encounter, view.timeZone));
  const [invalid, setInvalid] = useState<readonly EncounterEditField[]>([]);
  const [failure, setFailure] = useState<SwissCommandRecovery | null>(null);
  const [pending, setPending] = useState(false);
  const pairing = encounterPairingTeams(view, encounter.id);
  const teamItems = (pairing ?? []).map((team) => ({
    value: team.teamId,
    label: team.name ?? t("fixture.side.unknownTeam"),
  }));

  const field = (name: keyof EncounterEditValues, value: string) => {
    if (sent.current) {
      sent.current = null;
      setRequestId(crypto.randomUUID());
    }
    setValues((current) => ({ ...current, [name]: value }));
    const cleared: EncounterEditField =
      name === "homeTeamId" || name === "awayTeamId" ? "pairing" : name;
    setInvalid((current) => current.filter((entry) => entry !== cleared && entry !== "unchanged"));
  };

  async function submit() {
    if (busy.current) return;
    setFailure(null);
    let request = sent.current;
    if (!request) {
      const validation = validateEncounterEdit({
        values,
        encounter,
        timeZone: view.timeZone,
        pairing,
        requestId,
      });
      if (!validation.ok) {
        setInvalid(validation.invalid);
        return;
      }
      request = validation.request;
    }
    setInvalid([]);
    busy.current = true;
    sent.current = request;
    setPending(true);
    try {
      await editor.commands.editEncounter(view.fixturePlanId, encounter.id, request);
      busy.current = false;
      editor.onNotice({ tone: "success", text: t("fixture.edit.done") });
      onClose();
    } catch (cause) {
      busy.current = false;
      const recovery = swissCommandRecovery(cause instanceof FutrobApiError ? cause : null, "edit");
      if (recovery.draft === "close") {
        editor.onNotice({ tone: "warning", text: swissRecoveryText(recovery, t) });
        onClose();
        return;
      }
      setFailure(recovery);
    } finally {
      setPending(false);
    }
  }

  const sideSelect = (side: "homeTeamId" | "awayTeamId", label: string) => (
    <Field disabled={pending} invalid={invalid.includes("pairing")}>
      <FieldLabel htmlFor={`${id}-${side}`}>{label}</FieldLabel>
      <Select
        disabled={pending}
        items={teamItems}
        onValueChange={(value) => {
          if (value !== null) field(side, String(value));
        }}
        value={values[side] || null}
      >
        <SelectTrigger aria-invalid={invalid.includes("pairing")} id={`${id}-${side}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {teamItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {side === "awayTeamId" && invalid.includes("pairing") ? (
        <FieldError match>{t("fixture.edit.pairingInvalid")}</FieldError>
      ) : null}
    </Field>
  );

  return (
    <form
      aria-busy={pending}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("fixture.edit.title")}</DialogTitle>
        <DialogDescription>{t("fixture.edit.description", { home, away })}</DialogDescription>
      </DialogHeader>
      <div {...applyStyles(styles.dialogFields)}>
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{swissRecoveryText(failure, t)}</AlertDescription>
          </Alert>
        ) : null}
        <Field disabled={pending} invalid={invalid.includes("startsAt")}>
          <FieldLabel htmlFor={`${id}-start`}>{t("fixture.edit.start")}</FieldLabel>
          <Input
            aria-describedby={`${id}-start-zone`}
            aria-invalid={invalid.includes("startsAt")}
            id={`${id}-start`}
            onChange={(event) => field("startsAt", event.target.value)}
            required
            type="datetime-local"
            value={values.startsAt}
          />
          <FieldDescription id={`${id}-start-zone`}>
            {t("fixture.timeZone", { zone: view.timeZone })}
          </FieldDescription>
          {invalid.includes("startsAt") ? (
            <FieldError match>{t("fixture.edit.startInvalid")}</FieldError>
          ) : null}
        </Field>
        {pairing ? (
          <>
            {sideSelect("homeTeamId", t("encounter.side.home"))}
            {sideSelect("awayTeamId", t("encounter.side.away"))}
          </>
        ) : (
          <Caption as="p">{t("fixture.edit.pairingLocked")}</Caption>
        )}
        <Field disabled={pending} invalid={invalid.includes("reason")}>
          <FieldLabel htmlFor={`${id}-reason`}>{t("fixture.action.reason")}</FieldLabel>
          <Textarea
            aria-invalid={invalid.includes("reason")}
            id={`${id}-reason`}
            maxLength={500}
            onChange={(event) => field("reason", event.target.value)}
            required
            rows={3}
            value={values.reason}
          />
          {invalid.includes("reason") ? (
            <FieldError match>{t("fixture.action.reasonRequired")}</FieldError>
          ) : null}
        </Field>
        {invalid.includes("unchanged") ? (
          <Caption as="p" role="alert">
            {t("fixture.edit.unchanged")}
          </Caption>
        ) : null}
      </div>
      <DialogFooter className={styles.footer}>
        <DialogClose disabled={pending} render={<Button variant="ghost" />}>
          {t("common.cancel")}
        </DialogClose>
        <Button disabled={pending} type="submit">
          {t("fixture.edit.confirm")}
        </Button>
      </DialogFooter>
    </form>
  );
}
