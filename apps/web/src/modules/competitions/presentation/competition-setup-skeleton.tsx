"use client";

import { applyStyles, Separator, Skeleton } from "@futrob/ui";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles as pageStyles } from "./competition-setup-page.styles.ts";
import { styles as stepStyles } from "./competition-setup-steps.styles.ts";
import { setupSkeleton as bones } from "./competition-setup-skeleton.styles.ts";

const STEPS = [0, 1, 2, 3, 4] as const;
const PRESETS = [0, 1, 2, 3] as const;

/**
 * Polite loading announcement kept outside the busy skeleton so assistive
 * technology can hear it, then cleared when the draft query settles.
 */
export function CompetitionSetupLoadingStatus({ active }: { readonly active: boolean }) {
  const { t } = useI18n();
  return <LoadingStatus message={active ? t("competitions.setup.loading") : ""} />;
}

/**
 * Full-page loading layout for competition setup. Mirrors the information-step
 * wizard so the page does not jump when the draft resolves.
 */
export function CompetitionSetupSkeleton() {
  const { t } = useI18n();
  const label = t("competitions.setup.loading");

  return (
    <main aria-busy="true" aria-label={label} {...applyStyles(pageStyles.main)}>
      <header aria-hidden="true">
        <Skeleton {...applyStyles(bones.description)} />
        <div aria-hidden="true" {...applyStyles(pageStyles.titleRow)}>
          <Skeleton {...applyStyles(bones.title)} />
          <Skeleton {...applyStyles(bones.badge)} />
        </div>
      </header>
      <StepperSkeleton />
      <div aria-hidden="true" {...applyStyles(pageStyles.body)}>
        <InformationStepSkeleton />
      </div>
    </main>
  );
}

function StepperSkeleton() {
  return (
    <div aria-hidden="true" {...applyStyles(bones.stepper)}>
      <ol {...applyStyles(bones.stepperList)}>
        {STEPS.map((index) => (
          <li key={index} {...applyStyles(bones.stepperItem)}>
            {index < STEPS.length - 1 ? <span {...applyStyles(bones.stepperConnector)} /> : null}
            <Skeleton {...applyStyles(bones.stepperMarker)} />
            <Skeleton {...applyStyles(bones.stepperLabel)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function InformationStepSkeleton() {
  return (
    <div {...applyStyles(stepStyles.columns)}>
      <div {...applyStyles(stepStyles.content)}>
        <section {...applyStyles(stepStyles.section)}>
          <div {...applyStyles(stepStyles.subsection)}>
            <HeadingBone />
            <FieldBone />
            <FieldBone />
            <div {...applyStyles(stepStyles.pair)}>
              <FieldBone />
              <FieldBone />
            </div>
          </div>
          <Separator />
          <div {...applyStyles(stepStyles.subsection)}>
            <HeadingBone />
            <div {...applyStyles(stepStyles.pair)}>
              <FieldBone hint />
              <FieldBone hint />
            </div>
          </div>
          <Separator />
          <div {...applyStyles(stepStyles.subsection)}>
            <HeadingBone badge />
            <div {...applyStyles(stepStyles.pair)}>
              <FieldBone hint />
              <FieldBone hint />
            </div>
          </div>
        </section>
      </div>
      <div {...applyStyles(stepStyles.content)}>
        <div {...applyStyles(bones.identity)}>
          <HeadingBone />
          <div {...applyStyles(bones.preview)}>
            <Skeleton {...applyStyles(bones.artwork)} />
            <Skeleton {...applyStyles(bones.previewName)} />
            <Skeleton {...applyStyles(bones.previewMeta)} />
            <Skeleton {...applyStyles(bones.previewMeta)} />
          </div>
          <Skeleton {...applyStyles(bones.coverLabel)} />
          <div {...applyStyles(bones.presets)}>
            {PRESETS.map((index) => (
              <Skeleton key={index} {...applyStyles(bones.preset)} />
            ))}
          </div>
          <Skeleton {...applyStyles(bones.coverAction)} />
          <Skeleton {...applyStyles(bones.coverAction)} />
          <Skeleton {...applyStyles(bones.coverCaption)} />
        </div>
      </div>
    </div>
  );
}

function HeadingBone({ badge = false, copy = false }: { badge?: boolean; copy?: boolean }) {
  return (
    <div {...applyStyles(bones.heading)}>
      <div {...applyStyles(pageStyles.titleRow)}>
        <Skeleton {...applyStyles(bones.headingTitle)} />
        {badge ? <Skeleton {...applyStyles(bones.headingBadge)} /> : null}
      </div>
      {copy ? <Skeleton {...applyStyles(bones.headingCopy)} /> : null}
    </div>
  );
}

function FieldBone({ hint = false }: { hint?: boolean }) {
  return (
    <div {...applyStyles(bones.field)}>
      <Skeleton {...applyStyles(bones.fieldLabel)} />
      <Skeleton {...applyStyles(bones.fieldControl)} />
      {hint ? <Skeleton {...applyStyles(bones.fieldHint)} /> : null}
    </div>
  );
}
