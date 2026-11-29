import { createFileRoute } from "@tanstack/react-router";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { legalDocumentHead } from "@/shared/presentation/legal/legal-document-head.ts";
import { LEGAL_DOCUMENT_ID } from "@/shared/presentation/legal/legal-hrefs.ts";
import { LegalPublicShell } from "@/shared/presentation/legal/legal-public-shell.tsx";

export const Route = createFileRoute("/terms")({
  head: ({ matches }) => legalDocumentHead(LEGAL_DOCUMENT_ID.terms, rootLocaleFromMatches(matches)),
  component: TermsRoute,
});

function TermsRoute() {
  return <LegalPublicShell documentId={LEGAL_DOCUMENT_ID.terms} />;
}
