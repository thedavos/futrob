"use client";

import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type { CompetitionCoverPresetDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  typography,
  useObjectUrl,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ImageIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SetupCover } from "./competition-setup-cover.tsx";
import {
  COMPETITION_COVER_ASSETS,
  COMPETITION_COVER_PICKER_ORDER,
  competitionCoverSrc,
  collapsedPresets,
} from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { competitionPlatformLabel } from "@/modules/competitions/presentation/competition-draft-meta.ts";
import { competitionRegionLabel } from "@/modules/competitions/presentation/competition-labels.ts";
import type { CoverSelection } from "@/modules/competitions/presentation/competition-profile-fields-value.ts";
import { StepHeading } from "./competition-setup-fields.tsx";

const PREVIEW_COUNT = 4;

const styles = stylex.create({
  stack: {
    display: "grid",
    gap: "0.875rem",
  },
  presets: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: "0.5rem",
  },
  presetImage: {
    width: "100%",
    maxWidth: "3.25rem",
    aspectRatio: "1",
    objectFit: "contain",
  },
  presetIndicator: {
    top: "0.375rem",
    right: "0.375rem",
    width: "1.25rem",
    height: "1.25rem",
  },
  actions: {
    display: "grid",
    gap: "0.5rem",
  },
  caption: {
    margin: 0,
    color: colors.mutedForeground,
  },
  hiddenInput: {
    display: "none",
  },
});

const PRESET_TILE = {
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 0,
  minHeight: "2.75rem",
  padding: "0.25rem",
  borderRadius: "var(--corner-lg)",
} as const satisfies React.CSSProperties;

export function CompetitionVisualIdentity({
  name,
  platform,
  region,
  cover,
  onChange,
  disabled = false,
  error = null,
}: {
  readonly name: string;
  readonly platform: Parameters<typeof competitionPlatformLabel>[0];
  readonly region: Parameters<typeof competitionRegionLabel>[0];
  readonly cover: CoverSelection;
  readonly onChange: (cover: CoverSelection) => void;
  readonly disabled?: boolean;
  readonly error?: React.ReactNode;
}) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [showAll, setShowAll] = useState(false);
  const previewSrc = useCoverPreview(cover);
  const artwork =
    previewSrc ??
    (cover.kind === "preset"
      ? COMPETITION_COVER_ASSETS[cover.preset].src
      : COMPETITION_COVER_ASSETS.cup.src);
  const visiblePresets = showAll
    ? COMPETITION_COVER_PICKER_ORDER
    : collapsedPresets(cover, PREVIEW_COUNT);

  const presets = applyStyles(styles.presets);
  const indicator = applyStyles(styles.presetIndicator);
  const displayName = name.trim() || t("competitions.setup.identity.fallbackName");

  return (
    <div {...applyStyles(styles.stack)}>
      <StepHeading title={t("competitions.setup.identity.title")} />
      <SetupCover
        src={artwork}
        name={displayName}
        meta={competitionPlatformLabel(platform) + " · " + competitionRegionLabel(region, t)}
      />
      <div {...applyStyles(styles.stack)}>
        <p {...applyStyles(typography.label)}>{t("competitions.form.cover")}</p>
        <ChoiceGroup<CompetitionCoverPresetDto | null>
          aria-label={t("competitions.form.cover")}
          className={presets.className}
          disabled={disabled}
          onValueChange={(preset) => {
            if (preset) onChange({ kind: "preset", preset });
          }}
          style={presets.style}
          value={cover.kind === "preset" ? cover.preset : null}
        >
          {visiblePresets.map((preset) => (
            <ChoiceGroupItem key={preset} style={PRESET_TILE} value={preset}>
              <img
                alt={t(COMPETITION_COVER_ASSETS[preset].labelKey)}
                data-outline="none"
                src={COMPETITION_COVER_ASSETS[preset].src}
                {...applyStyles(styles.presetImage)}
              />
              <ChoiceGroupIndicator className={indicator.className} style={indicator.style} />
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
        <div {...applyStyles(styles.actions)}>
          <Button
            dense
            disabled={disabled}
            onClick={() => setShowAll((current) => !current)}

            type="button"
            variant="link"
          >
            <ImageIcon aria-hidden />
            {t(showAll ? "competitions.form.cover.showLess" : "competitions.form.cover.showAll")}
          </Button>
          <Button
            dense
            disabled={disabled}
            onClick={() => fileRef.current?.click()}

            type="button"
            variant="link"
          >
            <UploadSimpleIcon aria-hidden />
            {t("competitions.form.cover.upload")}
          </Button>
          <p {...applyStyles(typography.caption, styles.caption)}>
            {t("competitions.form.cover.defaultNote")}
          </p>
        </div>
        <input
          accept="image/png,image/jpeg,image/webp"
          aria-label={t("competitions.form.cover.uploadLabel")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onChange({ kind: "file", file });
            event.target.value = "";
          }}
          ref={fileRef}
          type="file"
          {...applyStyles(styles.hiddenInput)}
        />
        {error}
      </div>
    </div>
  );
}

function useCoverPreview(cover: CoverSelection): string | null {
  const file = cover.kind === "file" ? cover.file : null;
  const objectUrl = useObjectUrl(file);
  if (cover.kind === "file") return objectUrl;
  if (cover.kind === "upload") return competitionCoverSrc(cover);
  return null;
}
