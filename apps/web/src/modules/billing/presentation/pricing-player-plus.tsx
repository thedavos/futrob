"use client";

import * as stylex from "@stylexjs/stylex";
import { MONTHLY_PRICE_USD } from "@futrob/billing";
import { Link } from "@tanstack/react-router";
import { applyStyles, Body, Button, Card, Heading } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { authClient } from "@/modules/identity/auth-client.ts";
import {
  onboardingHandoffHref,
  onboardingHandoffLocation,
} from "@/modules/identity/presentation/onboarding/onboarding-handoff.ts";
import { LandingLabel } from "@/shared/presentation/landing/landing-section.tsx";

const styles = stylex.create({
  offer: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.lg]: "auto minmax(0, 1fr) auto",
    },
    alignItems: "center",
    gap: { default: space.s4, [media.lg]: space.s10 },
    padding: space.s6,
    marginTop: space.s4,
  },
  stack: { display: "flex", flexDirection: "column", gap: space.s2 },
  title: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
  action: { whiteSpace: "normal", textAlign: "center" },
});

export function PricingPlayerPlus() {
  const { t } = useI18n();
  const signedIn = authClient.useSession().data?.user != null;
  const handoff = { kind: "player-plus" } as const;
  return (
    <Card aria-labelledby="player-plus-title" className={styles.offer}>
      <div {...applyStyles(styles.stack)}>
        <LandingLabel>{t("pricing.plus.audience")}</LandingLabel>
        <div {...applyStyles(styles.title)}>
          <Heading id="player-plus-title">{t("plus.title")}</Heading>
          <Body tone="muted">
            {t("pricing.plus.price", { price: MONTHLY_PRICE_USD.player_premium })}
          </Body>
        </div>
      </div>
      <div {...applyStyles(styles.stack)}>
        <Body size="lg">{t("pricing.plus.benefit")}</Body>
        <Body tone="muted">{t("pricing.plus.access")}</Body>
      </div>
      <Button
        className={styles.action}
        render={
          signedIn ? (
            <Link {...onboardingHandoffLocation(handoff)} />
          ) : (
            <Link to="/signup" search={{ redirectTo: onboardingHandoffHref(handoff) }} />
          )
        }
        variant="outline"
      >
        {t("pricing.plus.get")}
      </Button>
    </Card>
  );
}
