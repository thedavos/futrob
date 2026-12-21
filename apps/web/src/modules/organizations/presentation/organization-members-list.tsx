import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useState } from "react";
import { orgMembershipRoleSchema } from "@futrob/api-contracts";
import {
  BriefcaseIcon,
  CaretDownIcon,
  CaretUpIcon,
  CrownSimpleIcon,
  ProhibitIcon,
  TrophyIcon,
  UsersThreeIcon,
  WarningCircleIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  applyStyles,
  Avatar,
  AvatarFallback,
  Button,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationMemberDetail } from "./organization-member-detail.tsx";
import {
  MembersEmptyState,
  MembersRefreshNotice,
  MembersSectionFeedback,
} from "./organization-members-feedback.tsx";
import {
  type MemberAccessManagement,
  type MemberRoleFilter,
  type MembersSectionState,
  type OrganizationMemberView,
} from "./organization-members-model.ts";
import { styles } from "./organization-members-sections.styles.ts";

const groups = { organizer: CrownSimpleIcon, staff: BriefcaseIcon, member: UsersThreeIcon };

const listStyles = stylex.create({
  filters: {
    display: "grid",
    alignItems: "center",
    gap: "0.5rem",
    justifyContent: "space-between",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 28rem)": "minmax(0,22rem) 10.25rem",
    },
  },
  group: { gap: "0.5rem", minHeight: "2.75rem", paddingInlineEnd: "0.625rem" },
  caret: { marginInlineStart: "auto", color: colors.mutedForeground },
  accent: { color: colors.primary },
  groupHeading: { marginTop: { default: "1rem", ":first-child": 0 } },
  person: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: {
      default: "2.125rem minmax(0,1fr) 1rem",
      "@container (min-width: 34rem)": "2.125rem minmax(0,1fr) minmax(12rem,36%) 1rem",
    },
    columnGap: "0.625rem",
    rowGap: "0.125rem",
    padding: "0.5rem 0.625rem",
    fontVariantNumeric: "tabular-nums",
  },
  avatar: { width: "2.125rem", height: "2.125rem" },
  access: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    gridColumnStart: { default: 2, "@container (min-width: 34rem)": 3 },
    color: colors.mutedForeground,
  },
  warning: { color: colors.warning },
  expand: { gridColumnStart: { default: 3, "@container (min-width: 34rem)": 4 }, gridRowStart: 1 },
  selectedName: { fontWeight: 600 },
  selectionBar: {
    position: "absolute",
    insetInlineStart: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.primary,
    pointerEvents: "none",
  },
});

