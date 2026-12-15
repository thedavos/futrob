import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MS_PER_DAY } from "@futrob/shared-kernel";
import { disputeCommandSchema, type DisputeCommand, type DisputeRow } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  Body,
  Button,
  Caption,
  Card,
  CardHeader,
  CardContent,
  Heading,
  Checkbox,
  Field,
  FieldLabel,
  Input,
  Textarea,
  ChoiceGroup,
  ChoiceGroupItem,
  ChoiceGroupIndicator,
  applyStyles,
  typography,
} from "@futrob/ui";
import { useIsSuperuser } from "@/shared/presentation/permissions/index.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { styles } from "./plan-admin.styles.ts";

const providers = ["stripe", "paddle", "culqi"] as const;
const states = ["open", "review", "won", "lost", "closed", "refund"] as const;
type Selected = Pick<DisputeRow, "provider" | "externalId">;

export function DisputeCenter() {
  const access = useIsSuperuser();
  const { t } = useI18n();
  return (
    <PageScaffold page="admin.billing" width="wide">
      {access.loading ? (
        <Caption>{t("billing.admin.checkingAccess")}</Caption>
      ) : access.allowed && !access.unavailable ? (
        <Register />
      ) : (
        <Body>{t("billing.forbidden.title")}</Body>
      )}
    </PageScaffold>
  );
}

function Register() {
  const { t, locale } = useI18n();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Selected | null>(null);
  const query = useQuery({
    queryKey: queryKeys.billing.disputeList(offset),
    gcTime: 0,
    refetchInterval: 60000,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await browserSdkClient().billing.dispute(
        { action: "list", offset },
        { signal },
      );
      if (result.kind !== "list") throw new Error("Expected register");
      return result;
    },
  });
  return (
    <div {...applyStyles(styles.body)}>
      <Heading className={typography.title}>{t("billing.disputes.title")}</Heading>
      <ManualEntry />
      {query.isError ? (
        <Alert variant="warning">
          <AlertDescription>{t("billing.disputes.error")}</AlertDescription>
        </Alert>
      ) : (
        <>
          {query.isPending ? <Caption>{t("billing.loading")}</Caption> : null}
          {query.data?.cases.length === 0 ? <Body>{t("billing.disputes.empty")}</Body> : null}
          {query.data?.cases.map((row) => {
            const active =
              selected?.externalId === row.externalId && selected.provider === row.provider;
            return (
              <Card key={row.provider + ":" + row.externalId}>
                <CardHeader className={styles.header}>
                  <Heading className={typography.title}>
                    {row.provider} · {row.externalId} · {t(`billing.disputes.${row.status}`)}
                  </Heading>
                </CardHeader>
                <CardContent className={styles.content}>
                  <Body>
                    {row.reason} · {row.reference ?? t("billing.disputes.missing")}
                  </Body>
                  <Body>
                    {t("billing.disputes.charge")} ·{" "}
                    {new Intl.NumberFormat(locale, {
                      style: "currency",
                      currency: row.currency,
                    }).format(row.amount / 100)}
                  </Body>
                  {row.deadline ? (
                    <Caption>
                      {t("billing.disputes.due")} · {new Date(row.deadline).toLocaleString(locale)}
                    </Caption>
                  ) : null}
                  {row.submitted ? (
                    <Caption>{t("billing.disputes.submitted")}</Caption>
                  ) : row.status === "open" &&
                    row.deadline &&
                    Date.parse(row.deadline) - query.dataUpdatedAt <= 3 * MS_PER_DAY ? (
                    <Alert variant="warning">
                      <AlertDescription>{t("billing.disputes.urgent")}</AlertDescription>
                    </Alert>
                  ) : null}
                  <Button
                    variant="outline"
                    aria-expanded={active}
                    onClick={() =>
                      setSelected(
                        active ? null : { provider: row.provider, externalId: row.externalId },
                      )
                    }
                  >
                    {t("billing.disputes.report")}
                  </Button>
                  {active && selected ? <Report selected={selected} /> : null}
                </CardContent>
              </Card>
            );
          })}
        </>
      )}
      <div {...applyStyles(styles.actions)}>
        <Button variant="outline" disabled={offset === 0} onClick={() => setOffset(offset - 50)}>
          {t("billing.disputes.prev")}
        </Button>
        <Button
          variant="outline"
          disabled={!query.data?.more}
          onClick={() => setOffset(offset + 50)}
        >
          {t("billing.disputes.next")}
        </Button>
      </div>
    </div>
  );
}

function useWrite() {
  const client = useQueryClient();
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (input: DisputeCommand) => {
      const response = await browserSdkClient().billing.dispute(input);
      if (response.kind === "pdf") {
        const anchor = document.createElement("a");
        anchor.href = "data:application/pdf;base64," + response.base64;
        anchor.download = "Futrob-evidence.pdf";
        anchor.click();
      }
    },
    onSuccess: (_, input) =>
      input.action === "pdf"
        ? undefined
        : client.invalidateQueries({ queryKey: queryKeys.billing.disputes() }),
  });
}

