import { createFileRoute } from "@tanstack/react-router";
import { requestAccountDeletionRequestSchema } from "@futrob/api-contracts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
} from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/identity/account/deletion")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          execute: ({ client }) => client.identity.getAccountDeletion(),
        }),
      POST: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: requestAccountDeletionRequestSchema,
          includeValidationIssues: false,
          execute: ({ client }, body) => client.identity.requestAccountDeletion(body),
        }),
      DELETE: ({ request }) =>
        handleAuthenticatedBff(request, {
          execute: ({ client }) => client.identity.cancelAccountDeletion(),
        }),
    },
  },
});
