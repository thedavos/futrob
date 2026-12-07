import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { createFileRoute } from "@tanstack/react-router";
import { PricingPage } from "@/modules/billing/presentation/pricing-page.tsx";
import { getPublicPlans } from "@/modules/billing/server/get-public-plans.functions.ts";
import { publicPageHead } from "@/shared/infrastructure/seo/page-head.ts";
import { getSiteOrigin } from "@/shared/infrastructure/seo/site-origin.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { LandingFooter } from "@/shared/presentation/landing/landing-footer.tsx";
import { LandingHeader } from "@/shared/presentation/landing/landing-header.tsx";

const styles = stylex.create({
  main: { minHeight: "100vh", backgroundColor: colors.background, color: colors.foreground },
});

export const Route = createFileRoute("/pricing")({
  loader: async () => ({ plans: await getPublicPlans() }),
  head: ({ matches }) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    return publicPageHead({
      origin: getSiteOrigin(),
      path: "/pricing",
      title: t("pricing.meta.title"),
      description: t("pricing.meta.description"),
    });
  },
  component: PricingRoute,
});

function PricingRoute() {
  const { plans } = Route.useLoaderData();
  return (
    <main {...applyStyles(styles.main)}>
      <LandingHeader />
      <PricingPage plans={plans} />
      <LandingFooter />
    </main>
  );
}