function Report({ selected }: { selected: Selected }) {
  const { t } = useI18n();
  const id = useId();
  const [note, setNote] = useState("");
  const [approval, setApproval] = useState("");
  const write = useWrite();
  const query = useQuery({
    queryKey: queryKeys.billing.disputeReport(selected),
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
  if (query.isError) return <Body>{t("billing.disputes.error")}</Body>;
  if (!report) return <Caption>{t("billing.loading")}</Caption>;
  return (
    <>
      <Body>
        {t(
          report.recommendation === "review"
            ? "billing.disputes.check"
            : `billing.disputes.${report.recommendation}`,
        )}
      </Body>
      <div {...applyStyles(styles.report)}>{report.text}</div>
      <Button
        variant="outline"
        disabled={write.isPending}
        onClick={() => write.mutate({ action: "pdf", ...selected })}
      >
        {t("billing.disputes.pdf")}
      </Button>
      <Field>
        <FieldLabel htmlFor={id}>{t("billing.disputes.note")}</FieldLabel>
        <Textarea
          id={id}
          value={note}
          maxLength={1000}
          onChange={(e) => {
            setApproval("");
            setNote(e.target.value);
          }}
        />
      </Field>
      <Button
        disabled={!note.trim() || write.isPending}
        onClick={() =>
          write.mutate(
            { action: "note", ...selected, detail: note },
            { onSuccess: () => setNote("") },
          )
        }
      >
        {t("billing.disputes.save")}
      </Button>
      {report.canSubmit ? (
        <>
          <Field className={styles.actions}>
            <Checkbox
              id={id + "confirm"}
              checked={approval === report.digest}
              onCheckedChange={(checked) => setApproval(checked ? report.digest : "")}
            />
            <FieldLabel htmlFor={id + "confirm"}>{t("billing.disputes.approve")}</FieldLabel>
          </Field>
          <Button
            disabled={
              note !== "" || approval !== report.digest || write.isPending || query.isFetching
            }
            onClick={() => {
              setApproval("");
              write.mutate({
                action: "submit",
                ...selected,
                approved: true,
                digest: report.digest,
              });
            }}
          >
            {t("billing.disputes.send")}
          </Button>
        </>
      ) : null}
      {write.isError ? <Body>{t("billing.disputes.error")}</Body> : null}
      {write.isSuccess && write.variables.action !== "pdf" ? (
        <Caption>{t("billing.disputes.success")}</Caption>
      ) : null}
    </>
  );
}

function ManualEntry() {
  const { t } = useI18n();
  const id = useId();
  const write = useWrite();
  const [invalid, setInvalid] = useState(false);
  const [provider, setProvider] = useState("culqi");
  const [status, setStatus] = useState("open");
  return (
    <Card>
      <CardContent className={styles.header}>
        <details>
          <summary>{t("billing.disputes.new")}</summary>
          <form
            {...applyStyles(styles.form)}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const fields = new FormData(form);
              const data = {
                externalId: fields.get("externalId"),
                reason: fields.get("reason"),
                reference: fields.get("reference"),
              };
              const deadline = fields.get("deadline");
              const currency = fields.get("currency");
              if (deadline instanceof File || currency instanceof File) return;
              const due = deadline;
              const parsed = disputeCommandSchema.safeParse({
                ...data,
                provider,
                status,
                action: "record",
                amount: Number(fields.get("amount")),
                currency: currency?.toUpperCase(),
                deadline: due ? new Date(due).toISOString() : undefined,
              });
              setInvalid(!parsed.success);
              if (parsed.success) write.mutate(parsed.data, { onSuccess: () => form.reset() });
            }}
          >
            <Caption>{t("billing.disputes.recordHint")}</Caption>
            <fieldset {...applyStyles(styles.choices)}>
              <legend>{t("billing.disputes.provider")}</legend>
              <ChoiceGroup value={provider} onValueChange={(value) => setProvider(String(value))}>
                {providers.map((item) => (
                  <ChoiceGroupItem appearance="pill" key={item} value={item}>
                    <ChoiceGroupIndicator />
                    {item}
                  </ChoiceGroupItem>
                ))}
              </ChoiceGroup>
            </fieldset>
            <fieldset {...applyStyles(styles.choices)}>
              <legend>{t("billing.disputes.status")}</legend>
              <ChoiceGroup value={status} onValueChange={(value) => setStatus(String(value))}>
                {states.map((item) => (
                  <ChoiceGroupItem appearance="pill" key={item} value={item}>
                    <ChoiceGroupIndicator />
                    {t(`billing.disputes.${item}`)}
                  </ChoiceGroupItem>
                ))}
              </ChoiceGroup>
            </fieldset>
            {(["externalId", "reference", "reason", "amount", "currency", "deadline"] as const).map(
              (name) => (
                <Field key={name}>
                  <FieldLabel htmlFor={id + name}>{t(`billing.disputes.${name}`)}</FieldLabel>
                  <Input
                    id={id + name}
                    name={name}
                    type={
                      name === "amount" ? "number" : name === "deadline" ? "datetime-local" : "text"
                    }
                    required={name !== "deadline"}
                    defaultValue={name === "currency" ? "USD" : undefined}
                  />
                </Field>
              ),
            )}
            <Button type="submit" disabled={write.isPending}>
              {t("billing.disputes.record")}
            </Button>
            {invalid || write.isError ? (
              <Body>{t("billing.disputes.error")}</Body>
            ) : write.isSuccess ? (
              <Caption>{t("billing.disputes.success")}</Caption>
            ) : null}
          </form>
        </details>
      </CardContent>
    </Card>
  );
}
