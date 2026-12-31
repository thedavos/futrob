import { DemoSearchSection } from "../landing/demo-search-section.tsx";
import { FaqSection } from "../landing/faq-section.tsx";
import { CompetitionFormats } from "../landing/competition-formats.tsx";
import { FinalCtaSection } from "../landing/final-cta-section.tsx";
import { LandingFooter } from "../landing/landing-footer.tsx";
import { LandingHeader } from "../landing/landing-header.tsx";
import { LandingHero } from "../landing/landing-hero.tsx";
import { MechanismSection } from "../landing/mechanism-section.tsx";
import { PortalSection } from "../landing/portal-section.tsx";
import { PricingSection } from "../landing/pricing-section.tsx";
import { RolesSection } from "../landing/roles-section.tsx";
import { publicPlansFixture } from "@/modules/billing/presentation/organization-plan.fixtures.ts";
import { PricingPage } from "@/modules/billing/presentation/pricing-page.tsx";
import { LegalDocumentPage } from "../legal/legal-document-page.tsx";

export function Landing({ path }: { path: string }) {
  if (path === "/pricing") return <PricingPage plans={publicPlansFixture} />;
  if (path === "/terms" || path === "/privacy" || path === "/refunds")
    return (
      <LegalDocumentPage
        documentId={path === "/terms" ? "terms" : path === "/privacy" ? "privacy" : "refunds"}
      />
    );
  return (
    <main>
      <LandingHeader />
      <LandingHero />
      <CompetitionFormats />
      <MechanismSection />
      <RolesSection />
      <PortalSection />
      <DemoSearchSection />
      <PricingSection plans={publicPlansFixture} />
      <FaqSection />
      <FinalCtaSection />
      <LandingFooter />
    </main>
  );
}
