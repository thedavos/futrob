import { daysFromNowIso } from "@futrob/shared-kernel";
import { assignPlayerPlusSchema } from "@futrob/api-contracts";
import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  ChoiceGroup,
  ChoiceGroupItem,
  ChoiceGroupIndicator,
  Field,
  FieldLabel,
  Heading,
  Input,
  typography,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./plan-admin.styles.ts";

const actions = ["grant", "trial", "cancel"] as const;
export function PlayerPlusAdmin() {
  const { t } = useI18n();
  const client = useQueryClient();
  const id = useId();
  const [action, setAction] = useState<(typeof actions)[number]>("grant");
  const save = useMutation({
    mutationFn: (data: FormData) => {
      const input = assignPlayerPlusSchema.parse({
        actorId: data.get("actorId"),
        reason: data.get("reason"),
        state:
          action === "trial"
            ? { status: "trialing", trialEndsAt: daysFromNowIso(14) }
            : { status: action === "grant" ? "active" : "canceled" },
      });
      return browserSdkClient().billing.assignPlayerPlus(input);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() }),
        client.invalidateQueries({ queryKey: [...queryKeys.gameData.all, "me", "game-profile"] }),
      ]);
    },
  });
  return (
    <Card>
      <CardHeader className={styles.header}>
        <Heading className={typography.title}>{t("plus.admin")}</Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        <form
          {...applyStyles(styles.form)}
          onChange={() => save.reset()}
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(new FormData(event.currentTarget));
          }}
        >
          <Field>
            <FieldLabel htmlFor={id}>{t("plus.id")}</FieldLabel>
            <Input id={id} name="actorId" required maxLength={160} />
          </Field>
          <ChoiceGroup
            aria-label={t("plus.admin")}
            value={action}
            onValueChange={(value) => {
              const next = actions.find((a) => a === value);
              if (next) {
                save.reset();
                setAction(next);
              }
            }}
          >
            {actions.map((a) => (
              <ChoiceGroupItem appearance="pill" key={a} value={a}>
                <ChoiceGroupIndicator />
                {t(`plus.${a}`)}
              </ChoiceGroupItem>
            ))}
          </ChoiceGroup>
          <Field>
            <FieldLabel htmlFor={id + "why"}>{t("plus.reason")}</FieldLabel>
            <Input id={id + "why"} name="reason" required maxLength={500} />
          </Field>
          <Button type="submit" disabled={save.isPending}>
            {t("plus.save")}
          </Button>
          {save.isError || save.isSuccess ? (
            <Caption role="status">{t(save.isError ? "plus.fail" : "plus.saved")}</Caption>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
