"use client";

import { useId, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import {
  AUDIT_ACTOR_ID_MAX_LENGTH,
  type ListOrganizationAuditQuery,
  type OrganizationAuditEntryDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@futrob/ui";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { auditActionGroups, auditActionLabel } from "./audit-labels.ts";
import { AuditDateFilter, auditDateSummary } from "./audit-date-filter.tsx";
import { styles } from "./audit.styles.ts";

export type AuditFilters = Pick<
  ListOrganizationAuditQuery,
  "competitionId" | "actorId" | "action" | "from" | "to"
>;

export type AuditFilterOption = {
  readonly id: string;
  readonly label: string;
};

const ALL_VALUE = "__all__";

export function hasAuditFilters(filters: AuditFilters, competitionId?: string): boolean {
  return Boolean(
    (!competitionId && filters.competitionId) ||
    filters.actorId ||
    filters.action ||
    filters.from ||
    filters.to,
  );
}

export function AuditFilterForm({
  filters,
  competitionId,
  entries,
  actorOptions = [],
  competitionOptions = [],
  onApply,
}: {
  readonly filters: AuditFilters;
  readonly competitionId?: string;
  readonly entries: readonly OrganizationAuditEntryDto[];
  readonly actorOptions?: readonly AuditFilterOption[];
  readonly competitionOptions?: readonly AuditFilterOption[];
  readonly onApply: (filters: AuditFilters) => void;
}) {
  const { locale, t } = useI18n();

  const actorMap = new Map<string, string>();
  for (const option of actorOptions) {
    actorMap.set(option.id, option.label);
  }
  for (const entry of entries) {
    if (entry.actorId && !actorMap.has(entry.actorId)) {
      actorMap.set(entry.actorId, entry.actorName ?? entry.actorId);
    }
  }
  if (filters.actorId && !actorMap.has(filters.actorId)) {
    actorMap.set(filters.actorId, filters.actorId);
  }

  const competitionMap = new Map<string, string>();
  for (const option of competitionOptions) {
    competitionMap.set(option.id, option.label);
  }
  for (const entry of entries) {
    if (entry.competitionId && !competitionMap.has(entry.competitionId)) {
      competitionMap.set(entry.competitionId, entry.competitionId);
    }
  }
  if (!competitionId && filters.competitionId && !competitionMap.has(filters.competitionId)) {
    competitionMap.set(filters.competitionId, filters.competitionId);
  }

  const extraActions = [
    ...entries.map((entry) => entry.action),
    ...(filters.action ? [filters.action] : []),
  ];
  const actionGroups = auditActionGroups(t, {
    competitionScoped: Boolean(competitionId),
    extraActions,
  });

  const actionSelectItems = [
    { value: ALL_VALUE, label: t("audit.filter.allActions") },
    ...actionGroups.flatMap((group) => group.items),
  ];
  const actorSelectItems = [
    { value: ALL_VALUE, label: t("audit.filter.allActors") },
    ...[...actorMap].map(([value, label]) => ({ value, label })),
  ];
  const competitionSelectItems = [
    { value: ALL_VALUE, label: t("audit.filter.allCompetitions") },
    ...[...competitionMap].map(([value, label]) => ({ value, label })),
  ];

  const chips: FilterBarChip[] = [];
  if (!competitionId && filters.competitionId) {
    chips.push({
      id: "competition",
      name: t("audit.filter.competition"),
      value: competitionMap.get(filters.competitionId) ?? filters.competitionId,
      onRemove: () => onApply({ ...filters, competitionId: undefined }),
    });
  }
  if (filters.action) {
    chips.push({
      id: "action",
      name: t("audit.filter.action"),
      value: auditActionLabel(filters.action, t),
      onRemove: () => onApply({ ...filters, action: undefined }),
    });
  }
  if (filters.actorId) {
    chips.push({
      id: "actor",
      name: t("audit.filter.actor"),
      value: actorMap.get(filters.actorId) ?? filters.actorId,
      onRemove: () => onApply({ ...filters, actorId: undefined }),
    });
  }
  if (filters.from || filters.to) {
    chips.push({
      id: "dates",
      name: t("audit.filter.dates"),
      value: auditDateSummary(filters, locale, t),
      onRemove: () => onApply({ ...filters, from: undefined, to: undefined }),
    });
  }

  return (
    <FilterBar chips={chips} label={t("audit.filter.label")} onClear={() => onApply({})}>
      {!competitionId ? (
        <FilterBarField>
          <Select
            items={competitionSelectItems}
            onValueChange={(value) => {
              const nextCompetition = !value || value === ALL_VALUE ? undefined : value;
              onApply({ ...filters, competitionId: nextCompetition });
            }}
            value={filters.competitionId ?? ALL_VALUE}
          >
            <SelectTrigger aria-label={t("audit.filter.competition")} dense>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className={styles.selectContent}>
              {competitionSelectItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBarField>
      ) : null}

      <FilterBarField>
        <Select
          items={actionSelectItems}
          onValueChange={(value) => {
            const nextAction = !value || value === ALL_VALUE ? undefined : value;
            onApply({ ...filters, action: nextAction });
          }}
          value={filters.action ?? ALL_VALUE}
        >
          <SelectTrigger aria-label={t("audit.filter.action")} dense>
            <SelectValue>
              {filters.action ? auditActionLabel(filters.action, t) : t("audit.filter.allActions")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className={styles.selectContent}>
            <SelectItem value={ALL_VALUE}>{t("audit.filter.allActions")}</SelectItem>
            {actionGroups.map((group) => (
              <SelectGroup key={group.category}>
                <SelectSeparator />
                <SelectLabel>{group.label}</SelectLabel>
                {group.items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </FilterBarField>

      <FilterBarField>
        <Select
          items={actorSelectItems}
          onValueChange={(value) => {
            const nextActor = !value || value === ALL_VALUE ? undefined : value;
            onApply({ ...filters, actorId: nextActor });
          }}
          value={filters.actorId ?? ALL_VALUE}
        >
          <SelectTrigger aria-label={t("audit.filter.actor")} dense>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={styles.selectContent}>
            {actorSelectItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBarField>

      <AuditDateFilter filters={filters} onApply={onApply} />
      <AuditActorIdFilter
        applied={Boolean(filters.actorId && actorMap.get(filters.actorId) === filters.actorId)}
        filters={filters}
        onApply={onApply}
      />
    </FilterBar>
  );
}

/**
 * Exact actor ID, for someone no longer on the member list. Support and forensic reads need it
 * rarely, so it waits behind «Búsqueda avanzada» instead of crowding the actor picker.
 */
function AuditActorIdFilter({
  filters,
  applied,
  onApply,
}: {
  readonly filters: AuditFilters;
  /** The applied actor came from an ID, not from the picker. */
  readonly applied: boolean;
  readonly onApply: (filters: AuditFilters) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [tooLong, setTooLong] = useState(false);

  function apply() {
    const actorId = draft.trim();
    if (!actorId) return;
    if (actorId.length > AUDIT_ACTOR_ID_MAX_LENGTH) {
      setTooLong(true);
      return;
    }
    setOpen(false);
    onApply({ ...filters, actorId });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setDraft(applied ? (filters.actorId ?? "") : "");
          setTooLong(false);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            className={applied ? styles.advancedTriggerActive : styles.advancedTrigger}
            dense
            type="button"
            variant="outline"
          />
        }
      >
        <MagnifyingGlassIcon aria-hidden="true" size={16} />
        <span>{t("audit.filter.advanced")}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className={styles.advancedPopover}>
        <Field invalid={tooLong}>
          <FieldLabel htmlFor={`${id}-actor`}>{t("audit.filter.actorIdInput")}</FieldLabel>
          <div {...applyStyles(styles.advancedForm)}>
            <div {...applyStyles(styles.advancedField)}>
              <Input
                aria-describedby={`${id}-hint`}
                aria-invalid={tooLong}
                autoComplete="off"
                dense
                id={`${id}-actor`}
                name="actorId"
                onChange={(event) => {
                  setDraft(event.target.value);
                  setTooLong(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    apply();
                  }
                }}
                placeholder={t("audit.filter.actorIdPlaceholder")}
                spellCheck={false}
                value={draft}
              />
            </div>
            <Button
              dense
              disabled={!draft.trim()}
              onClick={apply}
              type="button"
              variant="secondary"
            >
              {t("audit.filter.applyActorId")}
            </Button>
          </div>
          {tooLong ? (
            <FieldError match>
              {t("audit.filter.actorIdTooLong", { max: AUDIT_ACTOR_ID_MAX_LENGTH })}
            </FieldError>
          ) : null}
        </Field>
        <Caption id={`${id}-hint`}>{t("audit.filter.advancedHint")}</Caption>
      </PopoverContent>
    </Popover>
  );
}
