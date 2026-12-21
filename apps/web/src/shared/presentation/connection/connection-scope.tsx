import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, useExternalSync } from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "../query/query-keys.ts";
import { ConnectionNotice, type ConnectionPhase } from "./connection-notice.tsx";

const styles = stylex.create({
  gap: { marginBottom: "0.75rem", flexShrink: 0 },
});

type Signal = { readonly phase: Exclude<ConnectionPhase, "failed">; readonly retry?: () => void };
type Network = { readonly mode: "quiet" | "offline" | "verify"; readonly attempt: number };
const idle: Network = { mode: "quiet", attempt: 0 };
export const RECOVERY_CONFIRMATION_MS = 3000;

function verify(previous: Network): Network {
  return { mode: "verify", attempt: previous.attempt + 1 };
}

/** Only probe on a return to the network or an explicit retry. TanStack resumes its own reads. */
function useConnectionSignal(reading: boolean): Signal | null {
  const [network, setNetwork] = useState(idle);
  useExternalSync(() => {
    function offline() {
      setNetwork((previous) => ({ ...previous, mode: "offline" }));
    }
    function online() {
      setNetwork((previous) => (previous.mode !== "quiet" ? verify(previous) : previous));
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    if (!navigator.onLine) offline();
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);
  const verifying = network.mode === "verify";
  const probe = useQuery({
    queryKey: queryKeys.connectionProbe(verifying ? network.attempt : 0),
    queryFn: ({ signal }) =>
      browserSdkClient().meta.ping({ signal, maxRetries: 0, timeoutMs: 5000 }),
    enabled: verifying,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  const restored = verifying && probe.isSuccess && !reading;
  useExternalSync(() => {
    if (!restored) return;
    const handle = window.setTimeout(
      () => setNetwork((current) => (current === network ? idle : current)),
      RECOVERY_CONFIRMATION_MS,
    );
    return () => window.clearTimeout(handle);
  }, [restored, network]);
  if (network.mode === "quiet") return null;
  const retry = () => setNetwork(verify);
  if (network.mode === "offline") return { phase: "offline", retry };
  if (probe.isPending) return { phase: "checking" };
  if (probe.isError) return { phase: navigator.onLine ? "unavailable" : "offline", retry };
  return { phase: "restored" };
}

type InlineState = "reading" | "ready" | null;
type Placement = {
  readonly signal: Signal | null;
  readonly setInline: (state: InlineState) => void;
};
const Context = createContext<Placement | null>(null);

/** One notice per screen. Pages with their own heading can place it immediately before the data. */
export function ConnectionScope({ children }: { readonly children: ReactNode }) {
  const [inline, setInline] = useState<InlineState>(null);
  const signal = useConnectionSignal(inline === "reading");
  return (
    <Context value={{ signal, setInline }}>
      {signal && !inline ? (
        <div {...applyStyles(styles.gap)}>
          <ConnectionNotice {...signal} />
        </div>
      ) : null}
      {children}
    </Context>
  );
}

/** A paused feed must not announce that it is still downloading. */
export function useConnectionInterrupted() {
  const phase = useContext(Context)?.signal?.phase;
  return phase === "offline" || phase === "unavailable";
}

export type ConnectionRead = {
  readonly updatedAt?: number;
  readonly fetching?: boolean;
  readonly failure?: { readonly message?: string; readonly retry: () => void };
};

export function InlineConnection({
  read,
  spaced = false,
}: {
  readonly read?: ConnectionRead;
  readonly spaced?: boolean;
}) {
  const context = useContext(Context);
  const signal = context?.signal;
  const failure = read?.failure;
  const setInline = context?.setInline;
  const reading = read?.fetching === true && !failure;
  const register = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !setInline) return;
      setInline(reading ? "reading" : "ready");
      return () => setInline(null);
    },
    [setInline, reading],
  );
  if (!signal && !failure) return null;
  // The reachability probe says nothing about whether this specific read succeeded.
  const showFailure = failure && (!signal || signal.phase === "restored");
  return (
    <div ref={register} {...applyStyles(spaced && styles.gap)}>
      {showFailure ? (
        <ConnectionNotice phase="failed" {...failure} updatedAt={read?.updatedAt} />
      ) : signal?.phase === "restored" && reading ? (
        <ConnectionNotice phase="checking" />
      ) : signal ? (
        <ConnectionNotice {...signal} updatedAt={read?.updatedAt} />
      ) : null}
    </div>
  );
}
