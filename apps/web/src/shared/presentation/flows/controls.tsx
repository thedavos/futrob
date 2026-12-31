import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  ArrowRightIcon,
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  HouseIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  readFormString,
  Button,
  Caption,
  Eyebrow,
  Field,
  FieldLabel,
  Input,
  Logo,
  PageHeaderTitle,
  Text,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { profiles, useFlow } from "./session.tsx";

export const styles = stylex.create({
  canvas: { minHeight: "100svh", backgroundColor: colors.background, color: colors.foreground },
  bar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    paddingInline: "1rem",
    paddingBlock: "0.5rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  end: { marginInlineStart: "auto", display: "flex", alignItems: "center", gap: "0.25rem" },
  frame: {
    marginInline: "auto",
    width: "min(100%, 76rem)",
    padding: { default: "1rem", "@media (min-width: 48rem)": "2rem" },
    minWidth: 0,
  },
  narrow: {
    marginInline: "auto",
    width: "min(100%, 43rem)",
    paddingBlock: "1.5rem",
    display: "grid",
    gap: "1.25rem",
    gridTemplateColumns: "minmax(0, 1fr)",
    overflowWrap: "anywhere",
  },
  auth: {
    width: "min(100%, 27rem)",
    marginInline: "auto",
    display: "grid",
    gap: "1.5rem",
    paddingBlock: "2rem",
  },
  stack: { display: "grid", gap: "1rem", gridTemplateColumns: "minmax(0, 1fr)" },
  actions: { display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" },
  row: {
    display: "flex",
    justifyContent: "space-between",
    gap: "1rem",
    alignItems: "center",
    flexWrap: "wrap",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    paddingBlock: "0.875rem",
  },
  route: {
    width: "100%",
    justifyContent: "space-between",
    height: "auto",
    whiteSpace: "normal",
    textAlign: "start",
    paddingBlock: "1rem",
    columnGap: "1rem",
  },
  mark: { color: colors.primary },
  light: { color: colors.mutedForeground },
  wrap: {
    whiteSpace: "normal",
    height: "auto",
    minHeight: 44,
    paddingBlock: "0.625rem",
    maxWidth: "100%",
  },
});
export function Toolbar() {
  const { profile, restart, go } = useFlow();
  const router = useRouter();
  const back = useCanGoBack();
  return (
    <nav aria-label="Recorrido de Storybook" {...applyStyles(styles.bar)}>
      <Logo height={26} title="Futrob" />
      <Text weight="medium">{profiles[profile].label}</Text>
      <Caption>Simulación local</Caption>
      <div {...applyStyles(styles.end)}>
        <Button dense variant="ghost" disabled={!back} onClick={() => router.history.back()}>
          <ArrowLeftIcon aria-hidden /> Volver
        </Button>
        <Button dense variant="ghost" onClick={() => go(profiles[profile].home)}>
          <HouseIcon aria-hidden /> Inicio
        </Button>
        <Button dense variant="outline" onClick={restart}>
          <ArrowCounterClockwiseIcon aria-hidden /> Reiniciar
        </Button>
      </div>
    </nav>
  );
}
export function Panel({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker?: string;
  children: ReactNode;
}) {
  return (
    <main {...applyStyles(styles.narrow)}>
      {kicker && <Eyebrow className={styles.mark}>{kicker}</Eyebrow>}
      <PageHeaderTitle>{title}</PageHeaderTitle>
      {children}
    </main>
  );
}
export function Menu({ items }: { items: readonly (readonly [string, string])[] }) {
  const { go } = useFlow();
  return (
    <div {...applyStyles(styles.stack)}>
      {items.map(([label, url]) => (
        <Button key={url} variant="outline" className={styles.route} onClick={() => go(url)}>
          {label}
          <ArrowRightIcon aria-hidden />
        </Button>
      ))}
    </div>
  );
}
export function Action({
  children,
  onClick,
  secondary = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      className={styles.wrap}
      disabled={disabled}
      variant={secondary ? "outline" : "default"}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
export function Actions({ children }: { children: ReactNode }) {
  return <div {...applyStyles(styles.actions)}>{children}</div>;
}
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div {...applyStyles(styles.row)}>
      <span {...applyStyles(typography.body, styles.light)}>{label}</span>
      {children}
    </div>
  );
}
export function Entry({
  label,
  name,
  value = "",
  type = "text",
  max,
  min = 0,
}: {
  label: string;
  name: string;
  value?: string;
  type?: "text" | "number" | "datetime-local" | "email";
  max?: number;
  min?: number;
}) {
  return (
    <Field name={name}>
      <FieldLabel>{label}</FieldLabel>
      <Input
        name={name}
        type={type}
        min={type === "number" ? min : undefined}
        max={max}
        maxLength={80}
        required
        pattern={type === "text" ? ".*\\S.*" : undefined}
        defaultValue={value}
      />
    </Field>
  );
}
export function Submit({
  label,
  children,
  save,
}: {
  label: string;
  children: ReactNode;
  save: (read: (key: string) => string) => void;
}) {
  return (
    <form
      {...applyStyles(styles.stack)}
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        save((key) => readFormString(values.get(key)).trim());
      }}
    >
      {children}
      <Button className={styles.wrap} type="submit">
        {label}
      </Button>
    </form>
  );
}
