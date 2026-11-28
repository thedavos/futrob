import { createFileRoute } from "@tanstack/react-router";
import {
  cancelAccountDeletionResponseSchema,
  getAccountDeletionResponseSchema,
  requestAccountDeletionRequestSchema,
  requestAccountDeletionResponseSchema,
} from "@futrob/api-contracts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
} from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/identity/account/deletion")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: getAccountDeletionResponseSchema,
          execute: ({ client }) => client.identity.getAccountDeletion(),
        }),
      POST: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: requestAccountDeletionRequestSchema,
          responseSchema: requestAccountDeletionResponseSchema,
          includeValidationIssues: false,
          execute: ({ client }, body) => client.identity.requestAccountDeletion(body),
        }),
      DELETE: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: cancelAccountDeletionResponseSchema,
          execute: ({ client }) => client.identity.cancelAccountDeletion(),
        }),
    },
  },
});
