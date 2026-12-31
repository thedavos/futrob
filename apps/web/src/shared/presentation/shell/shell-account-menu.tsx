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
  useToast,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  CaretDownIcon,
  CaretUpIcon,
  UserCircleIcon,
  GearSixIcon,
  BookOpenTextIcon,
  HeartbeatIcon,
  CreditCardIcon,
  SignOutIcon,
} from "@phosphor-icons/react";
import { authClient } from "@/modules/identity/auth-client.ts";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { useIsSuperuser } from "@/shared/presentation/permissions/index.ts";
import { changeIdentity } from "@/shared/presentation/query/identity-change.ts";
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
    minHeight: "var(--control-height-touch)",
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
    width: "1.875rem",
    height: "1.875rem",
    flexShrink: 0,
  },
  accountCopy: { display: "flex", flexDirection: "column", minWidth: 0, textAlign: "start" },
  subtitle: {
    fontSize: "var(--text-xs)",
    lineHeight: "1rem",
    fontWeight: 450,
    color: colors.mutedForeground,
  },
  avatarCompact: { width: "1.5rem", height: "1.5rem" },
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
  const caret = applyStyles(styles.caret);
  const menu = applyStyles(styles.menu);
  const toast = useToast();

  /** Leaves only once the server ended the session: until then the cookie still signs in. */
  async function signOut() {
    const signedOut = await changeIdentity(queryClient, () => authClient.signOut()).then(
      (result) => result.error === null,
      () => false,
    );
    if (signedOut) await navigate({ to: "/login", replace: true });
    else
      toast.show({
        id: "sign-out",
        variant: "destructive",
        title: t("shell.account.signOutFailed"),
      });
  }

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
          <Avatar className={compact ? styles.avatarCompact : styles.avatar}>
            {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
            <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
          </Avatar>
          {compact ? null : (
            <span {...applyStyles(styles.nameRow)}>
              <span {...applyStyles(styles.accountCopy)}>
                <span title={name} {...applyStyles(styles.name)}>
                  {shortName}
                </span>
                {inFooter ? (
                  <span {...applyStyles(styles.subtitle)}>{t("shell.account.myAccount")}</span>
                ) : null}
              </span>
              <CaretIcon
                aria-hidden="true"
                className={caret.className}
                data-caret="expand"
                style={caret.style}
              />
            </span>
          )}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        contextLabel={
          <>
            <Avatar className={styles.avatarCompact} aria-hidden>
              {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
              <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
            </Avatar>
            {name}
          </>
        }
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
            {item.kind === "link" ? (
              <BookOpenTextIcon aria-hidden />
            ) : item.id === "profile" ? (
              <UserCircleIcon aria-hidden />
            ) : (
              <GearSixIcon aria-hidden />
            )}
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
              <HeartbeatIcon aria-hidden />
              {t("shell.account.providerHealth")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setOpenMobile(false);
                void navigate({ to: "/admin/billing" });
              }}
            >
              <CreditCardIcon aria-hidden />
              {t("shell.account.planAdmin")}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          destructive
          onClick={() => {
            void signOut();
          }}
        >
          <SignOutIcon aria-hidden />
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
