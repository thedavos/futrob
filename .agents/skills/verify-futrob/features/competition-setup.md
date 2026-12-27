# Competition setup

An organizer creates an organization, a competition draft, and continues in setup. The same backend chain can be smoked with the CLI golden path through publish and fixture. This feature does not include Match Center or officializing results.

## Sub-features

- `setup-org` creates an organization from `/orgs/new` or from the organizer onboarding path.
- `setup-index` lists and filters organization competitions at `/orgs/$orgId/competitions`.
- `setup-draft` creates a draft from `/orgs/$orgId/competitions/new` with `Crear borrador`.
- `setup-wizard` opens `/orgs/$orgId/competitions/$competitionId/setup` with steps `information`, `format`, `rules`, `participants`, `review`.
- `competition-rules` opens `/orgs/$orgId/competitions/$competitionId/rules` from **Reglamento** in the competition sidebar.
- `setup-cli-twin` runs `e2e-golden-path` against the live API (org → teams → entries → publish → fixture).
- `setup-fixture-generate` previews and generates the first fixture of a published competition, of any format, from `/orgs/$orgId/competitions/$competitionId/fixture`. Recipe in [fixture-management](./fixture-management.md).
- `setup-forbidden` hides `Crear borrador` when the actor lacks `competitions.update`.

## How to get to it (user POV)

- Onboarding path `Organizar torneos` (intention → organization → optional game-account → review) finishes on `/orgs/$orgId` (org home) **without** creating a competition draft. Setup still starts from `/orgs/new` or from that org home / competitions index.
- After a completed onboarding, `/orgs/new` → `Crear organización` → `/orgs/$orgId/competitions`. Empty index CTA is `Nueva competición`. Org home `/orgs/$orgId` uses `Crear competición`.
- Open an existing draft's setup URL with `?step=information` (or format/rules/participants/review).
- From a terminal, after `npm run dev`: `npm run cli -- e2e-golden-path --actor <actorId>`.

## Driving it with verify-futrob

Preconditions:

- Signed-in actor that can create an organization (completed onboarding is enough for `/orgs/new`).
- `helpers/verify-futrob doctor` exits 0.
- Prefer Postgres `DATABASE_URL`. In-memory API loses orgs on API restart.
- CLI twin needs `FUTROB_INTERNAL_JOB_SECRET` equal to `apps/api/.env` and `--actor` set.

