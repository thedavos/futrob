import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { EmailUnsubscribePage } from "@/modules/notifications/presentation/email-unsubscribe-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

const unsubscribeSearchSchema = z.object({
  token: z.string().min(1).optional().catch(undefined),
});

/** Anonymous: the link in a non-critical email (ADR-0031). */
export const Route = createFileRoute("/email/unsubscribe")({
  validateSearch: unsubscribeSearchSchema,
  head: localizedHead("emailUnsubscribe.title", { noindex: true }),
  component: EmailUnsubscribeRoute,
});

function EmailUnsubscribeRoute() {
  const { token } = Route.useSearch();
  return <EmailUnsubscribePage key={token} token={token ?? null} />;
}
