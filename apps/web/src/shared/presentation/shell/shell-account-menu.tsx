"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { useRef } from "react";
import {
  applyStyles,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useSidebar,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import { authClient } from "@/modules/identity/auth-client.ts";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { useIsSuperuser } from "@/shared/presentation/permissions/index.ts";
import { announceIdentityChange } from "@/shared/presentation/query/identity-change.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { accountNavItems } from "@/shared/presentation/shell/nav-registry.ts";
import {
  useShellAccountDialogs,
  type ShellAccountMenuSurface,
} from "@/shared/presentation/shell/shell-account-dialogs.tsx";

const styles = stylex.create({
  triggerCompact: {
    minWidth: 0,
    justifyContent: "center",
    paddingInline: 0,
  },
  triggerExpanded: {
    minWidth: 0,
    width: "auto",
    maxWidth: "100%",
    justifyContent: "flex-start",
    paddingInlineStart: 0,
    paddingInlineEnd: "0.375rem",
  },
  triggerFooter: {
    minWidth: 0,
    width: "fit-content",
    maxWidth: "100%",
    alignSelf: "flex-start",
    justifyContent: "flex-start",
  },
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
  rowCompact: {
    gap: 0,
  },
  avatar: {
    width: "1.5rem",
    height: "1.5rem",
    flexShrink: 0,
  },
  fallback: {
    fontSize: "0.75rem",
    lineHeight: 1,
  },
  nameRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.25rem",
  },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    fontWeight: 500,
  },
  caret: {
    width: "0.75rem",
    height: "0.75rem",
    flexShrink: 0,
    color: colors.mutedForeground,
    transitionProperty: "transform",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  menu: {
    width: "14rem",
  },
});

export function AccountMenu({
  compact = false,
  placement = "header",
  surface,
}: {
  readonly compact?: boolean;
  readonly surface: ShellAccountMenuSurface;
  /** `footer` opens upward, since the menu has no room below it. */
  readonly placement?: "header" | "footer";
}) {
  const session = authClient.useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setOpenMobile } = useSidebar();
  const { t } = useI18n();
  const user = session.data?.user;
  const fallbackName = t("shell.account.fallback");
  const name = user?.name?.trim() || user?.email || fallbackName;
  const shortName = abbreviatedDisplayName(name, fallbackName);
  const items = accountNavItems(t);
  const dialogs = useShellAccountDialogs();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const superuser = useIsSuperuser();
  const inFooter = placement === "footer";
  const trigger = applyStyles(
    compact ? styles.triggerCompact : inFooter ? styles.triggerFooter : styles.triggerExpanded,
  );
  const triggerStyle = compact
    ? trigger.style
    : inFooter
      ? { ...trigger.style, paddingInline: "0.375rem" }
      : { ...trigger.style, paddingInlineStart: 0, paddingInlineEnd: "0.375rem" };
  const CaretIcon = inFooter ? CaretUpIcon : CaretDownIcon;
  const avatar = applyStyles(styles.avatar);
  const avatarStyle = { ...avatar.style, width: "1.5rem", height: "1.5rem" };
  const fallback = applyStyles(styles.fallback);
  const caret = applyStyles(styles.caret);
  const menu = applyStyles(styles.menu);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("shell.account.open")}
        render={
          <Button
            ref={(element) => {
              triggerRef.current = element;
              dialogs.claimTrigger(element, surface);
            }}
            className={trigger.className}
            dense
            size={compact ? "icon" : "default"}
            style={triggerStyle}
            variant="ghost"
          />
        }
      >
        <span {...applyStyles(styles.row, compact && styles.rowCompact)}>
          <Avatar className={avatar.className} style={avatarStyle}>
            {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
            <AvatarFallback className={fallback.className} style={fallback.style}>
              {initialsFromName(name)}
            </AvatarFallback>
          </Avatar>
          {compact ? null : (
            <span {...applyStyles(styles.nameRow)}>
              <span title={name} {...applyStyles(styles.name)}>
                {shortName}
              </span>
              <CaretIcon
                aria-hidden="true"
                className={caret.className}
                data-caret="expand"
                style={caret.style}
                weight="bold"
              />
            </span>
          )}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={menu.className}
        side={inFooter ? "top" : "bottom"}
        style={menu.style}
      >
        {items.map((item) => (
          <DropdownMenuItem
            key={item.id}
            onClick={() => {
              if (item.kind === "link") {
                setOpenMobile(false);
                void navigate({ to: item.href });
              } else dialogs.open(item.id, triggerRef.current, surface);
            }}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
        {superuser.allowed ? (
          <>
            <DropdownMenuItem
              onClick={() => {
                setOpenMobile(false);
                void navigate({ to: "/admin/provider-health" });
              }}
            >
              {t("shell.account.providerHealth")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setOpenMobile(false);
                void navigate({ to: "/admin/billing" });
              }}
            >
              {t("shell.account.planAdmin")}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            void authClient.signOut().then(() => {
              announceIdentityChange(queryClient);
              void navigate({ to: "/login", replace: true });
            });
          }}
        >
          {t("shell.account.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
function abbreviatedDisplayName(name: string, fallback: string): string {
  const trimmed = name.trim();
  if (!trimmed) return fallback;
  if (trimmed.includes("@")) {
    const local = trimmed.slice(0, trimmed.indexOf("@")) || trimmed;
    return local.length > 12 ? `${local.slice(0, 10)}…` : local;
  }
  const first = trimmed.split(/\s+/).find(Boolean) ?? trimmed;
  return first.length > 14 ? `${first.slice(0, 12)}…` : first;
}
