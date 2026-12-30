import { LegalLink } from "@/modules/identity/legal-link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { Button, Text } from "@/ui";
import { playerPlanKey } from "./player-plus-data";
import { runPlayerStore, type StoreAction } from "./player-store";

export function PlayerStoreActions({ manage = false }: { manage?: boolean }) {
  const es = useMobileCopy().language === "es";
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (action: StoreAction) =>
      runPlayerStore(action, generation, () => {
        void client.invalidateQueries({ queryKey: playerPlanKey(generation) });
      }),
  });
  const messages = {
    unavailable: es
      ? "La tienda no está disponible. Inténtalo de nuevo."
      : "Store unavailable. Please try again.",
    empty: es
      ? "No encontramos una suscripción activa en esta tienda."
      : "No active subscription found in this store.",
    waiting: es
      ? "Estamos verificando tu suscripción. No vuelvas a comprar."
      : "Confirming your subscription. Do not purchase again.",
    external: es
      ? "Revisa tu plan y los beneficios de tu organización en Futrob."
      : "Check your plan and organization benefits in Futrob.",
    managed: null,
    cancelled: null,
    active: null,
  };
  const message = mutation.data && !Array.isArray(mutation.data) && messages[mutation.data];
  const choices = Array.isArray(mutation.data) ? mutation.data : undefined;
  return (
    <>
      {message ? (
        <Text accessibilityRole="alert" role="small">
          {message}
        </Text>
      ) : null}
      {manage ? (
        <Button
          variant="outline"
          label={es ? "Gestionar suscripción" : "Manage subscription"}
          loading={mutation.isPending}
          onPress={() => mutation.mutate("manage")}
        />
      ) : (
        <>
          {choices ? (
            <>
              <Text role="hint" color="muted-foreground">
                {es
                  ? "Renovación automática hasta que canceles."
                  : "Renews automatically until canceled."}
                {"\n"}
                <LegalLink document="terms" /> · <LegalLink document="privacy" />
              </Text>
              {choices.map((choice) => {
                const period =
                  choice.period === "MONTHLY"
                    ? es
                      ? "Mensual"
                      : "Monthly"
                    : es
                      ? "Anual"
                      : "Yearly";
                return (
                  <Button
                    key={choice.product}
                    variant={choice.period === "MONTHLY" ? "primary" : "outline"}
                    label={period + " · " + choice.price}
                    onPress={() => mutation.mutate(choice)}
                  />
                );
              })}
            </>
          ) : (
            <Button
              label={es ? "Ver suscripciones" : "View subscriptions"}
              loading={mutation.isPending && mutation.variables !== "restore"}
              disabled={mutation.isPending || mutation.data === "waiting"}
              onPress={() => mutation.mutate("subscribe")}
            />
          )}
          <Button
            variant="ghost"
            label={es ? "Restaurar compras" : "Restore purchases"}
            loading={mutation.isPending && mutation.variables === "restore"}
            disabled={mutation.isPending}
            onPress={() => mutation.mutate("restore")}
          />
        </>
      )}
    </>
  );
}
