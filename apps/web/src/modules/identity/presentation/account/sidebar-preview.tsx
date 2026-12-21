import {
  CaretRightIcon,
  ListChecksIcon,
  ListIcon,
  StackIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { applyStyles, typography } from "@futrob/ui";
import type { SidebarLayoutDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { choiceStyles } from "./account-choice.styles.ts";
import { styles } from "./preferences.styles.ts";

type PreviewProps = { readonly layout: SidebarLayoutDto };

const items = {
  workspace: { icon: StackIcon, label: "settings.previewWorkspace" },
  menu: { icon: ListIcon, label: "settings.previewMenu" },
  account: { icon: UserCircleIcon, label: "settings.title" },
  pending: { icon: ListChecksIcon, label: "settings.previewPending" },
} as const;

const order = {
  navigation: ["workspace", "menu", "account"],
  "pending-queue": ["account", "workspace", "pending", "menu"],
} as const satisfies Record<SidebarLayoutDto, readonly (keyof typeof items)[]>;

export function SidebarOrder({ layout }: PreviewProps) {
  const { t } = useI18n();
  return (
    <ol aria-label={t("settings.previewOrder")} {...applyStyles(typography.caption, styles.order)}>
      {order[layout].map((item, index) => {
        const { icon: Icon, label } = items[item];
        return (
          <li
            key={item}
            {...applyStyles(
              styles.item,
              (item === "pending" || (layout === "navigation" && item === "menu")) &&
                styles.highlight,
            )}
          >
            {index > 0 && <CaretRightIcon aria-hidden size={12} {...applyStyles(styles.arrow)} />}
            <Icon aria-hidden size={16} {...applyStyles(styles.orderIcon)} />
            {t(label)}
          </li>
        );
      })}
    </ol>
  );
}

/** A schematic, independent of the user's clubs, permissions and pending actions. */
export function SidebarMiniature({ layout }: PreviewProps) {
  const pending = layout === "pending-queue";
  return (
    <svg
      viewBox="0 0 232 123"
      aria-hidden="true"
      focusable="false"
      fill="var(--muted-foreground)"
      {...applyStyles(choiceStyles.miniature)}
    >
      <rect width="62" height="123" fill="var(--sidebar)" />
      <path d="M62 0v123M0 16h232" stroke="var(--border)" />
      <g transform={pending ? "translate(0 8)" : "translate(0 113)"}>
        <circle cx="10" r="3.5" />
        <rect x="17" y="-1.5" width="23" height="3" rx="1.5" />
      </g>
      {pending ? (
        <>
          <rect y="16" width="62" height="14" fill="var(--surface)" />
          <rect x="7" y="22" width="29" height="3" rx="1.5" />
          <rect x="7" y="33" width="22" height="3" rx="1.5" fill="var(--primary)" />
          <rect x="6" y="41" width="50" height="20" rx="3" fill="var(--muted)" />
          <path d="M11 47h22m-22 7h34" stroke="var(--muted-foreground)" strokeWidth="3" />
        </>
      ) : (
        <>
          <rect width="62" height="16" fill="var(--surface)" />
          <circle cx="53" cy="8" r="7" stroke="var(--primary)" fill="none" opacity=".24" />
          <path d="M7 8h6m4 -3h13M17 10h21" stroke="var(--muted-foreground)" strokeWidth="2.5" />
          <rect x="7" y="17.5" width="15" height="2" rx="1" />
        </>
      )}
      <g transform={pending ? "translate(0 72)" : "translate(0 25)"}>
        <rect x="4" y="-3" width="54" height="10" rx="3" fill="var(--primary)" opacity=".09" />
        {(pending ? [21, 31, 26, 35] : [21, 31, 26, 35, 24]).map((width, i) => (
          <g key={width} transform={`translate(0 ${i * 13})`}>
            <rect x="8" width="4" height="4" rx="1" fill={i === 0 ? "var(--primary)" : undefined} />
            <rect x="16" y=".5" width={width} height="3" rx="1.5" opacity={i === 0 ? 1 : 0.6} />
          </g>
        ))}
      </g>
      <rect x="72" y="7" width="29" height="3" rx="1.5" />
      <rect x="190" y="4" width="33" height="8" rx="3" fill="var(--border)" />
      <g transform="translate(72 25)">
        <rect width="151" height="49" fill="var(--primary)" opacity=".08" rx="4" />
        <g stroke="var(--primary)" opacity=".28" fill="none">
          <path d="M6 5h139v39H6z M106 5v39 M145 13h-16v23h16" />
          <circle cx="106" cy="24.5" r="12" />
        </g>
        <path
          d="M16 14h16v11q0 6-8 10-8-4-8-10z"
          stroke="var(--primary)"
          strokeWidth="1.7"
          fill="var(--accent)"
        />
        <rect x="39" y="19" width="43" height="4" rx="2" />
        <rect x="39" y="28" width="32" height="3" rx="1.5" opacity=".6" />
      </g>
      {[72, 150].map((x) => (
        <g key={x} transform={`translate(${x} 83)`}>
          <rect width="72" height="31" rx="4" fill="var(--surface)" />
          <rect x="7" y="7" width="20" height="3" rx="1.5" opacity=".6" />
          <rect x="7" y="16" width="11" height="7" rx="2" />
          <rect x="25" y="19" width="28" height="3" rx="1.5" fill="var(--border-strong)" />
        </g>
      ))}
    </svg>
  );
}