- **Preview a new organization.** Open `/orgs/new` directly, from the workspace selector via `Añadir o crear` → `Crear organización`, or by searching for `Crear organización`. Type a name, check the suggested address and the browser time zone, then expand `Dirección pública`. Enter an existing address, leave the field and try the suggested alternative. Change the name and verify that the custom address is retained. Expand `Zona horaria` and choose another zone. Pick and remove a local crest. Check the side preview on desktop and the top preview on mobile. On a shared database, stop before submitting.
- **Create org (UI, isolated database).** Open `/orgs/new`. Heading `Crear organización`. Fill `Nombre de la organización` with `Verify Org <run-id>`. The form uses the browser time zone. Choose `Crear organización`. The URL becomes `/orgs/<organizationId>/competitions` (heading `Competiciones`). Copy that id from the address bar; do not retype it from memory or OCR.
- **Competition index (UI).** Choose `Competiciones` in the organization sidebar. With active, draft and finished competitions, search for a name in the collapsed history and check that the match appears. Try a missing name and choose `Limpiar filtros`. Expand the history, open a draft through its actions menu and go back. Check that the history stays open. Change `Ordenar competiciones` and `Estado`, open a competition and go back to verify the selection. Check the compact rows and mobile actions menu at a narrow width.
- **Create draft (UI).** From the competitions index empty state, choose `Nueva competición`, or open `/orgs/<organizationId>/competitions/new` with the address-bar id. Heading `Crear competición`. Fill `Nombre de la competición`, choose a platform, `Región deportiva` and `Formato inicial`. Open `Comparar formatos` and select a different diagram. Check that the field and `Vista previa` update together. Change the cover, expand `Fechas`, set dates and choose `Crear borrador`. The URL becomes `/orgs/<organizationId>/competitions/<competitionId>/setup`.
- **Setup.** The setup view is reachable. The header title is `Configurar competición` with a `Borrador` badge (not `Configurar <name>`). Stepper label `Información`, body heading `Información general`, and field `Nombre de la competición` are visible (default when `?step=` is absent). The action bar has `Guardar borrador` and `Continuar`. Do not claim publish, fixture, or Match Center unless you actually drive those controls in the UI.
- **Result source.** On a disposable draft in `Información`, switch `Fuente de resultados` from `Automático (EA Clubs)` to `Manual`. Enable `Registrar estadísticas básicas por jugador`, save and reload. Check both selections and the absence of `Asociación con EA` under `Participantes`. Restore automatic results, save and reload. The checkbox disappears. For scoring use [Match Center](./results-match-center.md).
- **Compact navigation.** In `Configuración de competición`, use the five buttons by accessible name (for example `Formato · Paso 2 de 5`). In `Formato`, choose `Eliminatoria` and set 8 expected teams and 2 matches per encounter. Check 3 rounds, 7 encounters and 14 matches. With 16 teams expect 30 matches. Jump to `Reglas`, open `Reprogramación`, then return to `Formato` and check the estimate is retained. The team estimate and legs are local to the editor. Reopening the URL resets them. On a phone check all actions fit and the active step stays labeled.
- **Pending changes.** Edit the name and navigate directly to participants or review. Opening registration and publishing stay disabled until saving. Review shows the saved name. Choose `Guardar borrador` and check the updated summary after reload. The mobile save icon has the same accessible name.
- **Review.** Open `?step=review`. Heading `Resumen de configuración`. Left-column summary blocks `Información general`, `Formato`, `Reglas`, and `Participantes` each have `Editar` (`aria-label` `Editar {title}`). `Participantes` sits below the fold when the window is short — scroll the left column; a screenshot that stops at `Reglas` is incomplete. Right-column `Vista previa` and `Lista para publicar` have no `Editar`. The action bar has `Guardar borrador`, no `Continuar`, plus `Abrir inscripciones` or `Cerrar inscripciones`, and `Publicar competición`. Do not expect vueltas, equipos previstos, a reglamento, team shields, or invitation counts.
- **Compact setup actions.** Below 768 px, when registration is available, open `Más acciones` for `Guardar borrador` and the registration command in participants and review. Escape returns to the trigger. Continue or publish stays visible.
- **Participants.** Open `?step=participants` (or the stepper `Participantes`) using the organization and competition ids from the address bar after create, not from a screenshot OCR. The action bar includes `Guardar borrador`, `Continuar`, and `Abrir inscripciones` or `Cerrar inscripciones`. It does not include `Publicar competición`. Empty body title `Aún no hay equipos`; `Invitar equipo` may show; driving invitations is not this seed.
- **CLI twin.** From the repo root:

  ```bash
  export FUTROB_INTERNAL_JOB_SECRET="$(grep '^INTERNAL_JOB_SECRET=' apps/api/.env | cut -d= -f2)"
  npm run cli -- e2e-golden-path --actor <actorId-from-signup>
  ```

  Exit code 0. Stdout contains `Golden path OK` and JSON with `organizationId`, `competitionId`, `fixturePlanId`, `encounterCount`. Save stdout to evidence. This proves the API chain, not the web wizard.
- **Proof.** UI: screenshot + ARIA of the new org home and of setup `Información`. CLI: command transcript with exit 0. Record both entry points if both were used; if only CLI ran, say the UI entry is unverified.

### Competition rules

Use an authorized demo account and the competition sidebar. Compare the format, team range and roster limit to the draft. Confirm the common panel shows the standings order, away goals and result confirmation. On mobile it follows the stage rules.

