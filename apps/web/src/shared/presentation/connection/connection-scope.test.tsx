// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../i18n/i18n-provider.tsx";
import { QueryTestProvider } from "../query/query-test-utils.tsx";
import {
  RECOVERY_CONFIRMATION_MS,
  ConnectionScope,
  InlineConnection,
  type ConnectionRead,
} from "./connection-scope.tsx";

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((ready) => {
    resolve = ready;
  });
  return { promise, resolve };
}

function mount(read?: ConnectionRead) {
  return render(
    <QueryTestProvider>
      <I18nProvider initialLocale="es">
        <ConnectionScope>
          <input aria-label="Borrador" />
          {read ? <InlineConnection read={read} /> : null}
        </ConnectionScope>
      </I18nProvider>
    </QueryTestProvider>,
  );
}
function network(online: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  fireEvent(window, new Event(online ? "online" : "offline"));
}
const ping = () => Response.json({ ok: true, service: "futrob", apiVersion: "v1" });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});
describe("ConnectionScope", () => {
  it("does not probe on first paint and keeps form input through an outage", async () => {
    const response = deferredResponse();
    const fetch = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", fetch);
    mount();
    const draft = screen.getByRole("textbox");
    fireEvent.change(draft, { target: { value: "Liga Norte" } });
    expect(fetch).not.toHaveBeenCalled();
    network(false);
    expect(screen.getByText("Sin conexión")).toBeVisible();
    expect(screen.queryByText(/Consultado/)).toBeNull();
    network(true);
    expect(screen.getByText("Reconectando…")).toBeVisible();
    expect(screen.queryByText("Conexión restablecida")).toBeNull();
    response.resolve(ping());
    expect(await screen.findByText("Conexión restablecida")).toBeVisible();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/meta/ping",
      expect.objectContaining({ method: "GET" }),
    );
    expect(draft).toHaveValue("Liga Norte");
  });
  it("distinguishes failed verification from being offline and retries on demand", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(ping());
    vi.stubGlobal("fetch", fetch);
    mount({ updatedAt: 1234567 });
    network(false);
    expect(screen.getAllByText("Sin conexión")).toHaveLength(1);
    expect(screen.getByText(/Consultado/)).toBeVisible();
    network(true);
    expect(await screen.findByText("No pudimos conectar con Futrob")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Conexión restablecida")).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("starts offline, handles a failed offline retry and ignores an obsolete check", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const first = deferredResponse();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError("offline"))
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(ping()),
    );
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Sin conexión")).toBeVisible();
    network(true);
    expect(screen.getByText("Reconectando…")).toBeVisible();
    network(false);
    await act(async () => first.resolve(ping()));
    expect(screen.getByText("Sin conexión")).toBeVisible();
    network(true);
    expect(await screen.findByText("Conexión restablecida")).toBeVisible();
  });
  it("gives the confirmation its full duration after a slow read", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ping()),
    );
    function Feed() {
      const [fetching, setFetching] = useState(true);
      return (
        <>
          <InlineConnection read={{ fetching }} />
          <button type="button" onClick={() => setFetching(false)}>
            Completar lectura
          </button>
        </>
      );
    }
    render(
      <QueryTestProvider>
        <I18nProvider initialLocale="es">
          <ConnectionScope>
            <Feed />
          </ConnectionScope>
        </I18nProvider>
      </QueryTestProvider>,
    );
    network(false);
    network(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RECOVERY_CONFIRMATION_MS);
    });
    act(() => {
      vi.advanceTimersByTime(RECOVERY_CONFIRMATION_MS);
    });
    expect(screen.getByText("Reconectando…")).toBeVisible();
    fireEvent.click(screen.getByText("Completar lectura"));
    expect(screen.getByText("Conexión restablecida")).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(RECOVERY_CONFIRMATION_MS);
    });
    expect(screen.queryByText("Conexión restablecida")).toBeNull();
  });
  it("does not replace a read failure with success from the reachability probe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ping()),
    );
    const retry = vi.fn();
    mount({ failure: { message: "Error de lectura", retry } });
    network(false);
    expect(screen.queryByText("Error de lectura")).toBeNull();
    network(true);
    expect(await screen.findByText("Error de lectura")).toBeVisible();
    expect(screen.queryByText("Conexión restablecida")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