export function OrganizationMembersList({
  state,
  manage,
  selectedId,
  detailId,
  onSelect,
  query,
  role,
  visibleMembers: members,
  onFiltersChange,
}: {
  readonly manage?: MemberAccessManagement;
  readonly state: MembersSectionState<OrganizationMemberView>;
  readonly selectedId: string | null;
  readonly detailId: string;
  readonly onSelect: (id: string | null) => void;
  readonly query: string;
  readonly role: MemberRoleFilter;
  readonly visibleMembers: readonly OrganizationMemberView[];
  readonly onFiltersChange: (query: string, role: MemberRoleFilter) => void;
}) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<readonly MemberRoleFilter[]>([]);
  function filter(search: string, next: MemberRoleFilter) {
    setCollapsed([]);
    onFiltersChange(search, next);
  }
  const roleItems = ["all", ...orgMembershipRoleSchema.options].map((value) => ({
    value,
    label:
      value === "all"
        ? t("organizations.members.allRoles")
        : t(`shell.workspace.role.${orgMembershipRoleSchema.parse(value)}`),
  }));

  const medium = applyStyles(styles.mediumText);

  function clearFilters() {
    filter("", "all");
  }

  return (
    <section aria-label={t("organizations.members.list.title")} {...applyStyles(styles.content)}>
      {state.kind !== "data" ? (
        <MembersSectionFeedback area="list" state={state} />
      ) : (
        <>
          <MembersRefreshNotice state={state} />
          {state.items.length === 0 ? (
            <MembersEmptyState
              title={t("organizations.members.list.emptyTitle")}
              description={t("organizations.members.list.empty")}
              visual={UsersIcon}
            />
          ) : (
            <>
              <div {...applyStyles(listStyles.filters)}>
                <Field name="members-search">
                  <FilterSearch
                    label={t("organizations.members.search")}
                    placeholder={t("organizations.members.searchHint")}
                    value={query}
                    onValueChange={(value) => filter(value, role)}
                  />
                </Field>
                <Field name="members-role-filter">
                  <Select
                    items={roleItems}
                    onValueChange={(value) => {
                      if (value === "all") filter(query, value);
                      else {
                        const parsed = orgMembershipRoleSchema.safeParse(value);
                        if (parsed.success) filter(query, parsed.data);
                      }
                    }}
                    value={role}
                  >
                    <SelectTrigger aria-label={t("organizations.members.roleFilter")} dense>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className={medium.className} style={medium.style}>
                      {roleItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              {members.length === 0 ? (
                <MembersEmptyState
                  visual="filtered"
                  title={t("organizations.members.list.noMatches")}
                  description={
                    query.trim()
                      ? t("organizations.members.list.noMatchesFor", { query: query.trim() })
                      : t("organizations.members.list.noMatchesHint")
                  }
                  action={
                    <Button dense onClick={clearFilters} type="button" variant="outline">
                      {t("organizations.members.clearFilters")}
                    </Button>
                  }
                />
              ) : (
                <div>
                  {orgMembershipRoleSchema.options.flatMap((group) => {
                    const people = members.filter((member) => member.role === group);
                    if (!people.length) return [];
                    const Icon = groups[group];
                    const hasSelection = people.some((person) => person.id === selectedId);
                    const open = hasSelection || !collapsed.includes(group);
                    const Arrow = open ? CaretUpIcon : CaretDownIcon;
                    // Stable siblings preserve the editor and its confirmation when a person changes groups.
                    return [
                      <h2
                        key={"group-" + group}
                        {...applyStyles(typography.title, styles.divider, listStyles.groupHeading)}
                      >
                        <button
                          type="button"
                          aria-expanded={open}
                          {...applyStyles(styles.selectableRow, listStyles.group)}
                          onClick={() => {
                            if (open && hasSelection) onSelect(null);
                            setCollapsed(
                              open
                                ? [...new Set([...collapsed, group])]
                                : collapsed.filter((item) => item !== group),
                            );
                          }}
                        >
                          <Icon
                            size={18}
                            aria-hidden
                            {...applyStyles(
                              group === "organizer" ? listStyles.accent : styles.secondary,
                            )}
                          />
                          <span>{t(`organizations.members.group.${group}`)}</span>
                          <span {...applyStyles(styles.count)}>{people.length}</span>
                          <Arrow size={14} aria-hidden {...applyStyles(listStyles.caret)} />
                        </button>
                      </h2>,
                      ...(open ? people : []).map((member) => (
                        <MemberRow
                          key={"person-" + member.id}
                          member={member}
                          expanded={member.id === selectedId}
                          onSelect={onSelect}
                          manage={manage}
                          detailId={detailId}
                        />
                      )),
                    ];
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function MemberRow({
  member,
  expanded,
  onSelect,
  manage,
  detailId,
}: {
  readonly member: OrganizationMemberView;
  readonly expanded: boolean;
  readonly onSelect: (id: string | null) => void;
  readonly manage?: MemberAccessManagement;
  readonly detailId: string;
}) {
  const { t } = useI18n();
  const Toggle = expanded ? CaretUpIcon : CaretDownIcon;
  return (
    <div {...applyStyles(styles.divider)}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? detailId : undefined}
        onClick={() => onSelect(expanded ? null : member.id)}
        {...applyStyles(styles.selectableRow, listStyles.person, dataRows.compact)}
      >
        {expanded ? <span aria-hidden {...applyStyles(listStyles.selectionBar)} /> : null}
        <Avatar aria-hidden className={listStyles.avatar}>
          <AvatarFallback>{initialsFromName(member.name)}</AvatarFallback>
        </Avatar>
        <span {...applyStyles(styles.copy)}>
          <span {...applyStyles(typography.body, styles.name, expanded && listStyles.selectedName)}>
            {member.name}
          </span>
          <span {...applyStyles(typography.caption, styles.secondary)}>
            {member.email ?? t("organizations.members.emailUnavailable")}
          </span>
        </span>
        <AccessSummary access={member.access} />
        <Toggle
          size={14}
          aria-hidden
          {...applyStyles(listStyles.expand, expanded ? listStyles.accent : styles.secondary)}
        />
      </button>
      {expanded ? <OrganizationMemberDetail id={detailId} manage={manage} member={member} /> : null}
    </div>
  );
}
function AccessSummary({ access }: { readonly access: OrganizationMemberView["access"] }) {
  const { t } = useI18n();
  const restricted =
    access.kind === "inherited-with-restriction" ||
    (access.kind === "assigned" && access.competitions.some((item) => item.read === "denied"));
  const Icon = restricted ? WarningCircleIcon : access.kind === "none" ? ProhibitIcon : TrophyIcon;
  return (
    <span {...applyStyles(typography.caption, listStyles.access, restricted && listStyles.warning)}>
      <Icon size={15} aria-hidden />
      {restricted
        ? t("organizations.members.restrictions")
        : access.kind === "inherited"
          ? t("organizations.members.allCompetitions")
          : access.kind === "none"
            ? t("organizations.members.noCompetitions")
            : t("organizations.members.accessCount", { count: access.competitions.length })}
    </span>
  );
}
