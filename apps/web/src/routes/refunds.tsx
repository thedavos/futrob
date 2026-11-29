import { createFileRoute } from "@tanstack/react-router";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { legalDocumentHead } from "@/shared/presentation/legal/legal-document-head.ts";
import { LEGAL_DOCUMENT_ID } from "@/shared/presentation/legal/legal-hrefs.ts";
import { LegalPublicShell } from "@/shared/presentation/legal/legal-public-shell.tsx";

export const Route = createFileRoute("/refunds")({
  head: ({ matches }) =>
    legalDocumentHead(LEGAL_DOCUMENT_ID.refunds, rootLocaleFromMatches(matches)),
  component: RefundsRoute,
});

function RefundsRoute() {
  return <LegalPublicShell documentId={LEGAL_DOCUMENT_ID.refunds} />;
}
