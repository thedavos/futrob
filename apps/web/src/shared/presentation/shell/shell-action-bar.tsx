import * as stylex from "@stylexjs/stylex";
import { ActionBar, ActionBarEnd, ActionBarStart, applyStyles } from "@futrob/ui";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const styles = stylex.create({
  // The host only marks where the bar mounts; the portaled ActionBar joins the
  // shell's own flex layout.
  host: { display: "contents" },
});

const HostContext = createContext<HTMLElement | null>(null);
const SetHostContext = createContext<((node: HTMLElement | null) => void) | null>(null);

/**
 * Owns the DOM node where a page's action bar mounts. Pages render their
 * controls with `ShellActionBarPortal`, so the controls stay ordinary React
 * children of the page (live props, no copied nodes in shell state) while the
 * bar itself sits in the shell chrome below the scrolling main area.
 */
export function ShellActionBarProvider({ children }: { readonly children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <SetHostContext.Provider value={setHost}>
      <HostContext.Provider value={host}>{children}</HostContext.Provider>
    </SetHostContext.Provider>
  );
}

/** Mount point for the page action bar; place it where the bar belongs in the shell layout. */
export function ShellActionBarHost() {
  const setHost = useContext(SetHostContext);
  if (!setHost) {
    throw new Error("ShellActionBarHost must be used within ShellActionBarProvider");
  }
  return <div data-slot="shell-action-bar-host" ref={setHost} {...applyStyles(styles.host)} />;
}

/**
 * Renders the page's action bar into the shell host. Renders nothing outside a
 * provider or before the host mounts (SSR and first client render).
 */
export function ShellActionBarPortal({
  start,
  end,
}: {
  readonly start?: ReactNode;
  readonly end?: ReactNode;
}) {
  const host = useContext(HostContext);
  if (!host) return null;
  return createPortal(
    <ActionBar>
      {start ? <ActionBarStart>{start}</ActionBarStart> : null}
      {end ? <ActionBarEnd>{end}</ActionBarEnd> : null}
    </ActionBar>,
    host,
  );
}
