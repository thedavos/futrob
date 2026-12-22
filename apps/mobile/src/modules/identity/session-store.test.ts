import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  SESSION_STORE_KEYS,
  clearSession,
  clearSessionIfCurrent,
  getSession,
  getSessionGeneration,
  replaceSessionTokenIfCurrent,
  resetSessionCredentialStore,
  saveSession,
  setSessionCredentialStore,
} from "./session-store.ts";

type Operation = "get" | "set" | "delete";

/** In-memory SecureStore that counts reads and can hold one operation open. */
function memoryCredentialStore() {
  const records = new Map<string, string>();
  const reads: string[] = [];
  const pauses: { at: string; reached: () => void; released: Promise<void> }[] = [];
  const reach = async (operation: Operation, key: string) => {
    const index = pauses.findIndex((pause) => pause.at === `${operation} ${key}`);
    const [pause] = index < 0 ? [] : pauses.splice(index, 1);
    pause?.reached();
    await pause?.released;
  };
  return {
    records,
    reads,
    pauseNext(operation: Operation, key: string) {
      const reached = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      pauses.push({
        at: `${operation} ${key}`,
        reached: reached.resolve,
        released: released.promise,
      });
      return { reached: reached.promise, release: released.resolve };
    },
    setItemAsync: async (key: string, value: string) => {
      await reach("set", key);
      records.set(key, value);
    },
    getItemAsync: async (key: string) => {
      reads.push(key);
      await reach("get", key);
      return records.get(key) ?? null;
    },
    deleteItemAsync: async (key: string) => {
      await reach("delete", key);
      records.delete(key);
    },
  };
}

const ana = { token: "token-ana", user: { id: "ana", name: "Ana", email: "a@x.mx" } };
const beto = { token: "token-beto", user: { id: "beto", name: "Beto", email: "b@x.mx" } };

function persist(store: ReturnType<typeof memoryCredentialStore>, session: typeof ana) {
  store.records.set(SESSION_STORE_KEYS.token, session.token);
  store.records.set(SESSION_STORE_KEYS.user, JSON.stringify(session.user));
}

