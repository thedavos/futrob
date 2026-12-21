import type { ReactElement } from "react";
import * as stylex from "@stylexjs/stylex";
import { ArrowLeftIcon, LockSimpleIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  EmptyStateTitle,
  EmptyStateDescription,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import accessUrl from "@/assets/illustration-permissions.webp";
import venueUrl from "@/assets/illustration-sports-venue.webp";
import stripesUrl from "@/assets/background-match.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const compact = "@container (width < 35rem)";
const appear = stylex.keyframes({
  from: { opacity: 0, translate: "0 4px" },
  to: { opacity: 1, translate: "0 0" },
});
const styles = stylex.create({
  host: { width: "100%", minWidth: 0, containerType: "inline-size", overflow: "clip" },
  content: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: { default: "row-reverse", [compact]: "column" },
    gap: { default: "clamp(1.25rem, 6cqi, 5rem)", [compact]: "2rem" },
    paddingBlock: { default: "clamp(3rem, 12svh, 8rem)", [compact]: "2.5rem" },
    paddingInline: { default: "4%", [compact]: 0 },
  },
  figure: {
    animationName: { default: appear, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-standard)",
    position: "relative",
    isolation: "isolate",
    pointerEvents: "none",
    width: { default: "min(40%,17rem)", [compact]: "min(70%,11rem)" },
  },
  object: {
    display: "block",
    width: "100%",
    height: { default: "14rem", [compact]: "9.5rem" },
    objectFit: "contain",
  },
  stripes: {
    position: "absolute",
    zIndex: -1,
    top: { default: "-28%", [compact]: "-15%" },
    left: { default: "-44%", [compact]: "-65%" },
    width: { default: "180%", [compact]: "235%" },
    height: { default: "156%", [compact]: "130%" },
    maxWidth: "none",
    objectFit: "cover",
    opacity: 0.7,
    maskImage: "radial-gradient(ellipse, black 36%, transparent 75%)",
  },
  copy: {
    maxWidth: "21rem",
    minWidth: 0,
    flexShrink: 1,
    textAlign: { default: "start", [compact]: "center" },
    overflowWrap: "anywhere",
  },
  label: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.4375rem",
    marginBottom: "0.875rem",
    color: colors.primary,
  },
  heading: { textWrap: "balance" },
  description: { marginTop: "0.625rem", textWrap: "pretty" },
  actions: {
    display: "flex",
    gap: "0.75rem",
    flexWrap: "wrap",
    justifyContent: { default: "flex-start", [compact]: "center" },
    marginTop: "1.375rem",
  },
  action: { whiteSpace: "normal", maxWidth: "100%", textAlign: "center" },
});

/** Where the actor goes back to: copy plus the route's typed `<Link>` element. */
export type AccessDeniedExit = {
  readonly label: string;
  /** A typed router link, e.g. `<Link params={{ orgId }} to="/orgs/$orgId" />`. */
  readonly link: ReactElement;
};

type AccessDeniedProps = {
  readonly exit: AccessDeniedExit;
  /** Keep the original target in place when a second destination becomes available. */
  readonly additionalExit?: AccessDeniedExit;
} & (
  | { readonly reason?: "forbidden"; readonly title?: string; readonly description?: string }
  | { readonly reason: "notFound"; readonly title: string; readonly description: string }
);

/** UX-NAV-007. A missing resource uses its own copy and never implies an access restriction. */
export function AccessDeniedState({
  title,
  description,
  exit,
  additionalExit,
  reason = "forbidden",
}: AccessDeniedProps) {
  const { t } = useI18n();

  const forbidden = reason === "forbidden";
  return (
    <div {...applyStyles(styles.host)}>
      <div {...applyStyles(styles.content)}>
        <div aria-hidden="true" {...applyStyles(styles.figure)}>
          <img alt="" data-outline="none" src={stripesUrl} {...applyStyles(styles.stripes)} />
          <img
            alt=""
            data-outline="none"
            decoding="async"
            src={forbidden ? accessUrl : venueUrl}
            {...applyStyles(styles.object)}
          />
        </div>
        <div {...applyStyles(styles.copy)}>
          {forbidden && (
            <div {...applyStyles(typography.label, styles.label)}>
              <LockSimpleIcon aria-hidden size={16} />
              {t("common.accessDenied.label")}
            </div>
          )}
          <EmptyStateTitle className={styles.heading}>
            {title ?? t("common.accessDenied.title")}
          </EmptyStateTitle>
          <EmptyStateDescription className={styles.description}>
            {description ?? t("common.accessDenied.description")}
          </EmptyStateDescription>
          <div {...applyStyles(styles.actions)}>
            <Button
              dense
              nativeButton={false}
              className={styles.action}
              render={exit.link}
              role="link"
            >
              <ArrowLeftIcon aria-hidden size={16} />
              {exit.label}
            </Button>
            {additionalExit && (
              <Button
                dense
                nativeButton={false}
                className={styles.action}
                render={additionalExit.link}
                role="link"
                variant="outline"
              >
                {additionalExit.label}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
