import { useToast } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DisputeCommand } from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
export function useDisputeCommand() {
  const client = useQueryClient();
  const { t } = useI18n();
  const toast = useToast();
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (input: DisputeCommand) => {
      const response = await browserSdkClient().billing.dispute(input);
      if (response.kind === "pdf") {
        const anchor = document.createElement("a");
        anchor.href = "data:application/pdf;base64," + response.base64;
        anchor.download = "Futrob-evidence.pdf";
        anchor.click();
      }
    },
    onSuccess: async (_, input) => {
      if (input.action === "pdf") return;
      await client.invalidateQueries({ queryKey: queryKeys.billing.disputes() });
      toast.show({
        id: "dispute-record",
        variant: "success",
        title: t(
          input.action === "record" && input.status === "refund"
            ? "billing.disputes.refundSaved"
            : "billing.disputes.success",
        ),
      });
    },
  });
}
