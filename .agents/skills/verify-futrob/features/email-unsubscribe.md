# Email unsubscribe

A recipient opens the public link in an informational email. Opening the page never changes preferences. This flow is separate from the email client's one-click POST.

## Drive

Run the verification helper's doctor first. Use a fresh browser context. Save screenshots and ARIA snapshots without query strings, addresses or secrets.

- Open `/email/unsubscribe` without a token. Expect «Este enlace no es válido» and «Ir a Futrob» linking home.
- Open the same path with a made-up, nonempty token. Expect «¿Quieres dejar de recibir estos correos?». Expand «¿Qué correos incluye?» by keyboard. Verify both categories, including match reminders and sanctions. Choose «Salir sin cambios». Expect the home page and no unsubscribe POST.
- Reopen with the made-up token. Choose «Desactivar avisos». An unknown token returns 404 and shows the invalid-link message. Check the exit on a narrow screen.
- For a temporary failure, take the browser offline after the page loads. Confirm, check the alert, restore connectivity and press «Reintentar». A made-up token still ends at the invalid-link message.
- For a real success, use only a disposable account on an isolated database with an actual informational email. Confirm once. Check «Avisos informativos desactivados» and verify «Avisos informativos por email» is off in Cuenta → Preferencias for that account. Restore the previous preference and reopen the panel to check it. Without that fixture, report the live success path as unverified.
