import { FixtureEditFields } from "./fixture-edit-fields.tsx";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { fixtureReturnSearch } from "./fixture-calendar-search.ts";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  TrophyIcon,
  EyeIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react";
import type { EditFixtureEncounterRequest } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  vis,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuActionsTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { editStyles, FixturePair, FixtureEditSummary } from "./fixture-edit-summary.tsx";
import { fixtureRoundLabel, fixtureSideLabel } from "./competition-fixture-labels.ts";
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
  readonly competitionName?: string;
  readonly view: CompetitionFixtureView;
  readonly commands: Pick<FixtureCommands, "editEncounter">;
  readonly onNotice: (notice: FixtureNotice) => void;
};

const FixtureEditorContext = createContext<FixtureEditor | null>(null);

/** Only schedule managers get the encounter actions menu. */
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
  featured = false,
  encounter,
  organizationId,
  competitionId,
}: {
  readonly children: ReactNode;
  readonly featured?: boolean;
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounter: FixtureEncounterView;
}) {
  const editor = useContext(FixtureEditorContext);
  if (!editor || !isEditableEncounter(encounter)) return children;
  const actions = (
    <EncounterActions
      editor={editor}
      encounter={encounter}
      params={{ orgId: organizationId, competitionId, encounterId: encounter.id }}
    />
  );
  if (featured) {
    return (
      <div {...applyStyles(styles.featuredEditor)}>
        {children}
        <div {...applyStyles(styles.featuredMenu)}>{actions}</div>
      </div>
    );
  }
  return (
    <div {...applyStyles(styles.editableRow, editor.view.swiss && styles.swissEditor)}>
      {children}
      {actions}
    </div>
  );
}

function EncounterActions({
  params,
  editor,
  encounter,
}: {
  readonly params: { orgId: string; competitionId: string; encounterId: string };
  readonly editor: FixtureEditor;
  readonly encounter: FixtureEncounterView;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const home = fixtureSideLabel(encounter.home, t);
  const away = fixtureSideLabel(encounter.away, t);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuActionsTrigger
          label={t("fixture.actions.for", { home, away })}
          ref={trigger}
        />
        <DropdownMenuContent align="end" contextLabel={home + " " + t("encounter.vs") + " " + away}>
          <DropdownMenuItem
            render={
              <Link
                params={params}
                from="/orgs/$orgId/competitions/$competitionId/fixture"
                search={fixtureReturnSearch}
                to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
              />
            }
          >
            <EyeIcon aria-hidden="true" />
            {t("fixture.actions.view")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen(true)}>
            <PencilSimpleIcon aria-hidden="true" />
            {t("fixture.edit.title")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        onOpenChange={(next) => {
          if (next || !busy.current) setOpen(next);
        }}
        open={open}
      >
        <DialogContent finalFocus={trigger} closeLabel={t("common.close")}>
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
    </>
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
  const [review, setReview] = useState<EditFixtureEncounterRequest | null>(null);
  const round = view.stages
    .flatMap((stage) => stage.rounds)
    .find((item) => item.encounters.some((row) => row.id === encounter.id));
  const pairing = encounterPairingTeams(view, encounter.id);
  const teamItems = (pairing ?? []).map((team) => ({
    value: team.teamId,
    label: team.name ?? t("fixture.side.unknownTeam"),
  }));

  const selectedHome = teamItems.find((team) => team.value === values.homeTeamId)?.label ?? home;
  const selectedAway = teamItems.find((team) => team.value === values.awayTeamId)?.label ?? away;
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
    let request = review ?? sent.current;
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
    if (!review) {
      setReview(request);
      return;
    }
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

  return (
    <form
      {...applyStyles(editStyles.form)}
      aria-busy={pending}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <div {...applyStyles(editStyles.meta)}>
          <TrophyIcon aria-hidden="true" size={16} {...applyStyles(editStyles.icon)} />
          {[editor.competitionName, round && fixtureRoundLabel(round.name, t)]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <DialogTitle aria-live="polite">
          {review ? t("fixture.edit.review") : t("fixture.edit.title")}
        </DialogTitle>
        <DialogDescription className={vis.srOnly}>
          {t("fixture.edit.description", { home, away })}
        </DialogDescription>
      </DialogHeader>
      <DialogBody key={review ? "review" : "edit"}>
        <div {...applyStyles(editStyles.fields)}>
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{swissRecoveryText(failure, t)}</AlertDescription>
            </Alert>
          ) : null}
          {review ? (
            <>
              <FixturePair home={selectedHome} away={selectedAway} />
              <FixtureEditSummary
                request={review}
                previousStart={encounter.scheduledStartAt}
                timeZone={view.timeZone}
                previousTeams={[home, away].join(" " + t("encounter.vs") + " ")}
                nextTeams={[selectedHome, selectedAway].join(" " + t("encounter.vs") + " ")}
              />
            </>
          ) : (
            <FixtureEditFields
              home={selectedHome}
              away={selectedAway}
              field={field}
              timeZone={view.timeZone}
              values={values}
              invalid={invalid}
              teamItems={pairing ? teamItems : null}
            />
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        {review ? (
          <Button
            type="button"
            disabled={pending}
            dense
            variant="ghost"
            onClick={() => {
              setReview(null);
              setFailure(null);
            }}
          >
            <ArrowLeftIcon aria-hidden="true" size={16} />
            {t("common.edit")}
          </Button>
        ) : (
          <DialogClose disabled={pending} render={<Button dense variant="ghost" />}>
            {t("common.cancel")}
          </DialogClose>
        )}
        <Button
          dense
          className={editStyles.action}
          disabled={pending}
          focusableWhenDisabled
          type="submit"
        >
          {review ? (
            <>
              <CheckIcon aria-hidden="true" size={16} />
              {t("fixture.edit.confirm")}
            </>
          ) : (
            <>
              {t("fixture.edit.review")}
              <ArrowRightIcon aria-hidden="true" size={16} />
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