- With one stage, check the rules directly and verify that there are no stage tabs or comparison action.
- With two stages, select the second tab, open **Comparar etapas**, toggle **Solo diferencias**, expand **Reglas de Futrob** and use **Volver a etapas**. The second tab stays selected. For identical rules the filter shows an explanation and can be cleared. When one stage disables rescheduling, its inactive values show a dash.
- On an editable draft, **Editar reglas** opens the same competition at `setup?step=rules`. Leave without saving. Check **Solo lectura** for a locked competition or a reader without update access. A refused read must reveal no rule values or edit action.

## Gotchas

- Organizer onboarding creates an organization only and lands on `/orgs/$orgId`. It does not create a competition draft or return a setup URL. `/orgs/new` is the seed UI entry for a later org (or the first org after the player path). Do not mix the two recipes without saying which entry you used.
- `Crear borrador` is hidden on the draft form when `canCreate` is false. That is a permission outcome, not a missing button bug.
- `e2e-golden-path` stops at fixture. It does not sync EA, select official matches, or publish a portal.
- Fixture-managed encounters reject manual `snapshot-set` with 409 `scheduling.fixture_managed_conflict`.
- JSON mutating API calls without `Content-Type: application/json` return 415 `api.unsupported_media_type`. The CLI SDK sets that header; do not treat a 415 from raw curl as a domain failure. Malformed JSON is 400 `api.validation_error`.
- After `Crear organización` the URL is `/orgs/$orgId/competitions` (heading `Competiciones`, empty `Sin competiciones todavía`, CTA `Nueva competición`). `/orgs/$orgId` is a real organization home (`Crear competición`), not a stub, and is not the create redirect target.
- On Postgres, `--actor` must be a real `actors.id` from signup. Invented ids such as `actor_demo` fail the actor foreign key.
- Unique org names: reuse of `Verify Org <run-id>` can fail. Always include the run id.
- The draft form includes teams, dates and a cover. FC 27 is assigned automatically. The minimum defaults to two teams.
- After `Crear borrador`, the URL is `/orgs/$orgId/competitions/$competitionId/setup` without `?step=`. The wizard defaults to `information`. The header title is `Configurar competición` (not the competition name). Assert the stepper `Información`, the body heading `Información general`, and field `Nombre de la competición`. The same information step also shows capacity (`Mínimo de equipos` / `Máximo de equipos`), optional `Fechas`, and `Identidad visual` / portada — those belong here, not on a later step.
- A mistyped organization or competition id on setup (`?step=review` and `?step=participants` included) yields a load error (`No se pudo cargar el borrador de la competición`). Paste ids from the address bar or from `comp-show` / Postgres. Screenshot OCR commonly swaps hex lookalikes (`8`/`9`, `0`/`1`, `a`/`e`, `b`/`c`, `f`/`7`); that is the same 404 `authorization.scope_not_found`, not wizard-enforced sequencing. Re-entry with the real ids loads `Configurar competición` and `Borrador`.
- The competitions index empty CTA is `Nueva competición`. A non-empty index and the organization home expose `Crear competición` with `competitions.update`. In the workspace switcher or command palette, try `Crear competición` with zero, one and multiple eligible organizations. Expect `Crear organización`, direct entry and `Elegir organización`, respectively.
- Unsaved wizard edits show caption `Cambios sin guardar` in the action bar. Changing step keeps them; leaving the setup route opens `¿Descartar los cambios sin guardar?` (`Seguir editando` / `Descartar cambios`). A failed save keeps the draft.
- `Guardar borrador` sits on the setup action bar with `Continuar` (steps 1–4) or with registration/publish (review). It is not a substitute for `Crear borrador` or `Publicar competición`.
- A mistyped organization id on `/orgs/<id>/competitions/new` yields `scope-not-found` and the same forbidden copy as a real permission miss. Always paste the id from the address bar after `Crear organización`.
- Never treat the CLI twin as a substitute for the UI entry points listed above.
