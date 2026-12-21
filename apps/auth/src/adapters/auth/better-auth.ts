import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, customSession } from "better-auth/plugins";
import type { ActorProvisionerPort } from "@futrob/identity";
import type { ClockPort, IdGeneratorPort } from "@futrob/shared-kernel";
import type { AuthEnv } from "../../auth-env.ts";
import { CLIENT_IP_HEADER } from "../../client-ip.ts";
import { authSchema } from "./drizzle-schema.ts";
import { authPoolTimeout, type AuthDb } from "./database.ts";
import {
  betterAuthSubject,
  createPostgresActorProvisioner,
  findActorIdForSubject,
} from "./actor-provisioner.ts";
import { syncCredentialUserContact } from "./actor-contact-profile.ts";
import type { AuthMailPort } from "../mail/auth-mail.port.ts";
import { LogAuthMail } from "../mail/log-auth-mail.ts";
import { ResendAuthMail } from "../mail/resend-auth-mail.ts";
import {
  countOpenPasswordResets,
  deletePasswordReset,
  deletePasswordResets,
  PASSWORD_RESET_TTL_SECONDS,
  PASSWORD_RESETS_PER_ACCOUNT,
} from "./password-reset.ts";
import {
  EMAIL_VERIFICATION_TTL_SECONDS,
  isEmailChangeToken,
  isResendRequest,
  rejectUsedVerificationLink,
  withVerificationCallback,
} from "./email-verification.ts";

export type { AuthEnv };

/**
 * Where a reset link lands after the auth server checks its token: the web page, or the
 * native app through its `futrob://` scheme. Clients pass one of these as `redirectTo`.
 */
export const PASSWORD_RESET_WEB_CALLBACK = "/reset-password";
export const PASSWORD_RESET_APP_CALLBACK = "futrob://reset-password";

/** Sliding session lifetime (30 days) and refresh interval (24 hours) for web & mobile. */
export const SESSION_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;

function createMail(env: AuthEnv): AuthMailPort | undefined {
  switch (env.AUTH_EMAIL?.delivery) {
    case "log":
      return new LogAuthMail();
    case "resend":
      return new ResendAuthMail({ apiKey: env.AUTH_EMAIL.apiKey, from: env.AUTH_EMAIL.from });
    case "disabled":
    case undefined:
      return undefined;
  }
}

export interface ActorContactSync {
  syncCredentialUser(userId: string): Promise<void>;
}

export function createActorProvisioningHooks(
  actorProvisioner: ActorProvisionerPort,
  contacts?: ActorContactSync,
  reportDefect?: (cause: Error) => void,
) {
  async function syncContactBestEffort(userId: string): Promise<void> {
    if (!contacts) return;
    try {
      await contacts.syncCredentialUser(userId);
    } catch (cause) {
      reportDefect?.(cause instanceof Error ? cause : new Error("auth.contact_sync.failed"));
    }
  }

  return {
    session: {
      create: {
        // Provision the domain actor before issuing a session; this is required.
        before: async (session: { readonly userId: string }) => {
          await actorProvisioner.ensureActorForSubject(betterAuthSubject(session.userId));
        },
        // Contact projection is secondary: a transient write failure must not block sign-in.
        after: async (session: { readonly userId: string }) => {
          await syncContactBestEffort(session.userId);
        },
      },
    },
    user: {
      update: {
        after: async (user: { readonly id: string }) => {
          await syncContactBestEffort(user.id);
        },
      },
    },
  };
}

/**
 * Better Auth turns endpoint exceptions into HTTP responses without rethrowing,
 * so the server's error handler never sees them. Report only defects: 4xx
 * `APIError`s (bad credentials, rate limits) are expected responses.
 */
export function createAuthErrorHandler(
  reportDefect: (cause: Error) => void,
): NonNullable<BetterAuthOptions["onAPIError"]> {
  return {
    onError: (error) => {
      if (isAPIError(error) && error.statusCode < 500) return;
      reportDefect(error instanceof Error ? error : new Error("auth.endpoint.failed"));
    },
  };
}

