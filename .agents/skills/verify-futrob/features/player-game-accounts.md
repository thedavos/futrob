# Player game accounts

Datos de juego manages the player's EA identifier and associated clubs. The featured club follows the personal workspace selection used by Mis partidos and Mis estadísticas.

## Sub-features

- `game-account-setup` registers the platform, club and EA identifier.
- `game-account-edit` edits the existing identifier.
- `game-club-add` associates a club with the profile.
- `game-club-switch` changes the active club and opens the player's match or statistics view.
- `game-account-inbox` opens the personal invitations inbox.

## How to get to it (user POV)

- From the personal workspace select `Datos de juego` in the sidebar, or open `/player/game-accounts`.
- Signed-out visitors should reach the login screen.

## Driving it with verify-futrob

Use disposable accounts with completed onboarding. For writes use a worktree database. Check the initial state before each drive.

- Open the old bookmark `/player/ea-clubs`. It should be replaced by `/player/game-accounts`. Check club names, crests, IDs, platforms and dates in both locales.
- With clubs but no identifier, choose `Registrar identificador`, select the platform and enter an EA ID. Check the same club remains active without a new club search.
- With neither an identifier nor a club, use `Añadir club` to link only a club. To set up both, choose `Empezar registro`, select a platform and continue. Search by club name, select a result, continue and enter the EA identifier. Choose `Registra tu identificador`, reload and check both the identifier and the active club.
- With an identifier and no clubs, use `Buscar mi club`. Check the same dialog from Inicio, Mis partidos, the workspace selector and quick search. On mobile it opens as a bottom sheet.
- Search for a name with multiple matches. Check up to three crests (or initials) with names and IDs. Choose a different card and check that the header follows the selection. Editing the query or changing platform clears the results and hides the confirmation.
- Disconnect after choosing a club and confirm. Check the error, retained selection and ability to dismiss. Restore connectivity and verify the club was not added automatically.
- Search again, choose a club and confirm `Añadir club`. Check the confirmation and temporary `Recién añadido` label. If there was an active club it stays selected. Reload and check the same clubs without the temporary label. Link the same club again and check that it stays in place, with a single entry and a `Club actualizado` confirmation.
- With three clubs, click a club name in `Otros clubes`. The previous active club takes that row and the untouched row stays put. Focus the other club button and press Enter. Check the header and cover agree. Choose `Actualizar datos`, reload and check the selection again.
- Follow `Mis partidos` and `Mis estadísticas` from the cover, returning between visits. Verify the same club in both destinations. Follow `Invitaciones` from the main content and verify `/invitations`.
- Open `Añadir club` and dismiss with Escape. Choose `Editar identificador`, save a new value, reload and check the identifier and selected club. Restore the original identifier.
- At narrow widths, check that the refresh and club buttons retain their accessible names and there is no horizontal overflow.

### Player profile

Feature id `player-profile`. Use a disposable account and restore its original name.

1. Open **Perfil** from the account menu over a filtered page. Also load
   `/player/profile` directly. Compare the name, initials or avatar, read-only email
   and linked platform identifiers. On mobile, use the account avatar or **Más** and the account menu.
   Verify that only `/player` selects **Inicio**. The direct profile has no active
   sidebar link. Opening and closing the dialog preserves the underlying selection.
   Check both the highlight and `aria-current` on desktop and mobile.
2. Choose **Editar nombre**. Check focus and the absence of save actions until the
   trimmed value changes. Try whitespace, cancel an edit and check the pencil regains
   focus. Keep an edit across a viewport change and a section switch.
3. Check **Seguir editando** on close. Follow **Gestionar** with a draft and confirm
   **Descartar cambios** once. Verify Datos de juego opens. Check the statistics
   shortcut closes both overlays. Without a linked account check **Añadir cuenta**.
4. Save a new name. Check for a single `Perfil guardado.` toast in `Notificaciones`.
   Verify the name by reloading the direct page, restore the original name
   and reopen the overlay. Cover pending, failed save and retry states in the account
   stories and tests. Never record credentials or session data.

### Top bar

Feature id `shell-topbar`. Use the same fixtures as sidebar navigation.

1. In **Inicio** check the game identifier and active club. The expanded sidebar
   owns the crest. Collapse it, then expand it again. The crest should move
   between the top bar and the selector. Without a club, keep the game identifier.
2. At 320 and 390 px check the crest or initials. Open and dismiss the menu.
   Switch to a competition and an organization. Check the space name and role
   in the bar and switch back to the personal space.
3. Open **Buscar o ir a…** by button and with Ctrl+K or Cmd+K. Check the empty
   result, filter to **Mis partidos**, then dismiss with Escape and check focus.
4. Open **Mis competiciones** at 768 px and on mobile. Follow **Aceptar invitación**
   from the top bar on desktop and from the bottom action bar on mobile.
   Verify the destination without redeeming an invitation.
5. With a club and a captain role, search for **partidos**. Check the personal
   club and the competition names, destinations and roles. Choose a competition
   with ArrowDown and Enter. Reopen search and return through the club.
6. At desktop and 320–390 px, choose **Espacios** and search for **partidos**.
   **Ver todos los resultados** keeps the query and returns focus to the input.
   Clear the query, select **Acciones**, close and reopen. Check **Todo** is active.
   Never list destinations that require missing permissions.

### Sidebar navigation

