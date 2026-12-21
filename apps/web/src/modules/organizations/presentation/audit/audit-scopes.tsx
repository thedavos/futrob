import { BuildingsIcon, CaretUpIcon, CaretDownIcon, TrophyIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, typography } from "@futrob/ui";
import type { OrganizationAuditEntryDto as AuditEntry } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AuditEvent } from "./competition-audit.tsx";
import type { groupAuditScopes } from "./competition-audit-model.ts";
import { styles } from "./competition-audit.styles.ts";

export function AuditScopes({
  groups,
  scopeName,
  collapsed,
  onToggle,
  now,
  onSelect,
}: {
  readonly groups: ReturnType<typeof groupAuditScopes>;
  readonly scopeName: (entry: AuditEntry) => string;
  readonly collapsed: readonly string[];
  readonly onToggle: (key: string) => void;
  readonly now: Date;
  readonly onSelect: (entry: AuditEntry) => void;
}) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.timeline)}>
      {groups.map(({ key, events }) => {
        const first = events[0]!;
        const open = !collapsed.includes(key);
        const Icon = first.competitionId ? TrophyIcon : BuildingsIcon;
        const Caret = open ? CaretUpIcon : CaretDownIcon;
        return (
          <section key={key}>
            <h2 {...applyStyles(styles.groupTitle)}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onToggle(key)}
                {...applyStyles(typography.title, styles.scopeButton)}
              >
                <Icon
                  size={18}
                  aria-hidden
                  {...applyStyles(first.competitionId ? styles.target : styles.selected)}
                />
                {scopeName(first)}
                <span {...applyStyles(typography.caption, styles.count)}>{events.length}</span>
                <Caret aria-hidden size={15} {...applyStyles(styles.scopeCaret)} />
              </button>
            </h2>
            {open ? (
              <ul {...applyStyles(styles.list)}>
                {events.map((entry) => (
                  <AuditEvent
                    key={entry.id}
                    view="scope"
                    entry={entry}
                    now={now}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
      <Caption as="p">{t("audit.view.scopesPageOnly")}</Caption>
    </div>
  );
}