// The database rate limiter runs before endpoint hooks. Both stages share
// one retry per HTTP request, without replaying the rate-limit increment,
// session renewal, or any other writes.
const sessionCheck = new AsyncLocalStorage<{ signal: AbortSignal; retried: boolean }>();

async function retrySessionRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (cause) {
    const check = sessionCheck.getStore();
    if (
      !check ||
      check.retried ||
      check.signal.aborted ||
      authPoolTimeout(cause) !== "connect_timeout"
    ) {
      throw cause;
    }
    check.retried = true;
    console.warn(JSON.stringify({ event: "auth.session.retry", reason: "connect_timeout" }));
    return read();
  }
}

function createAuthAdapter(db: AuthDb) {
  const createAdapter = drizzleAdapter(db, { provider: "pg", schema: authSchema });
  return (options: BetterAuthOptions) => {
    const adapter = createAdapter(options);
    return {
      ...adapter,
      findMany<T>(query: Parameters<typeof adapter.findMany>[0]) {
        const read = () => adapter.findMany<T>(query);
        return query.model === "rateLimit" ? retrySessionRead(read) : read();
      },
    };
  };
}

// Better Auth converts a failed lookup into FAILED_TO_GET_SESSION before Hono
// sees the error. Map terminal timeouts here, on the request-local adapter.
function createSessionReadHandler(reportDefect: (cause: Error) => void) {
  return createAuthMiddleware(async (ctx) => {
    if (ctx.request?.method !== "GET") return;
    const adapter = ctx.context.internalAdapter;
    ctx.context.internalAdapter = {
      ...adapter,
      async findSession(...args) {
        try {
          return await retrySessionRead(() => adapter.findSession(...args));
        } catch (cause) {
          const reason = authPoolTimeout(cause);
          if (!reason || !(cause instanceof Error)) throw cause;
          console.error(JSON.stringify({ event: "auth.session.unavailable", reason }));
          reportDefect(cause);
          throw new APIError(
            "SERVICE_UNAVAILABLE",
            { code: "auth.unavailable", messageKey: "errors.auth.unavailable", cause },
            { "Cache-Control": "no-store" },
          );
        }
      },
    };
  });
}

/**
 * Better Auth instance bound to the product Postgres (ADR-0021). The server
 * builds one per process over a shared pool.
 *
 * Cookies are set/read by Better Auth core on the Request/Response.
 *
 * `get-session` also returns the resolved `actorId` so web/BFF never query
 * identity tables; `null` means the user has no provisioned actor yet.
 */
