# Prepare the mobile store release

Use this checklist for a specific candidate. Record the commit, build number, device,
environment and result for each check. Keep credentials and raw session links out of reports.
The [verification history](../../../docs/verification/mobile-player-release-2026-12-29.md)
identifies the builds and environments covered by previous runs.

## Check the candidate before signing

Run these commands at the repository root with Node 24 and the locked dependencies.
Use an isolated PostgreSQL instance for integration tests. Review skipped tests separately.

```sh
npm run check
npm run typecheck
npm run test -- --run
npm run openapi:check
npm run build
npm run bundle:budget
npm run smoke:worker
npm audit
npm audit --omit=dev -w @futrob/mobile
```

Export the mobile bundle for each platform with the candidate environment. Exclude the
Test Store key from distribution builds. Keep source maps private. Follow the
[Player Plus guide](revenuecat.md) for the migration order, catalog, environment checks
and purchase scenarios. Use a dedicated QA account for TestFlight purchases and restores.
Before submission, switch authorization to a [separate App Review account](revenuecat.md#entregar-a-apple-una-cuenta-free)
and confirm that it stays on Free and opens the subscription picker. Close it without buying or restoring.

## Link the project and prepare credentials

1. Confirm ownership of `com.futrob.app` on Apple and Google and of `futrob.com`.
2. From `apps/mobile`, authenticate to EAS and run `eas init` to link the owner's project.
   Commit the resulting public `extra.eas.projectId` and `owner` configuration.
3. Create the App Store Connect and Play Console app records yourself. Set the existing
   iOS record's numeric `ascAppId` in `eas.json` before submission so the CLI selects that record.
   The checked-in empty iOS submit options currently require interactive setup.
4. Configure iOS distribution signing and the Google Play upload key through EAS.
   Assign the Play service account to this app in EAS credentials. Keep keys outside Git.
5. Set preview service URLs in the EAS `preview` environment. Production uses
   `https://futrob.com` for the product BFF and auth proxy. Confirm the deployed Bearer
   endpoints work there. Never point mobile at the internal API host or ship server secrets.
6. Configure the existing Sentry public DSN and source map credentials in EAS if enabled.
   Keep `SENTRY_AUTH_TOKEN` secret. Review encryption declarations for the actual binary.

`eas.json` uses remote build numbers and increments production builds. The marketing
version remains in `app.json`. The preview profile produces an Android APK and an iOS
simulator build, without a development client. Production produces store artifacts.
Run EAS commands from `apps/mobile` so they use this app's configuration in the monorepo.
See [Expo monorepo builds](https://docs.expo.dev/build-reference/build-with-monorepos/),
[version management](https://docs.expo.dev/build-reference/app-versions/) and
[Submit configuration](https://docs.expo.dev/submit/eas-json/).

## Finish the website association

1. Replace `APPLE_TEAM_ID` in `links/apple-app-site-association.template.json` with the
   signing app's Apple application identifier prefix. Confirm it matches the signed entitlement.
2. Replace `PLAY_APP_SIGNING_SHA256_FINGERPRINT` in `links/assetlinks.template.json`
   with the SHA-256 fingerprint from Play App Signing, rather than only the upload key.
   Include a separate certificate fingerprint if testing a directly installed signed APK.
3. Copy the completed files to the website's public assets as
   `apps/web/public/.well-known/apple-app-site-association` and
   `apps/web/public/.well-known/assetlinks.json`. Never publish the template markers.
4. Deploy the website yourself. Confirm both URLs on `https://futrob.com/.well-known/`
   return HTTP 200, JSON content type and the completed JSON without redirects or login.
   Configure the content type for the extensionless Apple file in the hosting layer.
5. Enable the Associated Domains capability for the iOS app identifier and sign a new build.
   Install signed builds on iOS and Android to verify domain association.

The native configuration and Apple paths claim only `/invitations/accept/*` and
`/roster-invitations/accept/*`. Expo Router already implements these paths and stores
pending invitation tokens across auth. The existing `futrob://` scheme remains available.
Landing, public portal and other web URLs stay in the browser.

Test both HTTPS invitation paths from a cold start, background and signed-out state.
Confirm that auth resumes acceptance, errors can retry, and tokens stay out of logs.
Test the existing custom scheme too. Domain verification, signing and live invitation
acceptance cannot be proved by a web preview. The association files remain templates
because the signing identifiers are owner inputs.

See [iOS Universal Links](https://docs.expo.dev/linking/ios-universal-links/) and
[Android App Links](https://docs.expo.dev/linking/android-app-links/).

## Complete the store listings

`store-listing.json` is editorial input for manual entry, not an EAS Metadata schema or
an automatically uploaded listing. It supplies ES and EN names, descriptions, category
and URLs for both stores. Copy only claims supported by the release candidate.
The website is a provisional support destination; confirm a working support contact
before submitting. Confirm that the privacy URL is public and approved. This task does
not change any legal document.

Use `assets/icon.png` for the 1024 px iOS icon and `assets/store-icon.png` for the 512 px
Play listing. Android adaptive and monochrome icons reuse the canonical mark's alpha
mask. `npm run generate:assets -w @futrob/mobile` regenerates all images from the shared
logo and tokens, with no new brand artwork.

Capture real iPhone, iPad and Android release-candidate screenshots for the enabled
device families and create the Play feature graphic. Complete review contact, support
contact, app-access instructions with a disposable review account, age/content ratings,
privacy and data-safety answers using the actual services and data. Use [the public account deletion page](https://futrob.com/account/delete) for the external deletion URL. Verify the complete request flow with a disposable account. Do not submit until these owner inputs and the
remaining required mobile flows have been verified.

## Build and test the candidate

Run the builds from the mobile workspace with the owner’s EAS account.

```sh
cd apps/mobile
eas build --profile preview --platform all
eas build --profile production --platform all
```

Verify account settings, remote session revocation, deletion and cancellation on both
platforms, along with the player flows for single-role and multi-role accounts and link matrix. Use VoiceOver and TalkBack,
ES and EN, native keyboard, safe areas and 44 dp controls. `verify-futrob` currently maps
web only. Neither mocked tests nor browser screenshots satisfy native `AC-MOB-*`.

## Verify session continuity and diagnostics

Install the candidate over the last distributed build on the same test device using
the same signing team, bundle identifier and keychain access groups. Keep the app
installed between builds. Check both a valid session and a previously revoked session.
Verify that onboarding resumes only for its owner and that switching accounts clears
the previous player's data, pending links and analysis. Repeat while offline, then
reconnect. Confirm the next authenticated request returns the right player's data or
prompts for sign-in. A simulator reinstall cannot validate store signing or keychain
migration.

For a distributed QA build, set `EXPO_PUBLIC_SENTRY_ENVIRONMENT` to `staging` and
use the mobile project's public DSN. Keep upload credentials in the build environment.
Check that the build uploaded the matching JavaScript source map and iOS debug
symbols. With a synthetic account, verify a controlled error in the staging project,
including the release, build number and original file and line. Inspect the event,
breadcrumb URLs and trace for sensitive data. Keep personal data, invitation codes,
password reset links and session credentials out of the evidence. Record the build
and the result separately from local export checks.

## Submit approved builds

After the device and subscription checks pass, select the exact artifacts that were tested.

```sh
cd apps/mobile
# Select the reviewed production artifacts explicitly.
eas submit --profile production --platform ios --id <ios-build-id>
eas submit --profile production --platform android --id <android-build-id>
```

Complete the first Android upload manually in Play Console before later EAS submissions,
as described in [Expo's Android submission guide](https://docs.expo.dev/submit/android/).
The configured Android submission targets the internal track as a draft. iOS uploads
are reviewed in App Store Connect and TestFlight before any store release. Uploads do
not replace the store listing or the owner's final release decision. No automatic
submission workflow is configured.
