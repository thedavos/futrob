import { createFileRoute } from "@tanstack/react-router";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { legalDocumentHead } from "@/shared/presentation/legal/legal-document-head.ts";
import { LEGAL_DOCUMENT_ID } from "@/shared/presentation/legal/legal-hrefs.ts";
import { LegalPublicShell } from "@/shared/presentation/legal/legal-public-shell.tsx";

export const Route = createFileRoute("/privacy")({
  head: ({ matches }) =>
    legalDocumentHead(LEGAL_DOCUMENT_ID.privacy, rootLocaleFromMatches(matches)),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  return <LegalPublicShell documentId={LEGAL_DOCUMENT_ID.privacy} />;
}