Feature id `shell-sidebar`. Use a personal workspace with and without a club and a
competition with a captain. Keep an organization operator fixture for administration links.

1. Check the workspace selector, permitted groups and account menu. Only the matching
   link is current, including on nested match pages. Groups without permitted links disappear.
2. Collapse, navigate by the named icons, and expand. Check that the current link
   survives and that keyboard focus remains distinct from the selected indicator.
3. In **Con pendientes**, verify the queue count for populated and paginated responses,
   the empty message, loading and retry. Check that the flat links remain reachable.
4. At 320 and 390 px check the bottom links for each workspace and open **Más**.
   Compare shortcuts with permitted desktop destinations. Check the pending dot,
   preview and expansion. With a shell command, open the full menu beside it.
   With editing actions, open it from the header. Follow a link or a pending task and
   verify the sheet closes. Restore the original layout and confirm it after reload.
5. Open the current workspace in the sidebar, mobile header or **Más → Cambiar de espacio**. Check the crest,
   name and role in the header and the remaining groups. With no spaces, open
   **Añadir club** and cancel. With a club, switch to a competition and back.
6. For fewer than six spaces, including the active one, check search is hidden.
   With six or more, search by name without accents. Test no matches, clearing,
   **Añadir o crear** and **Volver**, then choose a result by keyboard. Reopen
   the selector and verify the new workspace and a fresh search field. On mobile,
   check that selecting a result also dismisses the navigation sheet.

### Account preferences

Feature id `account-preferences`. Use a disposable account. Record and restore the
original layout, language and non-critical email choice.

1. Open **Configuración** from the account menu on desktop. On mobile open the
   **Más** panel first. Also switch from **Perfil** to **Preferencias**.
2. Compare the two sidebar previews. Change the selected radio with the arrow keys
   and check focus, the new order, the success message and the actual sidebar
   after closing. Reload and verify that the account moved on desktop and stayed in the panel footer on mobile.
3. Toggle informational emails and change the language. Verify the saved locale
   and opt-in after reload. Confirm the notice about critical messages stays visible.
4. Check the initial load, write failures and overlapping saves with the account
   tests. Confirm rollback restores the preview and reports the error.

### Account security

Feature id `account-security`. Use two independent browser sessions for the same
disposable account on an isolated database. Use the local mail adapter. Keep all
credentials, verification URLs and session tokens out of evidence.

1. Open **Configuración → Seguridad** from the account menu. Also enter via
   **Perfil** from mobile navigation. Check **Contraseña** is selected initially.
2. Exercise the length and confirmation rules before submit. Reveal one field,
   switch to **Correo de acceso** with the arrow keys and return. Check the
   draft remains and is masked again. Check both layouts at narrow widths.
3. Check that a wrong current password leaves both sessions active. Save a valid
   new password, check the confirmation and empty fields on dismissal, verify
   the other session was revoked and sign in again with the new password.
4. Reject an unchanged email. Request a new address, check the old address in
   the current session, follow the local confirmation link to `/player/profile`
   and verify the new address. Restore the disposable account or remove its
   isolated database. Distinguish log delivery from real email delivery.

### Account sessions

Feature id `account-sessions`. Use separate browser contexts on an isolated database
with one disposable account. Never save session tokens or cookies in evidence.

1. Open the account menu → **Configuración → Sesiones**. On mobile also enter
   through **Perfil**. Check that the active tab stays visible across breakpoints.
2. Check the current session appears first and has no sign-out control. Confirm
   only one row expands at a time and shows both timestamps. Collapse and expand
   with the keyboard. Verify the trigger stays visible during the transition.
3. With three sessions, cancel both kinds of confirmation and check focus and
   continued access. Revoke one other session. Verify its context is signed out,
   the other two still work and the bulk action disappears.
4. Start another session and reload the list. Confirm **Cerrar las demás**,
   verify only the original context remains authenticated and reload to check
   the single-session state. Cover API failures, missing current session and
   retry in the account component tests.

### Account deletion

Signed out, follow the deletion link from `/privacy` or open `/account/delete`. Check **Solicitar eliminación de cuenta**, **Correo de tu cuenta** and the return link to privacy. Only submit with an isolated test mailbox. The request starts email verification. It does not prove that deletion was scheduled. Keep the one-time URL out of evidence.

Feature id `account-delete`. Use only a disposable account in an isolated local
database. Keep credentials and session tokens out of the evidence.

1. Open **Configuración → Eliminar cuenta** from the account menu. On phones also
   enter through **Perfil**. Check the 30-day period and the removed and retained data.
2. Choose **Revisar eliminación**. Verify the projected date, session warning and
   disabled submit button until the current password is entered. Dismiss with
   Escape and **Mantener mi cuenta**. Check focus returns and the password clears.
3. Check a wrong password leaves the account active. Schedule on the disposable
   account, verify sign-out, sign back in and compare the scheduled date. Choose
   **Cancelar eliminación**, reload and check that account access is restored.
4. Check a captain, sole organizer or pending Player Plus renewal has a warning
   and no review action. Cover loading, failed status reads, retry and new
   blockers during confirmation in the account tests.

## Gotchas

- Club search requires EA or a fixture at the EA boundary. Report which was used.
- Scope links to the main content to avoid matching the sidebar. The inbox link only proves navigation, not an invitation response.
- Changing the active club leaves all club associations intact.
