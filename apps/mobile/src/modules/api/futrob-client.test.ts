import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient, resolveProductApiBaseUrl } from "./futrob-client.ts";
import {
  getSession,
  resetSessionCredentialStore,
  saveSession,
  setSessionCredentialStore,
} from "@/modules/identity/session-store";

function memoryCredentialStore() {
  const records = new Map<string, string>();
  return {
    records,
    setItemAsync: async (key: string, value: string) => {
      records.set(key, value);
    },
    getItemAsync: async (key: string) => records.get(key) ?? null,
    deleteItemAsync: async (key: string) => {
      records.delete(key);
    },
  };
}

describe("mobile product API client", () => {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    setSessionCredentialStore(memoryCredentialStore());
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    resetSessionCredentialStore();
    vi.unstubAllGlobals();
  });

  it("product 401 from any resource clears the local session", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ code: "api.unauthorized", messageKey: "errors.api.unauthorized" }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    const client = getFutrobClient();
    await expect(client.identity.getOnboardingStatus()).rejects.toBeInstanceOf(FutrobApiError);
    await expect(getSession()).resolves.toBeNull();
  });

  it("keeps web BFF origins on /api/v1 and uses direct apps/api /v1 URLs as-is", async () => {
    expect(resolveProductApiBaseUrl("http://localhost:3000")).toBe("http://localhost:3000/api/v1");
    expect(resolveProductApiBaseUrl("https://futrob.com/")).toBe("https://futrob.com/api/v1");
    expect(resolveProductApiBaseUrl("https://futrob.com/api/v1")).toBe("https://futrob.com/api/v1");
    expect(resolveProductApiBaseUrl("https://api.futrob.com/v1")).toBe("https://api.futrob.com/v1");
    expect(resolveProductApiBaseUrl("https://api.staging.futrob.com/v1/")).toBe(
      "https://api.staging.futrob.com/v1",
    );
    expect(resolveProductApiBaseUrl("http://localhost:8787/v1")).toBe("http://localhost:8787/v1");

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, service: "futrob", apiVersion: "v1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await getFutrobClient("https://api.futrob.com/v1").meta.ping();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.futrob.com/v1/meta/ping",
      expect.any(Object),
    );
  });
});
