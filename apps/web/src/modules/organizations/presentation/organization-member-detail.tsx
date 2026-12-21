import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  CalendarBlankIcon,
  PencilSimpleIcon,
  UsersThreeIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { applyStyles, Button, Caption, SectionTitle, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationMemberRoleEditor } from "./organization-member-access-controls.tsx";
import { OrganizationMemberGrants } from "./organization-member-grants.tsx";
import {
  formatMemberDate,
  type MemberAccessManagement,
  type OrganizationMemberView,
} from "./organization-members-model.ts";
import { styles } from "./organization-members-sections.styles.ts";

const layout = stylex.create({
  detail: {
    backgroundColor: colors.surface,
    padding: "1rem",
    borderRadius: "0.875rem",
    gap: "0.75rem",
    marginInlineStart: { default: 0, "@container (min-width: 34rem)": "0.75rem" },
    marginBottom: "0.75rem",
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  meta: { display: "flex", alignItems: "center", gap: "0.5rem", overflowWrap: "anywhere" },
  columns: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "1.25rem" },
  split: {
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 40rem)": "repeat(2,minmax(0,1fr))",
    },
  },
  column: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    borderTopStyle: "solid",
    paddingTop: "0.75rem",
    minWidth: 0,
    gap: "0.75rem",
  },
  edit: { color: colors.primary },
});
export function OrganizationMemberDetail({
  member,
  id,
  manage,
}: {
  readonly member: OrganizationMemberView;
  readonly id: string;
  readonly manage?: MemberAccessManagement;
}) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  return (
    <section
      id={id}
      aria-label={t("organizations.members.detail.title")}
      {...applyStyles(styles.detail, layout.detail)}
    >
      <div {...applyStyles(layout.row)}>
        <span {...applyStyles(typography.caption, layout.meta)}>
          <UsersThreeIcon aria-hidden size={16} />
          {t(`shell.workspace.role.${member.role}`)}
        </span>
        {manage?.roles ? (
          <Button
            type="button"
            dense
            variant="ghost"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
            className={layout.edit}
          >
            {editing ? (
              t("common.cancel")
            ) : (
              <>
                <PencilSimpleIcon aria-hidden />
                {t("organizations.members.roleEditor.label")}
              </>
            )}
          </Button>
        ) : null}
      </div>
      <Caption {...applyStyles(layout.meta)}>
        <CalendarBlankIcon aria-hidden size={16} />
        {t("organizations.members.joinedAt")}{" "}
        {member.joinedAt ? (
          <time dateTime={member.joinedAt}>{formatMemberDate(member.joinedAt, locale)}</time>
        ) : (
          t("organizations.members.dateUnavailable")
        )}
      </Caption>
      {manage?.roles && editing ? (
        <OrganizationMemberRoleEditor
          actorId={member.id}
          organizationId={manage.organizationId}
          role={member.role}
        />
      ) : null}
      <div {...applyStyles(layout.columns, manage?.grants && layout.split)}>
        <div {...applyStyles(styles.copy, layout.column)}>
          <SectionTitle as="h3">{t("organizations.members.competitionAccess")}</SectionTitle>
          {member.access.kind === "inherited" ? (
            <Caption>{t("organizations.members.allCompetitions")}</Caption>
          ) : member.access.kind === "none" ? (
            <Caption>{t("organizations.members.noCompetitions")}</Caption>
          ) : (
            <>
              {member.access.kind === "inherited-with-restriction" ? (
                <Caption>{t("organizations.members.restrictedAccess")}</Caption>
              ) : null}
              {member.access.competitions.length === 0 ? (
                <Caption>{t("organizations.members.noVisibleCompetitions")}</Caption>
              ) : null}
              <ul {...applyStyles(styles.accessList)}>
                {member.access.competitions.map((competition) => (
                  <li key={competition.id} {...applyStyles(layout.row)}>
                    <span {...applyStyles(styles.name, layout.meta)}>
                      <TrophyIcon aria-hidden size={16} />
                      {competition.name}
                    </span>
                    <Caption>
                      {competition.read === "denied"
                        ? t("organizations.members.accessDenied")
                        : competition.role === null
                          ? t("organizations.members.authorizedAccess")
                          : competition.role === "vice_captain"
                            ? t("roster.role.vice_captain")
                            : t(`shell.workspace.role.${competition.role}`)}
                    </Caption>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {manage?.grants ? (
          <div {...applyStyles(layout.column)}>
            <OrganizationMemberGrants actorId={member.id} organizationId={manage.organizationId} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