describe("session-store", () => {
  let store: ReturnType<typeof memoryCredentialStore>;

  beforeEach(() => {
    store = memoryCredentialStore();
    setSessionCredentialStore(store);
  });

  afterEach(() => {
    resetSessionCredentialStore();
  });

  it("session-store persists token and user then round-trips getSession", async () => {
    const session = {
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana Captain", email: "ana@club.mx" },
    };

    await saveSession(session);

    expect(store.records.get(SESSION_STORE_KEYS.token)).toBe(session.token);
    expect(store.records.get(SESSION_STORE_KEYS.user)).toBe(JSON.stringify(session.user));
    await expect(getSession()).resolves.toEqual(session);
  });

  it("clearSession removes both SecureStore keys", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana Captain", email: "ana@club.mx" },
    });

    await clearSession();

    expect(store.records.has(SESSION_STORE_KEYS.token)).toBe(false);
    expect(store.records.has(SESSION_STORE_KEYS.user)).toBe(false);
    await expect(getSession()).resolves.toBeNull();
  });

  it("saveSession clears both keys when the user write fails", async () => {
    const failing = {
      ...store,
      setItemAsync: async (key: string, value: string) => {
        if (key === SESSION_STORE_KEYS.user) {
          throw new Error("secure store full");
        }
        store.records.set(key, value);
      },
    };
    setSessionCredentialStore(failing);

    await expect(
      saveSession({
        token: "bearer-token-1",
        user: { id: "user-1", name: "Ana Captain", email: "ana@club.mx" },
      }),
    ).rejects.toThrow("secure store full");

    expect(store.records.has(SESSION_STORE_KEYS.token)).toBe(false);
    expect(store.records.has(SESSION_STORE_KEYS.user)).toBe(false);
    await expect(getSession()).resolves.toBeNull();
  });

  it("a pending conditional clear for an earlier token keeps the session saved after it", async () => {
    await saveSession(ana);
    const clearing = store.pauseNext("delete", SESSION_STORE_KEYS.token);

    const rejectedAna = clearSessionIfCurrent(ana.token);
    await clearing.reached;
    const logoutThenBeto = clearSession().then(() => saveSession(beto));
    clearing.release();
    await Promise.all([rejectedAna, logoutThenBeto]);

    await expect(getSession()).resolves.toEqual(beto);
  });

  it("rejects a failed save while allowing the next queued session to persist", async () => {
    let failNextUserWrite = true;
    setSessionCredentialStore({
      ...store,
      setItemAsync: async (key, value) => {
        if (key === SESSION_STORE_KEYS.user && failNextUserWrite) {
          failNextUserWrite = false;
          throw new Error("secure store full");
        }
        await store.setItemAsync(key, value);
      },
    });
    const failed = expect(saveSession(ana)).rejects.toThrow("secure store full");
    const recovered = saveSession(beto);
    await Promise.all([failed, recovered]);

    await expect(getSession()).resolves.toEqual(beto);
  });

  describe("in memory", () => {
    it("reads SecureStore once for concurrent cold reads and never again", async () => {
      persist(store, ana);

      const cold = await Promise.all(Array.from({ length: 8 }, () => getSession()));
      for (let request = 0; request < 5; request += 1) await getSession();

      expect(cold).toEqual(Array.from({ length: 8 }, () => ana));
      expect(store.reads).toEqual([SESSION_STORE_KEYS.token, SESSION_STORE_KEYS.user]);
    });

    it("remembers a signed-out device too", async () => {
      await expect(getSession()).resolves.toBeNull();
      await expect(getSession()).resolves.toBeNull();
      expect(store.reads).toHaveLength(2);
    });

    it("serves sign-in, rotation and sign-out without reading SecureStore back", async () => {
      await getSession();
      store.reads.length = 0;

      await saveSession(ana);
      await expect(getSession()).resolves.toEqual(ana);
      await expect(replaceSessionTokenIfCurrent(ana.token, "token-ana-2")).resolves.toBe(true);
      await expect(getSession()).resolves.toEqual({ ...ana, token: "token-ana-2" });
      await expect(clearSessionIfCurrent(ana.token)).resolves.toBe(false);
      await expect(clearSessionIfCurrent("token-ana-2")).resolves.toBe(true);
      await expect(getSession()).resolves.toBeNull();

      expect(store.reads).toEqual([]);
      expect(store.records.size).toBe(0);
    });

    it("reads again after a failed cold read", async () => {
      persist(store, ana);
      let locked = true;
      setSessionCredentialStore({
        ...store,
        getItemAsync: async (key) => {
          if (locked) throw new Error("device is locked");
          return store.getItemAsync(key);
        },
      });

      await expect(getSession()).rejects.toThrow("device is locked");
      locked = false;
      await expect(getSession()).resolves.toEqual(ana);
    });

    it("never pairs one account's token with another's user when a sign-in meets a cold read", async () => {
      persist(store, ana);
      const reading = store.pauseNext("get", SESSION_STORE_KEYS.user);

      const cold = getSession();
      await reading.reached;
      const signIn = saveSession(beto);
      const during = getSession();
      reading.release();

      await expect(cold).resolves.toEqual(ana);
      await expect(during).resolves.toEqual(beto);
      await signIn;
      await expect(getSession()).resolves.toEqual(beto);
    });

    const changes = [
      ["a sign-in", "set", () => saveSession(beto), beto],
      ["a sign-out", "delete", () => clearSession(), null],
      ["a rejected token", "delete", () => clearSessionIfCurrent(ana.token), null],
      [
        "a rotation",
        "set",
        () => replaceSessionTokenIfCurrent(ana.token, "token-ana-2"),
        { ...ana, token: "token-ana-2" },
      ],
    ] as const;

    it.each(changes)(
      "a read during %s waits for its outcome",
      async (_name, operation, write, after) => {
        await saveSession(ana);
        const writing = store.pauseNext(operation, SESSION_STORE_KEYS.token);

        const pending = write();
        await writing.reached;
        const reads = [getSession(), getSession()];
        writing.release();

        await pending;
        await expect(Promise.all(reads)).resolves.toEqual([after, after]);
      },
    );

    it.each(changes)(
      "a read right after asking for %s waits too",
      async (_n, _op, write, after) => {
        await saveSession(ana);

        const pending = write();
        const read = getSession();

        await expect(read).resolves.toEqual(after);
        await pending;
      },
    );

    it("does not graft a late rotation onto the next account", async () => {
      await saveSession(ana);

      const [, , rotated] = await Promise.all([
        clearSession(),
        saveSession(beto),
        replaceSessionTokenIfCurrent(ana.token, "token-ana-2"),
      ]);

      expect(rotated).toBe(false);
      await expect(getSession()).resolves.toEqual(beto);
      expect(store.records.get(SESSION_STORE_KEYS.token)).toBe(beto.token);
    });

    it("leaves no session when neither the save nor its cleanup reach SecureStore", async () => {
      await saveSession(ana);
      let failing = false;
      const flaky = {
        ...store,
        setItemAsync: async (key: string, value: string) => {
          if (key === SESSION_STORE_KEYS.token) {
            failing = true;
            throw new Error("secure store full");
          }
          await store.setItemAsync(key, value);
        },
        deleteItemAsync: async (key: string) => {
          if (failing) throw new Error("secure store unavailable");
          await store.deleteItemAsync(key);
        },
      };
      setSessionCredentialStore(flaky);
      const before = getSessionGeneration();

      await expect(saveSession(beto)).rejects.toThrow("secure store");

      // Ana's token is gone before Beto's user is written, so they can never be read together.
      await expect(getSession()).resolves.toBeNull();
      expect(getSessionGeneration()).not.toBe(before);
    });

    it("forgets the previous store when tests swap it", async () => {
      await saveSession(ana);
      const other = memoryCredentialStore();
      persist(other, beto);
      setSessionCredentialStore(other);
      await expect(getSession()).resolves.toEqual(beto);
    });
  });
});
