import { useId, useRef, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { CheckIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  typography,
  useCopyToClipboard,
  vis,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { portalAction } from "./public-portal-action.styles.ts";

export interface PortalShareTarget {
  readonly origin?: string;
  readonly path: string;
  readonly title: string;
}

/** Receive only a public destination. Never forward the incoming URL or a private return path. */
export function SharePortalButton({
  origin,
  path,
  title,
  iconLabel,
}: PortalShareTarget & { readonly iconLabel?: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const hintId = useId();
  const linkLabel = iconLabel ? `${t("portal.share.link")} · ${title}` : t("portal.share.link");
  const [keepDisclosure, setKeepDisclosure] = useState(false);
  const restoreFocus = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  async function share() {
    const url = (origin ?? window.location.origin) + path;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // Cancelling the system sheet must not write to the clipboard.
        if (
          (error instanceof DOMException || error instanceof Error) &&
          error.name === "AbortError"
        )
          return;
      }
    }
    if (!(await copyToClipboard(url))) setManualUrl(url);
  }

  const Icon = isCopied ? CheckIcon : ShareNetworkIcon;
  const action = [portalAction.action, !!iconLabel && styles.iconAction] as const;
  const label = (
    <span {...applyStyles(typography.label, portalAction.label, !!iconLabel && styles.iconLabel)}>
      <Icon aria-hidden="true" size={16} />
      {iconLabel ? null : t(isCopied ? "portal.header.copied" : "portal.header.share")}
    </span>
  );

  if (!hydrated || keepDisclosure) {
    if (!origin) return null;
    return (
      <details
        {...applyStyles(!!iconLabel && styles.iconDisclosure)}
        ref={(menu) => {
          // Hydrating a textarea can clear its selection during a manual copy.
          if (!menu?.open) return;
          setKeepDisclosure(true);
          const field = menu.querySelector("textarea");
          if (field === document.activeElement) field?.select();
        }}
        onToggle={(event) => {
          if (!event.currentTarget.open) {
            restoreFocus.current = true;
            setKeepDisclosure(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.open = false;
        }}
      >
        <summary
          aria-label={iconLabel}
          title={iconLabel}
          {...applyStyles(...action, portalAction.summary)}
        >
          {label}
        </summary>
        <div {...applyStyles(styles.panelRow)}>
          <div {...applyStyles(styles.panel)}>
            <label {...applyStyles(typography.label, styles.field)}>
              {linkLabel}
              <Textarea
                aria-describedby={hintId}
                className={styles.address}
                readOnly
                rows={3}
                spellCheck={false}
                value={origin + path}
              />
            </label>
            <Caption as="p" id={hintId}>
              {t("portal.share.select")}
            </Caption>
          </div>
        </div>
      </details>
    );
  }

  return (
    <>
      <Button
        aria-label={iconLabel}
        title={iconLabel}
        className={action}
        ref={(button) => {
          trigger.current = button;
          if (button && restoreFocus.current) {
            restoreFocus.current = false;
            button.focus({ preventScroll: true });
          }
        }}
        onClick={() => void share()}
        type="button"
        variant="ghost"
      >
        {label}
      </Button>
      <span aria-live="polite" {...applyStyles(vis.srOnly)}>
        {isCopied ? t("portal.header.copied") : ""}
      </span>
      <Dialog
        open={manualUrl !== null}
        onOpenChange={(open) => {
          if (!open) setManualUrl(null);
        }}
      >
        <DialogContent finalFocus={trigger} closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{linkLabel}</DialogTitle>
            <DialogDescription>{t("portal.share.manual")}</DialogDescription>
          </DialogHeader>
          <Input
            aria-label={linkLabel}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={manualUrl ?? ""}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

const styles = stylex.create({
  iconDisclosure: {
    gridColumn: "2",
    gridRow: "2",
    flexShrink: 0,
  },
  iconAction: {
    minWidth: "var(--control-height-touch)",
    flexShrink: 0,
  },
  iconLabel: {
    width: "2.125rem",
    justifyContent: "center",
    paddingInline: 0,
  },
  // Size the disclosure from the bar without widening the button's column.
  panelRow: {
    contain: "inline-size",
    display: "flex",
    justifyContent: "flex-end",
  },
  panel: {
    width: "min(100cqi, 30rem)",
    flexShrink: 0,
    display: "grid",
    gap: space.s2,
    paddingBlock: space.s3,
  },
  field: {
    display: "grid",
    overflowWrap: "anywhere",
    gap: space.s2,
    color: colors.foreground,
  },
  address: {
    fieldSizing: "content",
    minHeight: "var(--control-height-touch)",
    maxHeight: "10rem",
    resize: "none",
    lineHeight: 1.4,
    overflowWrap: "anywhere",
    userSelect: "all",
  },
});