export function createAuth(input: {
  readonly db: AuthDb;
  readonly env: AuthEnv;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly actorProvisioner?: ActorProvisionerPort;
  /** Overrides the adapter chosen by `AUTH_EMAIL_DELIVERY`; tests capture links with it. */
  readonly mail?: AuthMailPort;
  /**
   * Runs account email after the response (tracked background tasks), so asking for a reset
   * link takes as long whether or not the account exists. Omitted: email is awaited.
   */
  readonly runInBackground?: (task: Promise<unknown>) => void;
  readonly reportDefect: (cause: Error) => void;
}) {
  if (input.env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("auth: BETTER_AUTH_SECRET must contain at least 32 characters");
  }

  const actorProvisioner =
    input.actorProvisioner ??
    createPostgresActorProvisioner({ db: input.db, clock: input.clock, ids: input.ids });

  const mail = input.mail ?? createMail(input.env);
  // Set once the instance exists; only a failed verification resend asks it.
  let isSignedIn = async (_headers: Headers): Promise<boolean> => false;

  const auth = betterAuth({
    appName: "Futrob",
    baseURL: input.env.BETTER_AUTH_URL,
    secret: input.env.BETTER_AUTH_SECRET,
    trustedOrigins: [...input.env.BETTER_AUTH_TRUSTED_ORIGINS, PASSWORD_RESET_APP_CALLBACK],
    database: createAuthAdapter(input.db),
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    emailAndPassword: {
      enabled: true,
      // The answer to a reset request is the same whether or not the account exists; the
      // link is single use, expires, and the new password ends every session (AUTH-01).
      // Without a mail adapter the endpoint answers RESET_PASSWORD_DISABLED for every email.
      sendResetPassword: mail
        ? async ({ user, url, token }) => {
            // Better Auth stores the token before calling this. Only delivered links may count
            // toward the cap, so a suppressed or failed send drops its own token again.
            let sent = false;
            try {
              const open = await countOpenPasswordResets(input.db, user.id, input.clock.now());
              if (open <= PASSWORD_RESETS_PER_ACCOUNT) {
                await mail.sendPasswordReset({ to: user.email, name: user.name, url });
                sent = true;
              }
            } catch (cause) {
              input.reportDefect(cause instanceof Error ? cause : new Error("auth.mail.failed"));
            }
            if (sent) return;
            try {
              await deletePasswordReset(input.db, token);
            } catch (cause) {
              input.reportDefect(cause instanceof Error ? cause : new Error("auth.reset.cleanup"));
            }
          }
        : undefined,
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await deletePasswordResets(input.db, user.id);
      },
    },
    // Changing email sends a link to the new address; the old one stays valid until it is
    // opened. Without a mail adapter the endpoint answers CHANGE_EMAIL_DISABLED.
    user: { changeEmail: { enabled: mail !== undefined } },
    // AUTH-02: a new account gets a verification link, but signing in never waits for it.
    // The same callback carries email change links; their token names the new address.
    emailVerification: mail
      ? {
          sendOnSignUp: true,
          expiresIn: EMAIL_VERIFICATION_TTL_SECONDS,
          sendVerificationEmail: async ({ user, url, token }, request) => {
            if (isEmailChangeToken(token)) {
              await mail.sendEmailChangeVerification({ to: user.email, name: user.name, url });
              return;
            }
            // A failed send must not fail sign-up; the account can ask for another link. A
            // signed-in resend fails visibly so it can retry; an anonymous one answers as if it
            // sent, so the reply never tells which accounts exist.
            try {
              await mail.sendEmailVerification({
                to: user.email,
                name: user.name,
                url: withVerificationCallback(url),
              });
            } catch (cause) {
              if (isResendRequest(request) && (await isSignedIn(request.headers))) {
                throw cause;
              }
              input.reportDefect(cause instanceof Error ? cause : new Error("auth.mail.failed"));
            }
          },
        }
      : undefined,
    hooks: { before: rejectUsedVerificationLink },
    onAPIError: createAuthErrorHandler(input.reportDefect),
    rateLimit: {
      enabled: true,
      storage: "database",
      // Per IP; the per-account reset cap lives in `sendResetPassword`.
      customRules: {
        "/request-password-reset": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
      },
    },
    advanced: {
      backgroundTasks: input.runInBackground ? { handler: input.runInBackground } : undefined,
      // The server resolves the client IP and writes it here, replacing any
      // caller-supplied value (see client-ip.ts).
      ipAddress: {
        ipAddressHeaders: [CLIENT_IP_HEADER],
      },
    },
    // Provision before a session is issued. If the database fails, sign-in can be
    // retried and repairs an existing Better Auth user instead of stranding it.
    databaseHooks: createActorProvisioningHooks(
      actorProvisioner,
      { syncCredentialUser: (userId) => syncCredentialUserContact(input.db, userId) },
      input.reportDefect,
    ),
    plugins: [
      {
        id: "futrob-session-read",
        hooks: {
          before: [
            {
              matcher: (ctx) => ctx.path === "/get-session",
              handler: createSessionReadHandler(input.reportDefect),
            },
          ],
        },
      },
      // `bearer()` lets native clients (apps/mobile) present the session token
      // via `Authorization: Bearer <token>`; browsers keep using cookies.
      bearer(),
      customSession(async ({ user, session }) => ({
        user,
        session,
        actorId: await findActorIdForSubject(input.db, betterAuthSubject(user.id)),
      })),
    ],
  });
  isSignedIn = async (headers) => (await auth.api.getSession({ headers })) !== null;
  const handler = (request: Request) => {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/api/auth/get-session") {
      return auth.handler(request);
    }
    return sessionCheck.run({ signal: request.signal, retried: false }, () =>
      auth.handler(request),
    );
  };
  return { ...auth, handler, fetch: handler };
}

export type FutrobAuth = ReturnType<typeof createAuth>;
