import {
  applyStyles,
  Body,
  Card,
  Heading,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import type { ParameterlessMessageKey as MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./organization-plan.styles.ts";

const USAGE_LABELS = [
  "billing.usage.activeCompetitions",
  "billing.usage.staffMembers",
  "billing.usage.providerSyncJobs",
] as const satisfies readonly MessageKey[];

const FEATURE_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];
const CHANGE_ROWS = [0, 1, 2];

export function OrganizationPlanSkeleton() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" {...applyStyles(styles.grid, styles.skeleton)}>
      <Card {...applyStyles(styles.band)}>
        <div {...applyStyles(styles.header)}>
          <div {...applyStyles(styles.identity)}>
            <Heading className={typography.caption}>{t("billing.plan.current")}</Heading>
            <Skeleton {...applyStyles(styles.bonePlanName)} />
          </div>
          <Skeleton {...applyStyles(styles.boneAction, styles.compare)} />
        </div>
        <div {...applyStyles(styles.usage)}>
          <Heading className={vis.srOnly}>{t("billing.usage.title")}</Heading>
          <ul {...applyStyles(styles.strip)}>
            {USAGE_LABELS.map((key) => (
              <li key={key} {...applyStyles(styles.tile)}>
                <div {...applyStyles(styles.meterTitle)}>
                  <Body as="span">{t(key)}</Body>
                  <Skeleton {...applyStyles(styles.boneValue)} />
                </div>
                <Skeleton {...applyStyles(styles.boneTrack)} />
                <Skeleton {...applyStyles(styles.boneCaption)} />
              </li>
            ))}
          </ul>
          <div {...applyStyles(styles.reset)}>
            <Skeleton {...applyStyles(styles.boneHint)} />
          </div>
        </div>
      </Card>
      <section {...applyStyles(styles.panel)}>
        <Heading className={typography.title}>{t("billing.features.title")}</Heading>
        <ul aria-hidden="true" {...applyStyles(styles.featureList)}>
          {FEATURE_ROWS.map((index) => (
            <li key={index} {...applyStyles(styles.feature)}>
              <Skeleton {...applyStyles(styles.boneFeatureIcon)} />
              <Skeleton {...applyStyles(styles.boneFeatureLabel)} />
            </li>
          ))}
        </ul>
      </section>

      <section {...applyStyles(styles.panel)}>
        <Heading className={typography.title}>{t("billing.changes.title")}</Heading>
        <div aria-hidden="true" {...applyStyles(styles.skeletonTable)}>
          <Table containerTabIndex={-1} dense>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("billing.changes.change")}</TableHead>
                <TableHead scope="col">{t("billing.changes.reason")}</TableHead>
                <TableHead scope="col">{t("billing.changes.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CHANGE_ROWS.map((index) => (
                <TableRow key={index}>
                  <TableCell>
                    <Skeleton {...applyStyles(styles.boneChangeWide)} />
                  </TableCell>
                  <TableCell>
                    <Skeleton {...applyStyles(styles.boneChangeCell)} />
                  </TableCell>
                  <TableCell>
                    <Skeleton {...applyStyles(styles.boneChangeCell)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
