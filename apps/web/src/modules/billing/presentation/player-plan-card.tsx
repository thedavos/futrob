import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Caption, Card, CardContent, CardHeader, Heading, typography } from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { styles } from "./plan-admin.styles.ts";

export function usePlayerPlan() {
  return useQuery({
    queryKey: queryKeys.billing.playerPlan(),
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    refetchOnMount: true,
    staleTime: 0,
    queryFn: ({ signal }) => browserSdkClient().billing.getPlayerPlan({ signal }),
    retry: false,
  });
}

export function PlayerPlanCard({ plan }: { plan: ReturnType<typeof usePlayerPlan> }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const key = queryKeys.billing.playerPlan();
  const change = useMutation({
    mutationFn: (enabled: boolean) => browserSdkClient().billing.setPlayerOptIn(enabled),
    onSuccess: async (data) => {
      // A focus or interval read started before the write must not undo the confirmed choice.
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, data);
      await client.invalidateQueries({
        queryKey: [...queryKeys.gameData.all, "me", "game-profile"],
        refetchType: "none",
      });
    },
    onError: () => client.invalidateQueries({ queryKey: key }),
  });
  if (plan.isPending) return null;
  const access = plan.isError ? null : plan.data;
  return (
    <Card>
      <CardHeader className={styles.header}>
        <Heading className={typography.title}>{t("plus.title")}</Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        {access ? (
          <>
            <Caption>
              {access.active
                ? t("plus.active")
                : access.eligible
                  ? t("plus.eligible")
                  : t("plus.offer")}
            </Caption>
            {access.personal ? <Caption>{t("plus.personal")}</Caption> : null}
            {access.optedIn && !access.eligible ? <Caption>{t("plus.inactive")}</Caption> : null}
            {access.eligible || access.optedIn ? (
              <div>
                <Button
                  variant={access.optedIn ? "outline" : "default"}
                  disabled={change.isPending}
                  onClick={() => change.mutate(!access.optedIn)}
                >
                  {t(access.optedIn ? "plus.off" : "plus.on")}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <Button variant="outline" onClick={() => void plan.refetch()}>
            {t("plus.request")}
          </Button>
        )}
        {change.isError || plan.isError ? <Caption role="alert">{t("plus.fail")}</Caption> : null}
      </CardContent>
    </Card>
  );
}
