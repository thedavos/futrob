# Email unsubscribe

A recipient opens the public link in an informational email. Opening the page never changes preferences. This flow is separate from the email client's one-click POST.

## Sub-features

- Inspect the categories, exit without changes, or confirm and check the resulting preference.
- Check missing and unknown links and retry a temporary failure.

## How to get to it (user POV)

Follow the informational email link to `/email/unsubscribe?token=…`. Use a disposable inbox for a real change.

## Driving it with verify-futrob

Run the verification helper's doctor first. Use a fresh browser context. Save screenshots and ARIA snapshots without query strings, addresses or secrets.

- Open `/email/unsubscribe` without a token. Expect «Este enlace no es válido» and «Ir a Futrob» linking home.
- Open the same path with a made-up token of 1–200 characters. Expect «¿Quieres dejar de recibir estos correos?». Expand «¿Qué correos incluye?» by keyboard. Verify both categories, including match reminders and sanctions. Choose «Salir sin cambios». Expect the home page and no unsubscribe POST.
- Reopen with the made-up token. Choose «Desactivar avisos». An unknown token returns 404 and shows the invalid-link message. Check the exit on a narrow screen.
- For a temporary failure, take the browser offline after the page loads. Confirm, check the alert, restore connectivity and press «Reintentar». A made-up token still ends at the invalid-link message.
- For a real success, use only a disposable account on an isolated database with an actual informational email. Confirm once. Check «Avisos informativos desactivados» and verify «Avisos informativos por email» is off in Cuenta → Preferencias for that account. Restore the previous preference and reopen the panel to check it.

## Gotchas

Without a real disposable link, report success as unverified. A token over 200 characters fails validation (400) before the unknown-token check (404).
