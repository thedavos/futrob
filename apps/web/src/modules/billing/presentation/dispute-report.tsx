import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DisputeRow } from "@futrob/api-contracts";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  DownloadSimpleIcon,
  NotePencilIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Checkbox,
  Field,
  FieldLabel,
  Textarea,
  typography,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { styles } from "./plan-admin.styles.ts";
import { ui } from "./dispute-center.styles.ts";
import { useDisputeCommand } from "./dispute-command.ts";

export function Report({ row, expired }: { row: DisputeRow; expired: boolean }) {
  const { provider, externalId } = row;
  const selected = { provider, externalId };
  const { t, locale } = useI18n();
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  const [review, setReview] = useState("");
  const [approval, setApproval] = useState("");
  const write = useDisputeCommand();
  const query = useQuery({
    queryKey: queryKeys.billing.disputeReport(selected),
    meta: { requiresFreshAccess: true },
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await browserSdkClient().billing.dispute(
        { action: "report", ...selected },
        { signal },
      );
      if (result.kind !== "report") throw new Error("Expected evidence");
      return result;
    },
  });
  const report = query.data;
  if (query.isError)
    return (
      <RetryAlert t={t} message={t("billing.disputes.error")} retry={() => void query.refetch()} />
    );
  if (!report) return <Caption>{t("billing.loading")}</Caption>;
  const eligible =
    report.canSubmit &&
    provider === "stripe" &&
    row.status === "open" &&
    !row.submitted &&
    !expired &&
    (!row.deadline || Date.parse(row.deadline) > query.dataUpdatedAt);
  const reviewing = eligible && review === report.digest;
  const busy = write.isPending || query.isFetching;
  const approved = reviewing && approval === report.digest && note === null && !busy;
  function goBack() {
    setReview("");
    setApproval("");
    setNote(null);
    write.reset();
  }
  return (
    <section {...applyStyles(styles.stack)} aria-labelledby={id}>
      <div {...applyStyles(styles.footer)}>
        <div>
          <h3 id={id} {...applyStyles(typography.title)}>
            {t(reviewing ? "billing.disputes.sentText" : "billing.disputes.proof")}
          </h3>
          <Caption>
            {row.reference ?? t("billing.disputes.missing")}
            {row.deadline &&
              " · " +
                t("billing.disputes.due") +
                " · " +
                new Date(row.deadline).toLocaleString(locale)}
          </Caption>
        </div>
        <Button
          dense
          variant="outline"
          disabled={busy}
          onClick={() => write.mutate({ action: "pdf", ...selected })}
        >
          <DownloadSimpleIcon aria-hidden size={16} />
          {t("billing.disputes.pdf")}
        </Button>
      </div>
      <div {...applyStyles(typography.body)}>
        {t(
          report.recommendation === "review"
            ? "billing.disputes.check"
            : `billing.disputes.${report.recommendation}`,
        )}
      </div>
      <div tabIndex={0} {...applyStyles(ui.paper, typography.body)}>
        {report.text}
      </div>
      {review && !reviewing && (
        <Alert variant="warning">
          <AlertDescription>{t("billing.disputes.changed")}</AlertDescription>
        </Alert>
      )}
      {write.isError && (
        <Alert variant="destructive">
          <AlertDescription>{t("billing.disputes.error")}</AlertDescription>
        </Alert>
      )}
      {reviewing ? (
        <>
          <Field className={ui.pair}>
            <Checkbox
              id={id + "-confirm"}
              disabled={busy}
              checked={approval === report.digest}
              onCheckedChange={(checked) => setApproval(checked ? report.digest : "")}
            />
            <FieldLabel htmlFor={id + "-confirm"}>{t("billing.disputes.approve")}</FieldLabel>
          </Field>
          <div {...applyStyles(styles.footer)}>
            <Button dense variant="ghost" onClick={goBack} disabled={write.isPending}>
              <ArrowLeftIcon aria-hidden size={16} />
              {t("common.back")}
            </Button>
            <Button
              dense
              disabled={!approved}
              onClick={() => {
                if (!approved) return;
                setApproval("");
                setReview("");
                write.mutate({
                  action: "submit",
                  ...selected,
                  approved: true,
                  digest: report.digest,
                });
              }}
            >
              <PaperPlaneTiltIcon size={16} aria-hidden />
              {t("billing.disputes.send")}
            </Button>
          </div>
        </>
      ) : note !== null ? (
        <>
          <Field>
            <FieldLabel htmlFor={id + "-note"}>{t("billing.disputes.note")}</FieldLabel>
            <Textarea
              id={id + "-note"}
              maxLength={1000}
              value={note}
              disabled={write.isPending}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div {...applyStyles(ui.buttons)}>
            <Button dense variant="ghost" onClick={goBack} disabled={write.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              dense
              disabled={!note.trim() || busy}
              onClick={() =>
                write.mutate(
                  { action: "note", ...selected, detail: note.trim() },
                  { onSuccess: () => setNote(null) },
                )
              }
            >
              {t("billing.disputes.save")}
            </Button>
          </div>
        </>
      ) : (
        <div {...applyStyles(styles.footer)}>
          <Button
            dense
            variant="ghost"
            disabled={busy}
            onClick={() => {
              goBack();
              setNote("");
            }}
          >
            <NotePencilIcon size={16} aria-hidden />
            {t("billing.disputes.noteButton")}
          </Button>
          {eligible && (
            <Button
              dense
              disabled={busy}
              onClick={() => {
                goBack();
                setReview(report.digest);
              }}
            >
              {t("billing.disputes.reviewSend")}
              <ArrowRightIcon aria-hidden size={16} />
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
