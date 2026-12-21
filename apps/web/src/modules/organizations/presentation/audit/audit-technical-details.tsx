"use client";

import type { ReactNode } from "react";
import { CaretDownIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import type { OrganizationAuditEntryDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  MetaItem,
  MetaList,
  MetaTerm,
  MetaValue,
} from "@futrob/ui";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { auditReference } from "./audit-narrative.ts";
import { styles } from "./audit.styles.ts";

function CopyButton({
  label,
  value,
  children,
  copiedLabel,
}: {
  /** Accessible name, such as «Copiar ID del evento». */
  readonly label?: string;
  readonly value: string;
  readonly children: string;
  readonly copiedLabel: string;
}) {
  const { isCopied, copyToClipboard } = useCopyFeedback();
  return (
    <Button
      aria-label={label}
      dense
      onClick={() => void copyToClipboard(value, copiedLabel)}
      type="button"
      variant="ghost"
    >
      {isCopied ? (
        <CheckIcon aria-hidden="true" size={14} />
      ) : (
        <CopyIcon aria-hidden="true" size={14} />
      )}
      {children}
    </Button>
  );
}

function TechnicalValue({
  label,
  value,
  children,
}: {
  readonly label: string;
  /** What the copy button puts on the clipboard. */
  readonly value: string;
  /** What the row shows, when it is not `value` itself. */
  readonly children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.copyValueRow)}>
      {children ?? <code {...applyStyles(styles.monoValue)}>{value}</code>}
      <CopyButton
        copiedLabel={t("audit.detail.copied")}
        key={value}
        label={t("audit.detail.copyLabel", { field: label })}
        value={value}
      >
        {t("audit.detail.copy")}
      </CopyButton>
    </div>
  );
}

/**
 * The IDs support asks for, folded by default: each copies on its own, and «Copiar referencia»
 * copies them all as one labelled block.
 */
export function AuditTechnicalDetails({ entry }: { readonly entry: OrganizationAuditEntryDto }) {
  const { t, locale } = useI18n();
  const utc = getDateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(entry.occurredAt));
  return (
    <Collapsible>
      <CollapsibleTrigger className={styles.technicalTrigger}>
        <span>{t("audit.detail.technicalTitle")}</span>
        <CaretDownIcon aria-hidden="true" {...applyStyles(styles.technicalCaret)} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div {...applyStyles(styles.technicalPanel)}>
          <MetaList columns={1}>
            <MetaItem>
              <MetaTerm>{t("audit.detail.eventId")}</MetaTerm>
              <MetaValue>
                <TechnicalValue label={t("audit.detail.eventId")} value={entry.id} />
              </MetaValue>
            </MetaItem>
            <MetaItem>
              <MetaTerm>{t("audit.detail.actionCode")}</MetaTerm>
              <MetaValue>
                <TechnicalValue label={t("audit.detail.actionCode")} value={entry.action} />
              </MetaValue>
            </MetaItem>
            <MetaItem>
              <MetaTerm>{t("audit.detail.actorId")}</MetaTerm>
              <MetaValue>
                {entry.actorId ? (
                  <TechnicalValue label={t("audit.detail.actorId")} value={entry.actorId} />
                ) : (
                  <Caption>{t("audit.detail.notRecorded")}</Caption>
                )}
              </MetaValue>
            </MetaItem>
            <MetaItem>
              <MetaTerm>{t("audit.detail.correlationId")}</MetaTerm>
              <MetaValue>
                {entry.requestId ? (
                  <TechnicalValue label={t("audit.detail.correlationId")} value={entry.requestId} />
                ) : (
                  <Caption>{t("audit.detail.notRecorded")}</Caption>
                )}
              </MetaValue>
            </MetaItem>
            <MetaItem>
              <MetaTerm>{t("audit.detail.objectId")}</MetaTerm>
              <MetaValue>
                <TechnicalValue
                  label={t("audit.detail.objectId")}
                  value={`${entry.object.type}:${entry.object.id}`}
                />
              </MetaValue>
            </MetaItem>
            {entry.competitionId ? (
              <MetaItem>
                <MetaTerm>{t("audit.detail.competitionId")}</MetaTerm>
                <MetaValue>
                  <TechnicalValue
                    label={t("audit.detail.competitionId")}
                    value={entry.competitionId}
                  />
                </MetaValue>
              </MetaItem>
            ) : null}
            <MetaItem>
              <MetaTerm>{t("audit.detail.occurredAtUtc")}</MetaTerm>
              <MetaValue>
                {/* Shows the readable UTC time; copies the exact ISO instant. */}
                <TechnicalValue label={t("audit.detail.occurredAtUtc")} value={entry.occurredAt}>
                  <time dateTime={entry.occurredAt}>{utc} UTC</time>
                </TechnicalValue>
              </MetaValue>
            </MetaItem>
          </MetaList>
          <div {...applyStyles(styles.referenceRow)}>
            <Caption>{t("audit.detail.reference")}</Caption>
            <CopyButton
              copiedLabel={t("audit.detail.referenceCopied")}
              key={entry.id}
              value={auditReference(entry, t)}
            >
              {t("audit.detail.copyReference")}
            </CopyButton>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
