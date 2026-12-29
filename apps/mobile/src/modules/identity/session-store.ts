import * as SecureStore from "expo-secure-store";
import { z } from "zod";

const TOKEN_KEY = "futrob.session.token";
const USER_KEY = "futrob.session.user";

const storedUserSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string().min(1),
});

export interface SessionUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export interface Session {
  readonly token: string;
  readonly user: SessionUser;
}

/** SecureStore-compatible credential backend. Tests swap this for an in-memory map. */
export interface SessionCredentialStore {
  setItemAsync(key: string, value: string): Promise<void>;
  getItemAsync(key: string): Promise<string | null>;
  deleteItemAsync(key: string): Promise<void>;
}

let credentials: SessionCredentialStore = SecureStore;

interface StoredCredentials {
  /** The stored bearer, even when the user beside it is missing or unreadable. */
  readonly token: string | null;
  readonly session: Session | null;
}

const SIGNED_OUT: StoredCredentials = { token: null, session: null };

/**
 * What SecureStore holds, so a request does not read it (#409). Null until the first read and
 * while a write is changing it. Only operations inside the queue assign it.
 */
let remembered: StoredCredentials | null = null;
let hydration: Promise<StoredCredentials> | null = null;

/**
 * Identifies one signed-in (or signed-out) period of this app process. Every credential
 * change starts a new generation, so data read under one session can be told apart from
 * the next session's, even for the same account. Holds no credential material.
 */
export type SessionGeneration = number & { readonly __brand: "SessionGeneration" };

function toSessionGeneration(value: number): SessionGeneration {
  // SAFETY: only this module mints generations, from its own monotonic counter.
  return value as SessionGeneration;
}

let generation = toSessionGeneration(0);
const generationListeners = new Set<() => void>();

function startGeneration(): void {
  generation = toSessionGeneration(generation + 1);
  for (const listener of generationListeners) listener();
}

export function getSessionGeneration(): SessionGeneration {
  return generation;
}

export function subscribeSessionGeneration(listener: () => void): () => void {
  generationListeners.add(listener);
  return () => {
    generationListeners.delete(listener);
  };
}

export function setSessionCredentialStore(store: SessionCredentialStore): void {
  credentials = store;
  remembered = null;
  hydration = null;
}

export function resetSessionCredentialStore(): void {
  setSessionCredentialStore(SecureStore);
}

let queue: Promise<void> = Promise.resolve();
/** Writes asked for and not finished: until they are, memory may hold the session they replace. */
let unfinishedWrites = 0;

/**
 * Runs credential writes, and the read that fills memory, one at a time. A conditional clear
 * compares, then deletes; without a single writer, a later sign-in could land between those
 * steps and be deleted, or a cold read could pair one account's token with another's user.
 */
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Reads asked for from now on wait for this write, even before its turn comes. */
function serializeWrite<T>(write: () => Promise<T>): Promise<T> {
  unfinishedWrites += 1;
  hydration = null;
  return enqueue(async () => {
    try {
      return await write();
    } finally {
      unfinishedWrites -= 1;
    }
  });
}

/** Records what `store` holds now, unless a test has swapped the store meanwhile. */
function remember(store: SessionCredentialStore, stored: StoredCredentials | null): void {
  if (store === credentials) remembered = stored;
}

/** Inside the queue only: what is stored, read from SecureStore at most once per process. */
async function currentCredentials(store: SessionCredentialStore): Promise<StoredCredentials> {
  if (remembered) return remembered;
  const [token, userJson] = await Promise.all([
    store.getItemAsync(TOKEN_KEY),
    store.getItemAsync(USER_KEY),
  ]);
  const user = parseStoredUser(userJson);
  const stored = { token, session: token && user ? { token, user } : null };
  remember(store, stored);
  return stored;
}

function parseStoredUser(userJson: string | null): SessionUser | null {
  if (!userJson) return null;
  let rawUser: unknown;
  try {
    rawUser = JSON.parse(userJson);
  } catch {
    return null;
  }
  return storedUserSchema.safeParse(rawUser).data ?? null;
}

