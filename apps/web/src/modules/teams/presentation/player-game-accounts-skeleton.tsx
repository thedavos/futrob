import * as stylex from "@stylexjs/stylex";
import { applyStyles, LoadingIndicator, Skeleton } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./player-game-accounts-page.styles.ts";

const bones = stylex.create({
  panel: { borderRadius: "var(--corner-xl)", height: "5rem" },
  cover: { height: "14.75rem" },
  account: { height: { default: "7rem", "@container (min-width: 45rem)": "14.75rem" } },
});

export function GameDataPageSkeleton() {
  const { t } = useI18n();
  return (
    <>
      <LoadingIndicator label={t("player.gameData.loading")} />
      <div aria-busy="true" {...applyStyles(styles.board)}>
        <Skeleton {...applyStyles(bones.panel, bones.cover)} />
        <Skeleton {...applyStyles(bones.panel, bones.account)} />
        <Skeleton {...applyStyles(bones.panel)} />
        <Skeleton {...applyStyles(bones.panel)} />
      </div>
    </>
  );
}
