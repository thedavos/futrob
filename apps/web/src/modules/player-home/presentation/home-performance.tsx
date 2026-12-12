import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Heading, TextLink, typography } from "@futrob/ui";
import { PlayerFormBadges } from "@/modules/statistics/presentation/player-profile/player-form-badges.tsx";
import { lastOutcomes } from "@/modules/statistics/presentation/player-profile/player-profile-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomePerformanceSlot } from "./player-home-model.ts";

const styles = stylex.create({
  sample: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
    paddingBlock: "0.25rem",
  },
});

export function HomePerformance({ slot }: { readonly slot: PlayerHomePerformanceSlot }) {
  const { t } = useI18n();
  if (slot.kind !== "stats") return null;
  const recent = lastOutcomes(slot.profile?.evolution ?? [], 5);
  return (
    <section>
      <div {...applyStyles(homeStyles.sectionHeader)}>
        <Heading className={typography.title}>{t("player.home.form")}</Heading>
        <TextLink
          text="caption"
          className={homeStyles.link}
          render={<Link to="/player/statistics" />}
        >
          {t("player.home.stats")}
          <CaretRightIcon aria-hidden size={14} />
        </TextLink>
      </div>
      {recent.length ? (
        <div {...applyStyles(styles.sample)}>
          <PlayerFormBadges compact recent={recent} t={t} />
          <Caption>{t("player.home.formSample", { count: recent.length })}</Caption>
        </div>
      ) : (
        <Caption>{t("player.noData")}</Caption>
      )}
    </section>
  );
}
