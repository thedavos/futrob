"use client";

import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  ArrowRightIcon,
  ArrowsInLineVerticalIcon,
  ArrowsOutLineVerticalIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  FileTextIcon,
  ReceiptIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Body,
  Button,
  Caption,
  Heading,
  PageHeaderDescription,
  PageHeaderTitle,
  typography,
  useExternalSync,
} from "@futrob/ui";
import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import stripes from "@/assets/background-match.webp";
import refundsArt from "@/assets/illustration-dispute.webp";
import privacyArt from "@/assets/illustration-permissions.webp";
import termsArt from "@/assets/illustration-rules.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LEGAL_DOCUMENTS } from "./legal-documents.ts";
import {
  formatLegalUpdatedOn,
  LEGAL_ANCHOR,
  LEGAL_HREFS,
  legalNavItems,
  type LegalDocumentId,
} from "./legal-hrefs.ts";
import { styles } from "./legal-document-page.styles.ts";

const covers = {
  terms: { icon: FileTextIcon, image: termsArt, label: "legal.nav.termsShort" },
  privacy: { icon: ShieldCheckIcon, image: privacyArt, label: "legal.nav.privacyShort" },
  refunds: { icon: ReceiptIcon, image: refundsArt, label: "legal.nav.refunds" },
} as const;

const shortcuts = [
  { to: LEGAL_HREFS.privacy, hash: LEGAL_ANCHOR.accountDeletion, label: "settings.section.delete" },
  { to: LEGAL_HREFS.privacy, hash: LEGAL_ANCHOR.eaData, label: "legal.privacy.ea.title" },
  { to: LEGAL_HREFS.refunds, hash: LEGAL_ANCHOR.cancellations, label: "legal.cancel" },
] as const;

// Fragments are absent from the server request. Reveal the native disclosure after hydration.
function revealSection(hash: string) {
  if (!hash) return;
  const section = document.getElementById(hash);
  const details = section?.querySelector("details");
  if (!section || !details) return;
  details.open = true;
  details.querySelector("summary")?.focus({ preventScroll: true });
  section.scrollIntoView?.({ block: "start" });
}

function LegalSections({ documentId }: { readonly documentId: LegalDocumentId }) {
  const { t } = useI18n();
  const { sections } = LEGAL_DOCUMENTS[documentId];
  const hydrated = useHydrated();
  const article = useRef<HTMLElement>(null);
  const [allOpen, setAllOpen] = useState(false);
  const ToggleIcon = allOpen ? ArrowsInLineVerticalIcon : ArrowsOutLineVerticalIcon;

  function toggleAll() {
    article.current?.querySelectorAll("details").forEach((details) => {
      details.open = !allOpen;
    });
    setAllOpen(!allOpen);
  }

  return (
    <article ref={article}>
      <div {...applyStyles(styles.tools)}>
        <Caption>{t("legal.sections", { count: sections.length })}</Caption>
        <Button dense variant="link" type="button" disabled={!hydrated} onClick={toggleAll}>
          <ToggleIcon size={16} aria-hidden />
          {t(allOpen ? "legal.collapse" : "legal.expand")}
        </Button>
      </div>
      {sections.map((section, index) => (
        <section key={section.titleKey} id={section.id} {...applyStyles(styles.section)}>
          <details
            open={index === 0}
            onToggle={() => setAllOpen(!article.current?.querySelector("details:not([open])"))}
            {...applyStyles(stylex.defaultMarker())}
          >
            <summary {...applyStyles(styles.summary)}>
              <Heading as="h2" className={styles.sectionTitle}>
                <span aria-hidden {...applyStyles(typography.caption, styles.number)}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                {t(section.titleKey)}
                <CaretDownIcon aria-hidden size={18} {...applyStyles(styles.caret)} />
              </Heading>
            </summary>
            <div {...applyStyles(styles.paragraphs)}>
              {section.bodyKeys.map((key) => (
                <Body key={key} measure size="lg" className={styles.body}>
                  {t(key)}
                </Body>
              ))}
              {section.id === LEGAL_ANCHOR.accountDeletion ? (
                <Button
                  variant="outline"
                  render={<Link to={LEGAL_HREFS.publicAccountDeletion} />}
                  role="link"
                  className={styles.sectionAction}
                >
                  {t("legal.privacy.deletion.publicAction")}
                  <ArrowRightIcon aria-hidden size={16} />
                </Button>
              ) : null}
            </div>
          </details>
        </section>
      ))}
    </article>
  );
}

export function LegalDocumentPage({ documentId }: { readonly documentId: LegalDocumentId }) {
  const { locale, t } = useI18n();
  const doc = LEGAL_DOCUMENTS[documentId];
  const hash = useLocation({ select: (location) => location.hash });
  useExternalSync(() => revealSection(hash), [documentId, hash]);

  return (
    <div {...applyStyles(styles.page)}>
      <nav aria-label={t("legal.nav.switch")} {...applyStyles(styles.documents)}>
        {legalNavItems(t).map((item) => {
          const { icon: Icon, label } = covers[item.id];
          return (
            <Link
              key={item.id}
              to={item.href}
              aria-label={item.label}
              aria-current={item.id === documentId ? "page" : undefined}
              {...applyStyles(typography.body, styles.tab, item.id === documentId && styles.active)}
            >
              <Icon aria-hidden size={17} {...applyStyles(styles.tabIcon)} />
              {t(label)}
            </Link>
          );
        })}
      </nav>
      <div {...applyStyles(styles.hero)}>
        <img src={stripes} alt="" data-outline="none" {...applyStyles(styles.stripes)} />
        <img
          src={covers[documentId].image}
          alt=""
          data-outline="none"
          {...applyStyles(styles.art)}
        />
        <PageHeaderTitle className={styles.title}>{t(doc.titleKey)}</PageHeaderTitle>
        <PageHeaderDescription className={styles.description}>
          {t(doc.descriptionKey)}
        </PageHeaderDescription>
        <Caption className={styles.date}>
          <CalendarBlankIcon aria-hidden size={15} />
          {t("legal.updated", { date: formatLegalUpdatedOn(locale) })}
        </Caption>
        <nav aria-label={t("legal.shortcuts")} {...applyStyles(styles.shortcuts)}>
          {shortcuts.map((item) => (
            <Link
              key={item.hash}
              to={item.to}
              hash={item.hash}
              hashScrollIntoView={false}
              activeOptions={{ includeHash: true }}
              onClick={() => {
                if (hash === item.hash) revealSection(hash);
              }}
              {...applyStyles(typography.body, styles.shortcut)}
            >
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </div>
      <Alert variant="warning" className={styles.notice}>
        <AlertTitle>{t("legal.draft.title")}</AlertTitle>
        <AlertDescription>{t("legal.draft.body")}</AlertDescription>
      </Alert>
      <LegalSections key={documentId} documentId={documentId} />
    </div>
  );
}
