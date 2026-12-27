# Auth

Auth lets a visitor create a credentials account, verify its email, sign in or reset a forgotten password, then lands inside the authenticated app (onboarding or a post-auth destination) with a Better Auth cookie. A wrong password stays on `/login` with a safe error.

## Sub-features

- `auth-organization-picker` offers a choice at `/orgs` for a signed-in actor with multiple memberships.
- `auth-login-form` shows email and password fields and submits `Iniciar sesión`.
- `auth-login-reject` keeps the visitor on `/login` for a bad password and shows an alert.
- `auth-signup-form` collects name, email, password, and `Repetir contraseña` and submits `Crear cuenta`.
- `auth-signup-consent` shows terms and privacy links before `Crear cuenta`.
- `auth-signup-destination` follows a safe `redirectTo`, otherwise opens `/onboarding/intention`.
- `auth-gate` sends an anonymous visit to `/login` when opening an `_app` route such as `/player`.
- `auth-session-retry` keeps the destination private if `get-session` fails. Only a confirmed anonymous session or a 401 goes to login.
- `auth-tab-return` hides private content while the tab is hidden and shows it again in the first frame back when the shared identity epoch in `localStorage` (`futrob:identity-epoch`) is still the one the tab confirmed and no `futrob:identity-pending:*` marker exists; otherwise `Verificando tu sesión…` stays until `get-session` answers. Sign-in, sign-up, sign-out, password reset and account deletion write the pending marker before their request and a new epoch after it.
- `auth-cross-link` moves between `/login` and `/signup` via `Crear una cuenta` and `Iniciar sesión`.
- `auth-forgot-password` asks for a reset link at `/forgot-password`; the confirmation is identical for known and unknown emails.
- `auth-email-verification` sends a link on signup without delaying onboarding; `/verify-email` confirms it once. The recovery action on a used or expired link depends on the current session. The shell shows `Confirma tu correo` until the account is verified.
- `auth-reset-password` sets a new password at `/reset-password?token=…`; a used or expired link shows `Este enlace ya no sirve` and `Pedir otro enlace`.

## How to get to it (user POV)

- After onboarding, sign in without a redirect with at least two memberships, or open `/orgs` directly. The workspace selector opens an individual organization instead.

- Open `/login` or choose `Iniciar sesión` on the landing header.
- Open `/signup` or choose `Crear competición` on the landing header, hero, or below-fold final CTA. The signup form submit is still `Crear cuenta`.
- Open `/player` (or another `_app` route) with no session; the gate redirects to `/login`.
- After signup, the product sends the actor to onboarding.
- On `/login`, choose `¿Olvidaste tu contraseña?` below the password field, aligned to its right edge; the reset email link lands on `/reset-password`.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0.
- Use a disposable email `verify-<run-id>@example.test` that does not already exist for signup proofs.
- Do not reuse the operator's personal account.

