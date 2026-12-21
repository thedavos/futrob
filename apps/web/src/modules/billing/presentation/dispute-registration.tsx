import { DateField } from "@/shared/presentation/date-picker/date-field.tsx";
import { useId, useState } from "react";
import { disputeCommandSchema, type DisputeCommand } from "@futrob/api-contracts";
import { ArrowLeftIcon, ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Field,
  FieldLabel,
  Input,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsIndicator,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useDisputeCommand } from "./dispute-command.ts";
import { formatAmount, minorAmount, providers, statuses } from "./dispute-queue.ts";
import { DisputeSelect } from "./dispute-select.tsx";
import { styles } from "./plan-admin.styles.ts";

type Entry = Extract<DisputeCommand, { action: "record" }>;
type Mode = "case" | "refund";
function DeadlineField({ id }: { id: string }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  return (
    <DateField
      dense
      id={id}
      name="deadline"
      label={t("billing.disputes.deadline")}
      type="datetime-local"
      value={value}
      onValueChange={setValue}
    />
  );
}
export function ManualEntry({ close }: { close: () => void }) {
  const { t, locale } = useI18n();
  const id = useId();
  const [mode, setMode] = useState<Mode>("case");
  const [provider, setProvider] = useState("culqi");
  const [status, setStatus] = useState("open");
  const [invalid, setInvalid] = useState(false);
  const [entry, setEntry] = useState<Entry | null>(null);
  const write = useDisputeCommand();
  const refund = mode === "refund";
  const idLabel = t(refund ? "billing.disputes.refundId" : "billing.disputes.caseId");
  const fields = entry
    ? [
        [t("billing.disputes.provider"), providers[entry.provider]],
        [idLabel, entry.externalId],
        [t("billing.disputes.status"), t(`billing.disputes.${entry.status}`)],
        [t("billing.disputes.reference"), entry.reference],
        [t("billing.disputes.amount"), formatAmount(entry.amount, entry.currency, locale)],
        [t("billing.disputes.reason"), entry.reason],
        ...(entry.deadline
          ? [[t("billing.disputes.deadline"), new Date(entry.deadline).toLocaleString(locale)]]
          : []),
      ]
    : [];
  return (
    <section {...applyStyles(styles.panel, styles.stack)}>
      <div {...applyStyles(styles.footer)}>
        <h2 {...applyStyles(typography.title)}>
          {t(
            entry
              ? "billing.disputes.reviewRecord"
              : refund
                ? "billing.disputes.refundForm"
                : "billing.disputes.register",
          )}
        </h2>
        <Button
          dense
          variant="ghost"
          size="icon"
          aria-label={t("common.close")}
          disabled={write.isPending}
          onClick={close}
        >
          <XIcon size={16} />
        </Button>
      </div>
      {!entry && (
        <Tabs
          value={mode}
          onValueChange={(v) => {
            setMode(v === "refund" ? "refund" : "case");
            setInvalid(false);
          }}
        >
          <TabsList aria-label={t("billing.disputes.new")}>
            <TabsTrigger value="case">{t("billing.disputes.case")}</TabsTrigger>
            <TabsTrigger value="refund">{t("billing.disputes.refund")}</TabsTrigger>
            <TabsIndicator />
          </TabsList>
        </Tabs>
      )}
      <Caption>{t(refund ? "billing.disputes.refundHint" : "billing.disputes.recordHint")}</Caption>
      <div hidden={entry !== null}>
        <form
          {...applyStyles(styles.stack)}
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const field = (key: string) => {
              const value = values.get(key);
              return value instanceof File ? "" : (value ?? "");
            };
            const date = field("deadline");
            const parsed = disputeCommandSchema.safeParse({
              action: "record",
              provider,
              status: refund ? "refund" : status,
              externalId: values.get("externalId"),
              reference: values.get("reference"),
              reason: values.get("reason"),
              currency: field("currency").trim().toUpperCase(),
              amount: minorAmount(field("amount")),
              deadline: date ? new Date(date).toISOString() : undefined,
            });
            setInvalid(!parsed.success);
            if (parsed.success && parsed.data.action === "record") setEntry(parsed.data);
          }}
        >
          <div {...applyStyles(styles.fields)}>
            <Field>
              <FieldLabel>{t("billing.disputes.provider")}</FieldLabel>
              <DisputeSelect
                label={t("billing.disputes.provider")}
                items={Object.entries(providers).map(([value, label]) => ({ value, label }))}
                value={provider}
                onChange={setProvider}
              />
            </Field>
            {!refund && (
              <Field>
                <FieldLabel>{t("billing.disputes.status")}</FieldLabel>
                <DisputeSelect
                  label={t("billing.disputes.status")}
                  items={statuses.map((value) => ({
                    value,
                    label: t(`billing.disputes.${value}`),
                  }))}
                  value={status}
                  onChange={setStatus}
                />
              </Field>
            )}
            {(["externalId", "reference", "amount", "currency", "reason", "deadline"] as const).map(
              (name) =>
                refund && name === "deadline" ? null : (
                  <Field key={name}>
                    <FieldLabel htmlFor={id + name}>
                      {name === "externalId" ? idLabel : t(`billing.disputes.${name}`)}
                    </FieldLabel>
                    {name === "deadline" ? (
                      <DeadlineField id={id + name} />
                    ) : (
                      <Input
                        dense
                        id={id + name}
                        name={name}
                        type="text"
                        inputMode={name === "amount" ? "decimal" : undefined}
                        defaultValue={name === "currency" ? "USD" : undefined}
                        required
                        autoComplete="off"
                      />
                    )}
                  </Field>
                ),
            )}
          </div>
          {invalid && (
            <Alert variant="warning">
              <AlertDescription>{t("billing.disputes.invalid")}</AlertDescription>
            </Alert>
          )}
          <div {...applyStyles(styles.footer)}>
            <Button dense type="button" variant="ghost" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button dense type="submit">
              {t("billing.disputes.reviewRecord")}
              <ArrowRightIcon aria-hidden size={16} />
            </Button>
          </div>
        </form>
      </div>
      {entry && (
        <>
          <dl {...applyStyles(styles.summary)}>
            {fields.map(([label, value]) => (
              <div key={label} {...applyStyles(styles.fact, typography.body)}>
                <dt {...applyStyles(styles.muted)}>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {write.isError && (
            <Alert variant="destructive">
              <AlertDescription>{t("billing.disputes.error")}</AlertDescription>
            </Alert>
          )}
          <div {...applyStyles(styles.footer)}>
            <Button
              dense
              variant="ghost"
              disabled={write.isPending}
              onClick={() => {
                setEntry(null);
                write.reset();
              }}
            >
              <ArrowLeftIcon aria-hidden size={16} />
              {t("common.edit")}
            </Button>
            <Button
              dense
              disabled={write.isPending}
              onClick={() => write.mutate(entry, { onSuccess: close })}
            >
              {t("billing.disputes.record")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