/** A profile edit must never overwrite the next account after a sign-out or session rotation. */
export function renameSessionUserIfCurrent(expectedToken: string, name: string): Promise<boolean> {
  return serializeWrite(async () => {
    const store = credentials;
    const { token, session } = await currentCredentials(store);
    if (!session || token !== expectedToken) return false;
    const user = { ...session.user, name };
    await store.setItemAsync(USER_KEY, JSON.stringify(user));
    remember(store, { token, session: { token, user } });
    return true;
  });
}

export function saveSession(session: Session): Promise<void> {
  return serializeWrite(async () => {
    const store = credentials;
    remember(store, null);
    try {
      // Without a token there is no session, so an interrupted save never leaves this
      // account's token beside the previous account's user, not even after a restart.
      await store.deleteItemAsync(TOKEN_KEY);
      await store.setItemAsync(USER_KEY, JSON.stringify(session.user));
      await store.setItemAsync(TOKEN_KEY, session.token);
    } catch (cause) {
      await discardCredentials(store);
      throw cause;
    }
    remember(store, { token: session.token, session });
    startGeneration();
  });
}

/**
 * The signed-in session. The first call reads SecureStore once for every concurrent caller;
 * later ones answer from memory. Once a sign-in, rotation or sign-out has been asked for, it
 * waits for the outcome instead of returning credentials that are being replaced.
 */
export async function getSession(): Promise<Session | null> {
  if (remembered && unfinishedWrites === 0) return remembered.session;
  if (!hydration) {
    const started = enqueue(() => currentCredentials(credentials)).finally(() => {
      // A failed read is not kept: the next call tries again.
      if (hydration === started) hydration = null;
    });
    hydration = started;
  }
  return (await hydration).session;
}

async function removeCredentials(
  store: SessionCredentialStore,
  current: StoredCredentials,
): Promise<void> {
  remember(store, null);
  await store.deleteItemAsync(TOKEN_KEY);
  await store.deleteItemAsync(USER_KEY);
  remember(store, SIGNED_OUT);
  if (current.token !== null) startGeneration();
}

/** After a failed write: signs out, whatever the store still held, and starts a generation. */
async function discardCredentials(store: SessionCredentialStore): Promise<void> {
  try {
    await store.deleteItemAsync(TOKEN_KEY);
    await store.deleteItemAsync(USER_KEY);
    remember(store, SIGNED_OUT);
  } finally {
    startGeneration();
  }
}

export function clearSession(): Promise<void> {
  return serializeWrite(async () => {
    const store = credentials;
    await removeCredentials(store, await currentCredentials(store));
  });
}

/**
 * Ends the stored session only if it still holds `token`. A rejection of an earlier
 * session's token must not sign out whoever signed in since.
 */
export function clearSessionIfCurrent(token: string): Promise<boolean> {
  return serializeWrite(async () => {
    const store = credentials;
    const current = await currentCredentials(store);
    if (current.token !== token) return false;
    await removeCredentials(store, current);
    return true;
  });
}

/**
 * Swaps the stored bearer for `nextToken` only if the session still holds `previousToken`.
 * A rotation answered after a sign-out or account switch must not graft one account's bearer
 * onto another account's identity.
 */
export function replaceSessionTokenIfCurrent(
  previousToken: string,
  nextToken: string,
): Promise<boolean> {
  return serializeWrite(async () => {
    const store = credentials;
    const { token, session } = await currentCredentials(store);
    if (token !== previousToken) return false;
    remember(store, null);
    try {
      await store.setItemAsync(TOKEN_KEY, nextToken);
    } catch (cause) {
      await discardCredentials(store);
      throw cause;
    }
    remember(store, {
      token: nextToken,
      session: session && { token: nextToken, user: session.user },
    });
    startGeneration();
    return true;
  });
}

export const SESSION_STORE_KEYS = {
  token: TOKEN_KEY,
  user: USER_KEY,
} as const;