- **Gate.** Open `/player` with no session. The URL becomes `/login` (typical search `redirectTo=%2Fplayer`, but do not require a particular `redirectTo`; `/login` in that query is unsafe and ignored by resume). The page shows `Verificando tu sesión…` only briefly, then `Inicia sesión`. Repeat with `/player/statistics?club=10754&from=2026-08-10&to=2026-08-16`, substituting an associated club. Check that login settles once and signing in with a player who completed onboarding restores the club and both dates.
- **Session outage.** From a protected destination, simulate a 500 or 503 on `GET /api/auth/get-session` after successful sign-in. Confirm the URL stays on the destination and the alert offers `Reintentar`. Restore the endpoint, press it, and confirm the destination and a reload succeed without another sign-in.
- **Cross-link.** On `/login`, choose `Crear una cuenta`. The URL is `/signup` and the heading is `Crea tu cuenta`. Choose `Iniciar sesión` in the footer. The URL is `/login`.
- **Reject login.** On `/login`, fill the textbox named `Correo electrónico` (placeholder `ejemplo@correo.com`) with `nobody-verify@example.test` and the textbox named `Contraseña` (placeholder `Ingresa tu contraseña`) with `wrong-password-verify`. Choose `Iniciar sesión`. A `role=alert` reads `El correo o la contraseña no son correctos.` The URL stays `/login`.
- **Signup consent.** On `/signup`, links named `Términos de servicio` (`/terms`) and `Política de privacidad` (`/privacy`) appear before the submit button `Crear cuenta`.
- **Signup.** On `/signup`, fill the textbox named `Nombre completo` with `Verify Player`, `Correo electrónico` with the disposable address, `Contraseña` with a value that meets the visible hint (`Mínimo 8 caracteres, incluyendo letras y números.`), and `Repetir contraseña` with the same value. Choose `Crear cuenta`. After success the URL is `/onboarding/intention`. The heading `¿Cómo quieres empezar?` appears. The actor must not land on `/orgs` or `/player` yet.
- **Login existing.** Sign out if a session remains (`Cerrar sesión` in the account menu after onboarding; otherwise reload `/login` in a fresh profile). Sign in with the disposable credentials. Destination follows `actor_onboarding`: incomplete → `/onboarding`; complete without memberships → `/player`; one membership → that organization; multiple memberships → `/orgs` unless an explicit redirect takes priority.
- **Choose an organization.** Use the seeded `multi-rol` account for the two-organization case. Check `Tus organizaciones` after login and on a direct visit. Open `Club Multi` (Organizador) and `Liga Andina` (Staff) by keyboard. Check each home heading, returning with Back. Also open `Unirme a otra` and `Crear organización`, then return without submitting. With six or more memberships, search by name without accents, filter to zero matches and choose `Limpiar búsqueda`. Check restored focus and results. Use the Storybook example for this last case if no such account exists, and report that separately from live proof.
- **Forgot password.** Requires `AUTH_EMAIL_DELIVERY=log` in `apps/auth/.env`. On `/login`, choose `¿Olvidaste tu contraseña?`. The URL is `/forgot-password`, heading `Recupera tu contraseña`. Fill `Correo electrónico` with the disposable account and choose `Enviar enlace`: the alert `Revisa tu correo` appears. Repeat with `nobody-verify@example.test`: the same alert appears (no enumeration). The auth server log has one `auth.mail.password_reset` line, for the existing account only.
- **Reset password.** Open the `url` from that log line. It redirects to `/reset-password?token=…`, heading `Elige una contraseña nueva`. Fill `Contraseña nueva` and `Repetir contraseña`, choose `Guardar contraseña`: the alert `Contraseña actualizada` appears. Signing in with the old password is rejected; the new one works, and any session opened before the reset is gone.
- **Dead link.** Open the same log `url` again. It lands on `/reset-password?error=INVALID_TOKEN` with `Este enlace ya no sirve` and the link `Pedir otro enlace` (`/forgot-password`).
- **Email verification.** Requires `AUTH_EMAIL_DELIVERY=log`. After signup, the auth server log has one `auth.mail.email_verification` line and a direct signup lands on `/onboarding/intention`. Once onboarding is done, look for one `Confirma tu correo` notice with the disposable address. Use `Reenviar enlace` on Home and other signed-in pages. On a narrow screen, check that the address wraps and the action sits below it. An unverified session can use `Enviar otro enlace` on an expired link. A signed-out visitor must sign in first. Open the logged `url`: it lands on `/verify-email`, heading `Confirma tu correo`, alert `Correo confirmado`; the shell notice is gone on the next load. Open the same `url` again: `/verify-email?error=TOKEN_USED` shows `Tu correo ya está confirmado`. Demo accounts (`@demo.futrob.test`) are seeded verified and never show the notice.
- **Tab return.** Sign in, open `/player` in a second tab of the same profile and sign out there. The first tab gets `storage` events for `futrob:identity-pending:<id>` (added), `futrob:identity-epoch` (changed) and the pending key (removed), and covers its content at once. A refused login leaves no `futrob:identity-*` key behind. Native hide/show needs a real browser window: the T3 preview browser pins `document.visibilityState` to `visible`, so the first-frame reopen and background revalidation are proven by `private-content-gate.test.tsx`, not by a live drive there.
- **Proof.** Screenshot + ARIA of the login reject alert, and of the post-signup onboarding heading. Record the disposable email in `NOTES.md` (not the password).

## Gotchas

- After onboarding, sign-out lives in the authenticated shell: menu trigger `Abrir menú de cuenta`, item `Cerrar sesión`. Bare `/onboarding` has no account menu — reload `/login` in a fresh profile if you still need a clean session mid-onboarding.
- Client navigation from `/signup` → `/login` (footer `Iniciar sesión`) can update the URL before the login accessibility tree paints. If the heading is still `Crea tu cuenta`, open `/login` once more and wait for `Inicia sesión`. Filling the reject-login form on that stale tree submits nothing useful; retry on a freshly loaded `/login`.
- A 200 login followed by `Verificando tu sesión…` forever or a bounce back to `/login` is usually a `BETTER_AUTH_URL` / cookie origin mismatch in `apps/auth/.env` or a missing `FUTROB_AUTH_BASE_URL` / `AUTH_PROXY_SECRET` in `apps/web/.dev.vars`, not a bad password.
- The first anonymous `/player` visit can stall on `Verificando tu sesión…` or the renderer can Aw Snap (Chrome error 5) before the client `Navigate` to `/login`. That is **not** a passing gate and is **not** the secret-mismatch case above (mismatch is after a 200 login). Isolate that attempt in its own browser/profile so a wedged `/_app` renderer does not take down the rest of the drive. Retry `/player` once, or open `/login` directly and still prove the login form. A pass remains: URL `/login` and heading `Inicia sesión`. Mark the `/player` gate `verified-unreachable` when both attempts stall.
- Signup validation is client-side first. An empty submit is not an auth-backend proof.
- Auth textboxes are labelled (`Correo electrónico`, `Contraseña`, `Nombre completo`, and on signup `Repetir contraseña`). Placeholders (`ejemplo@correo.com`, `Ingresa tu contraseña`, `Crea una contraseña`, `Repite tu contraseña`) are hints, not the accessible name. Target the FieldLabel. Password fields are `input type="password"`, which has no `textbox` role, so `getByRole('textbox', { name: 'Contraseña' })` finds nothing. The visibility toggle is labelled `Mostrar contraseña`, so a substring `getByLabel('Contraseña')` matches it too. In Playwright use `getByLabel('Contraseña', { exact: true })` (and `getByLabel('Repetir contraseña', { exact: true })` on signup), then fill without pressing the toggle.
- Signup password policy is 8+ characters **and** at least one letter and one number. `12345678` fails client validation.
- Do not put the password, session cookie, or Better Auth token in evidence files.
- Never record the reset `url` or its token in evidence: it is a credential until used. Redact it in logs you keep.
- Never record a verification `url` either; redact it like the reset link.
- More than 3 reset requests per minute from one IP answer 429 (`Demasiados intentos…`); an account receives at most 3 live links.
- Mobile `/login` is a different surface. This feature is web only.
