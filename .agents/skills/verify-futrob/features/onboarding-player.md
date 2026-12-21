# Onboarding (player)

After signup, a new actor picks `Empezar como jugador`, may skip EA details, confirms, and reaches the personal player space at `/player` without creating an organization.

## Sub-features

- `onb-intention` offers `Organizar torneos`, `Usar una invitación` and `Empezar como jugador`.
- `onb-player-account` opens `¿Con qué cuenta juegas?` and allows `Omitir por ahora`. `Guardar y continuar` stays disabled until a field has a value.
- `onb-player-club` opens `¿Cuál es tu club?` and allows skip.
- `onb-player-club-unavailable` when EA fails while resolving a chosen club, finishing still lands on `/player` and shows the warning `Tu club quedó sin asociar` with link `Ir a Datos de juego` and button `Cerrar aviso`.
- `onb-player-review` shows `Confirma tu configuración` with `Perfil de jugador listo · Datos EA para después` when skipped.
- `onb-player-finish` submits `Entrar a mi espacio` and lands on `/player` with heading `Inicio`.
- `onb-player-guard` sending an incomplete actor to `/player`, `/orgs` or any other authenticated page returns them to `/onboarding`.
- `onb-club-handoff` the landing `Crear cuenta con este club` link (`/onboarding/club?club=<id>&platform=<p>`) opens the player review with that club selected; if the club lookup fails it opens `¿Cuál es tu club?` with nothing selected. A completed actor goes to `/player/game-accounts`.
- `onb-competition-handoff` the landing `Unirme` link (`/onboarding/review?competition=<id>`, plus the club params when a club was picked) opens the player review, keeps the competition in the local draft, and finishes with `Continuar a la inscripción` on `/player/competitions/<id>?apply=true&teamName=<club>`. A completed actor goes straight there.
- `onb-access` on a direct visit to `/onboarding/review?intent=player-plus`, a fresh server account check for the confirmed actor avoids a second browser GET to `/api/v1/identity/account/deletion`. Hold the session and a fallback account read separately. The same status stays visible from `Verificando tu sesión…` to `Preparando tu cuenta…` without another fade. A failed check offers `Reintentar` before review can open.
- `onb-resume` reloading mid-flow keeps the draft and reopens the step the actor reached.

## How to get to it (user POV)

- Finish `/signup` (new account always enters onboarding).
- Open `/onboarding` or `/onboarding/intention` while signed in and incomplete.
- From the landing club search (`/#demo`), choose `Crear cuenta con este club` and sign up.
- Choose `Empezar como jugador`.
- Optional: fill `Identificador de EA` and select a platform, then choose `Guardar y continuar`, or choose `Omitir por ahora` on account and club steps.
- Confirm with `Entrar a mi espacio`.

## Driving it with verify-futrob

Preconditions:

- A disposable signed-in actor that has **not** completed onboarding (fresh signup from [auth](./auth.md)).
- `helpers/verify-futrob doctor` exits 0.

- **Intention.** Open `/onboarding/intention`. Each illustrated button opens its next step immediately. Check that the progress indicator first appears on that step. From `Organizar torneos` or `Usar una invitación`, use `Volver` to choose another path. Returning to the same path preserves its draft. Switching paths clears it.
- **Pick player.** Choose `Empezar como jugador`. The URL becomes `/onboarding/game-account`. The heading is `¿Con qué cuenta juegas?`.
- **Skip account.** `Guardar y continuar` is disabled while the form is empty. Choose `Omitir por ahora`. The URL becomes `/onboarding/club`. The heading is `¿Cuál es tu club?`.
- **Skip club.** Choose `Omitir por ahora`. The URL becomes `/onboarding/review`. The heading is `Confirma tu configuración`. Visible copy includes `Perfil de jugador listo · Datos EA para después` or `Sin club asociado por ahora`.
- **Finish.** Choose `Entrar a mi espacio`. At `/player`, wait for the review overlay to close and for the heading `Inicio`, the hero `Empieza con tus datos de juego` with `Registrar identificador`, and the sidebar links `Mis partidos` and `Mis estadísticas`. The command bar shows `Sin organización`, and the account-menu trigger shows the given name. An unverified account also shows the shell banner `Confirma tu correo`.
- **EA ID saved, club skipped.** At `/player`, check the greeting, `¿En qué club juegas?` and the shortcuts to competitions and invitations. Open `Buscar mi club`, close `Añadir club` with Escape and check that no failure warning appears. A failed association instead offers `Buscar de nuevo`. Dismissing the warning clears `clubAssociation=failed`.
- **Guard (separate incomplete actor).** Open `/player` before finishing review. The app must not show the completed home (`Inicio` with the player sidebar); it returns to `/onboarding`.
- **Resume (optional).** On the club step, reload the page. The heading is still `¿Cuál es tu club?`; going back shows the EA identifier you typed.
- **Proof.** Screenshot + ARIA of intention, of review before confirm, and of `/player` after finish. Record that the path was `player`, not `organization` or `invitation`.

## Gotchas

- There is no `/onboarding/team` route. Do not open it as a step.
- Club search hits EA through the API. Skipping club is the safe seed proof; a live search is optional and rate-limited.
- If EA is unavailable after a club was chosen, the finish response carries `externalClubAssociation: "failed"` and `/player?clubAssociation=failed` shows the warning. From a landing «Unirme» handoff the finish lands on the competition instead, and `/player/competitions/<id>?apply=true&teamName=…&clubAssociation=failed` shows the same warning above the application; closing it keeps the application open. A club EA does not know (404) still blocks the finish. Only claim the warning path from a real provider failure or the Storybook story `Product/Onboarding/Flow › Club Association Failed`.
- Re-finishing must not create a second organization or competition. This recipe never creates those.
- Organizer (`Organizar torneos`) and invitation (`Usar una invitación`) are other entry points. Completing the player path does not verify them.
- The onboarding guard can briefly show `Cargando tus datos…` (`player.onboarding.checking`). The home subtitle `Cargando tu actividad…` (`player.home.subtitle.loading`) can stay visible on a ready home without a selected club. Use the hero and sidebar as the completion signals.
- The incomplete-actor guard lands on `/onboarding`, which reopens the stored step, or the first earlier step whose data this browser no longer has. A fresh actor lands on `/onboarding/intention`.
- An invitation link (`/invitations/accept/<code>`) opened by an incomplete actor goes to `/onboarding/invitation?invitation=<code>` with the code filled in; it is not accepted until the review step.
- A club handoff URL is read only when onboarding is entered. The flow then moves to `/onboarding/review` and drops the search params; reloading there resumes from the local draft, not the URL.
- The draft lives in `localStorage` under `futrob:onboarding-draft:<userId>`. Clear it to test a resume from another device.
- Locate the headings by accessible name. `Inicio` and `Empieza con tus datos de juego` are both level-one headings.
