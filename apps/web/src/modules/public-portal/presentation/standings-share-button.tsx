import { useRef, useState } from "react";
import { CaretLeftIcon, CaretRightIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import {
  STANDINGS_GRAPHIC_PAGE_SIZE as PAGE_SIZE,
  type PublicStandingTableDto,
} from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogTrigger,
  AdaptiveDialogFooter,
  applyStyles,
  Caption,
  Text,
  Button,
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

import type { PortalRef } from "./public-portal-model.ts";
import { standingsCaption, standingsHeading } from "./result-summary.ts";
import { StandingsPosterButton, type ReadStandings } from "./standings-poster-panel.tsx";
import { StandingsArchive } from "./standings-archive.tsx";
import { ShareMessage, SharePanel } from "./result-share-panel.tsx";
import { ShareGraphic } from "./result-share-dialog.tsx";
import { styles } from "./result-share-dialog.styles.ts";
import { standingsStyles } from "./public-portal-standings.styles.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { useShareFormat } from "./use-result-graphic.ts";

type Props = {
  readonly table: PublicStandingTableDto;
  readonly readStandings?: ReadStandings | undefined;
  readonly updatedAt: string;
  readonly graphic: NonNullable<PublicStandingTableDto["graphic"]>;
  readonly portalRef: PortalRef;
};

export function StandingsShareButton({
  table,
  updatedAt,
  portalRef,
  readStandings,
}: {
  readonly table: PublicStandingTableDto;
  readonly updatedAt: string | null;
  readonly portalRef?: PortalRef;
  readonly readStandings?: ReadStandings;
}) {
  if (!portalRef || !table.graphic || !updatedAt || !table.rows.length) return null;
  return (
    <div {...applyStyles(standingsStyles.metaBar)}>
      <StandingsShareDialog
        key={table.graphic.versions[0]}
        updatedAt={updatedAt}
        portalRef={portalRef}
        readStandings={readStandings}
        graphic={table.graphic}
        table={table}
      />
    </div>
  );
}

function StandingsShareDialog(props: Props) {
  const { t } = useI18n();
  const title = t("portal.standingsShare.title");
  const group = props.table.groupLabel;
  return (
    <AdaptiveDialog>
      <AdaptiveDialogTrigger
        render={<Button variant="outline" className={sharedStyles.wrapLabel} />}
        aria-label={group ? title + " · " + t("standings.group.title", { label: group }) : title}
      >
        <ShareNetworkIcon aria-hidden="true" />
        {title}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
        <StandingsShareContent {...props} />
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function StandingsShareContent({ table, updatedAt, graphic, portalRef, readStandings }: Props) {
  const { t } = useI18n();
  const [requestedPage, setPage] = useState(0);
  const page = Math.min(requestedPage, graphic.versions.length - 1);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const formatOptions = useShareFormat();
  const [withdrawn, setWithdrawn] = useState(false);
  if (withdrawn) {
    return (
      <SharePanel
        title={t("portal.standingsShare.title")}
        message={<ShareMessage unavailableText={t("portal.standingsShare.unavailable")} />}
      />
    );
  }
  const items = graphic.versions.map((version, index) => {
    const first = index * PAGE_SIZE;
    const last = Math.min(table.rows.length, first + PAGE_SIZE) - 1;
    const label =
      t("portal.standingsShare.positions") +
      " " +
      table.rows[first]?.position +
      (last === first ? "" : "–" + table.rows[last]?.position);
    return { label, value: String(index), version };
  });
  const selected = items[page]!;
  const rows = table.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const picker =
    items.length > 1 ? (
      <Select
        items={items}
        value={selected.value}
        onValueChange={(value) => {
          if (value !== null) setPage(Number(value));
        }}
      >
        <SelectTrigger
          ref={pickerRef}
          className={[styles.pagePicker, !!readStandings && styles.share]}
          aria-label={t("portal.standingsShare.positions")}
        >
          <SelectValue />
        </SelectTrigger>
        {/* Keep scrolling a focused option inside the fixed dialog, off the standings page. */}
        <SelectContent positionMethod="fixed">
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null;
  const navigation = (
    <AdaptiveDialogFooter className={styles.viewerPages}>
      <Button
        dense
        size="icon"
        variant="outline"
        className={styles.viewerStep}
        aria-label={t("portal.standingsShare.previous")}
        disabled={page === 0}
        focusableWhenDisabled
        onClick={() => setPage(page - 1)}
      >
        <CaretLeftIcon aria-hidden="true" />
      </Button>
      <div aria-live="polite" aria-atomic="true" {...applyStyles(styles.viewerPosition)}>
        <Text align="center" weight="semibold">
          {selected.label}
        </Text>
        <Caption>
          {t("portal.standingsShare.page", { page: page + 1, total: items.length })}
        </Caption>
      </div>
      <Button
        dense
        size="icon"
        variant="outline"
        className={styles.viewerStep}
        aria-label={t("portal.standingsShare.next")}
        disabled={page === items.length - 1}
        focusableWhenDisabled
        onClick={() => setPage(page + 1)}
      >
        <CaretRightIcon aria-hidden="true" />
      </Button>
    </AdaptiveDialogFooter>
  );
  const result = {
    ref: graphic.ref,
    url: graphic.url,
    competitionName: graphic.competitionName,
    rows,
    updatedAt,
    groupLabel: table.groupLabel,
    stageKind: table.stageKind,
    version: selected.version,
    page: page + 1,
  };
  return (
    <ShareGraphic
      portalRef={portalRef}
      {...formatOptions}
      pages={
        picker
          ? {
              hasPoster: !!readStandings,
              picker,
              pickerRef,
              navigation,
              version: selected.version,
              tableActions: (preview) => (
                <>
                  {readStandings && (
                    <StandingsPosterButton
                      portalRef={portalRef}
                      readStandings={readStandings}
                      graphic={graphic}
                      table={table}
                      updatedAt={updatedAt}
                      initialFormat={formatOptions.format}
                      checking={preview.checking}
                      onWithdrawn={() => setWithdrawn(true)}
                    />
                  )}
                  <StandingsArchive
                    key={selected.version + formatOptions.format}
                    portalRef={portalRef}
                    graphic={graphic}
                    groupLabel={result.groupLabel}
                    page={page}
                    {...preview}
                    getCaption={() => standingsCaption({ ...result, rows: table.rows }, t)}
                    summary={standingsHeading(result, t).join(". ")}
                    format={formatOptions.format}
                    onWithdrawn={() => setWithdrawn(true)}
                  />
                </>
              ),
            }
          : undefined
      }
      result={result}
    />
  );
}
