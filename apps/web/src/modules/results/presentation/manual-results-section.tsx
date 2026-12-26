import type { EncounterViewDto, ManualCandidateDto } from "@futrob/api-contracts";
import { slotOf, type SlotAssignments } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Badge,
  Button,
  Caption,
  Card,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Heading,
  SectionTitle,
} from "@futrob/ui";
import {
  ArrowsClockwiseIcon,
  LockIcon,
  SealCheckIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { Notice } from "./encounter-candidates.tsx";
import { EncounterCandidateRowsSkeleton } from "./encounter-page-skeleton.tsx";
import { styles as page } from "./encounter-page.styles.ts";
import { TeamScoreLine, type Formats } from "./encounter-parts.tsx";
import { ManualCaptureForm } from "./manual-capture-form.tsx";
import { ManualResultDetail } from "./manual-result-detail.tsx";
import type { ManualResults } from "./manual-results-context.tsx";
import { manualCandidateKey } from "./manual-results-model.ts";
import { styles } from "./manual-results.styles.ts";

export type ManualResultsSectionProps = {
  /** Set only when the reader speaks for a Team that can propose or answer now. */
  readonly capture: {
    readonly teamId: string;
    readonly alternative: boolean;
    readonly onCaptured: (candidates: readonly ManualCandidateDto[]) => void;
  } | null;
  readonly approvedAssignments: SlotAssignments | null;
  readonly formats: Formats;
  readonly manual: ManualResults;
  readonly onInteract: () => void;
  readonly proposedAssignments: SlotAssignments | null;
  readonly t: Translator;
  readonly view: EncounterViewDto;
};

/** The evidence side of a competition without EA: the entry form and the scores entered. */
export function ManualResultsSection(props: ManualResultsSectionProps) {
  const { capture, formats, manual, onInteract, proposedAssignments, t } = props;
  const { read } = manual;
  if (read.kind !== "ready" || !capture) return <EnteredScores {...props} />;
  const form = (
    <ManualCaptureForm
      key={capture.teamId}
      actor={{ teamId: capture.teamId }}
      answering={capture.alternative ? proposedAssignments : null}
      data={read.data}
      formats={formats}
      label={t(
        capture.alternative ? "encounter.manual.form.alternative" : "encounter.manual.form.title",
      )}
      manual={manual}
      submitLabel={t("encounter.manual.form.submit")}
      onCaptured={capture.onCaptured}
      onInteract={onInteract}
    />
  );
  return (
    <div {...applyStyles(page.column)}>
      {capture.alternative ? (
        <Card aria-label={t("encounter.manual.form.alternative")} className={page.panelCard}>
          <Collapsible>
            <CollapsibleTrigger>{t("encounter.manual.form.alternative")}</CollapsibleTrigger>
            <CollapsibleContent>
              <div {...applyStyles(styles.operator)}>
                <Caption>{t("encounter.manual.form.alternativeDescription")}</Caption>
                {form}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </Card>
      ) : (
        <Card aria-labelledby="encounter-capture" className={page.panelCard}>
          <div {...applyStyles(page.sectionCopy)}>
            <SectionTitle id="encounter-capture">{t("encounter.manual.form.title")}</SectionTitle>
            <Caption>{t("encounter.manual.form.description")}</Caption>
          </div>
          {form}
        </Card>
      )}
      {read.data.candidates.length > 0 ? <EnteredScores {...props} /> : null}
    </div>
  );
}

function EnteredScores({
  approvedAssignments,
  manual,
  proposedAssignments,
  t,
  view,
}: ManualResultsSectionProps) {
  const { read } = manual;
  return (
    <Card aria-labelledby="encounter-candidates" className={page.panelCard}>
      <div {...applyStyles(page.sectionHead)}>
        <div {...applyStyles(page.sectionCopy)}>
          <SectionTitle id="encounter-candidates">{t("encounter.candidates.title")}</SectionTitle>
          <Caption>{t("encounter.candidates.description")}</Caption>
        </div>
        {read.kind === "ready" ? (
          <Button disabled={read.refreshing} variant="ghost" onClick={read.refresh}>
            <ArrowsClockwiseIcon aria-hidden="true" />
            {t(
              read.refreshing ? "encounter.candidates.refreshing" : "encounter.candidates.refresh",
            )}
          </Button>
        ) : null}
      </div>
      {read.kind === "loading" ? (
        <div aria-busy="true">
          <EncounterCandidateRowsSkeleton />
        </div>
      ) : null}
      {read.kind === "forbidden" ? (
        <Notice
          description={t("encounter.candidates.forbidden.description")}
          icon={<LockIcon aria-hidden="true" size={24} />}
          title={t("encounter.candidates.forbidden.title")}
        />
      ) : null}
      {read.kind === "error" ? (
        <RetryAlert message={t("encounter.candidates.error")} retry={read.retry} t={t} />
      ) : null}
      {read.kind === "ready" && read.refreshFailed ? (
        <Alert variant="warning">
          <AlertDescription>{t("encounter.candidates.refreshFailed")}</AlertDescription>
        </Alert>
      ) : null}
      {read.kind === "ready" && read.data.candidates.length === 0 ? (
        <Notice
          description={t("encounter.candidates.empty.description")}
          icon={<SoccerBallIcon aria-hidden="true" size={24} />}
          title={t("encounter.candidates.empty.title")}
        />
      ) : null}
      {read.kind === "ready" && read.data.candidates.length > 0 ? (
        <ul aria-label={t("encounter.candidates.list")} {...applyStyles(page.list)}>
          {read.data.candidates.map((candidate, index) => {
            const key = manualCandidateKey(candidate);
            const official = approvedAssignments && slotOf(approvedAssignments, key) !== null;
            const proposed = proposedAssignments && slotOf(proposedAssignments, key) !== null;
            return (
              <li key={key} {...applyStyles(page.row, index === 0 && page.rowFirst)}>
                <div {...applyStyles(page.rowTop)}>
                  <Heading as="h3">
                    {t("encounter.slot.label", { slot: candidate.officialSlot })}
                  </Heading>
                  {official ? (
                    <Badge variant="approved">
                      <SealCheckIcon aria-hidden="true" />
                      {t("encounter.manual.badge.official")}
                    </Badge>
                  ) : proposed ? (
                    <Badge variant="info">{t("encounter.manual.badge.proposed")}</Badge>
                  ) : null}
                </div>
                <TeamScoreLine
                  score={{ home: candidate.home.goals, away: candidate.away.goals }}
                  view={view}
                />
                <ManualResultDetail candidateKey={key} timeZone={view.competition.timeZone} />
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}
