"use client";

import { useId, useRef, useState } from "react";
import {
  applyStyles,
  Button,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  typography,
  useExternalSync,
} from "@futrob/ui";
import { ArrowCounterClockwiseIcon, MagnifyingGlassIcon, XCircleIcon } from "@phosphor-icons/react";
import {
  DEFAULT_GAME_EDITION,
  type EaSearchPlatform,
  type ExternalClubDto,
  type RequestId,
  asEaSearchPlatform,
  CLUB_SEARCH_QUERY_MAX_LENGTH,
  eaSearchPlatformFromGamePlatform,
  gamePlatformForEaSearchLogo,
  type GamePlatformDto,
} from "@futrob/api-contracts";
import { buildSupportFields } from "@/shared/presentation/support-fields.ts";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import {
  eaPlatformLabel,
  eaSearchPlatforms,
  MAX_EXTERNAL_CLUB_SEARCH_RESULTS,
} from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { SupportErrorAlert } from "@/shared/presentation/support-error-alert.tsx";
import { GameDataClientError } from "@/modules/game-data/presentation/game-data-browser-client.ts";
import { EaClubLinkResults } from "@/modules/game-data/presentation/ea-club-link-results.tsx";
import { useRetryAfterCountdown } from "@/shared/presentation/use-retry-after-countdown.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./ea-club-link-form.styles.ts";

const fieldGap = applyStyles(styles.fieldGap);
const logo = applyStyles(styles.logo);
const platformMenu = applyStyles(styles.platformMenu);

type ClubSearchState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly query: string }
  | {
      readonly status: "success";
      readonly query: string;
      readonly clubs: readonly ExternalClubDto[];
    }
  | { readonly status: "empty"; readonly query: string }
  | {
      readonly status: "error";
      readonly query: string;
      readonly messageKey: "onboarding.club.search.rateLimited" | "onboarding.club.search.failed";
      readonly requestId?: RequestId;
      readonly retryAfterSeconds?: number;
    };

export type EaClubLinkSelection = {
  readonly providerKey: ExternalClubDto["providerKey"];
  readonly externalClubId: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly name: string;
  readonly imageUrl: string | null;
};

export type EaClubLinkFormProps = {
  readonly appearance?: "default" | "dialog";
  readonly initialPlatform?: GamePlatformDto | null;
  readonly selected: EaClubLinkSelection | null;
  readonly busy?: boolean;
  readonly onSelect: (club: EaClubLinkSelection) => void;
  readonly onClear: () => void;
  readonly searchExternalClubs: (
    input: {
      readonly query: string;
      readonly platform: EaSearchPlatform;
      readonly gameEdition: string;
    },
    options?: { readonly signal?: AbortSignal },
  ) => Promise<readonly ExternalClubDto[]>;
};

export function EaClubLinkForm({
  appearance = "default",
  initialPlatform = null,
  selected,
  busy = false,
  onSelect,
  onClear,
  searchExternalClubs,
}: EaClubLinkFormProps) {
  const { t } = useI18n();
  const dialog = appearance === "dialog";
  const clubNameId = useId();
  const statusId = useId();
  const queryRef = useRef<HTMLInputElement>(null);
  const searchRevision = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<EaSearchPlatform>(() =>
    eaSearchPlatformFromGamePlatform(initialPlatform),
  );
  const [search, setSearch] = useState<ClubSearchState>({ status: "idle" });
  const retry = useRetryAfterCountdown();

  useExternalSync(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  async function searchClubs() {
    const trimmed = query.trim();
    if (!trimmed || search.status === "loading" || busy || retry.blocked) return;
    searchAbortRef.current?.abort();
    if (dialog && selected) onClear();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const revision = ++searchRevision.current;
    setSearch({ status: "loading", query: trimmed });
    try {
      const clubs = (
        await searchExternalClubs(
          {
            query: trimmed,
            platform,
            gameEdition: DEFAULT_GAME_EDITION,
          },
          { signal: controller.signal },
        )
      ).slice(0, MAX_EXTERNAL_CLUB_SEARCH_RESULTS);
      if (revision !== searchRevision.current || controller.signal.aborted) return;
      setSearch(
        clubs.length > 0
          ? { status: "success", query: trimmed, clubs }
          : { status: "empty", query: trimmed },
      );
    } catch (cause) {
      if (
        revision !== searchRevision.current ||
        controller.signal.aborted ||
        (cause instanceof Error && cause.name === "AbortError")
      ) {
        return;
      }
      const retryAfterSeconds = GameDataClientError.is(cause) ? cause.retryAfterSeconds : undefined;
      retry.start(retryAfterSeconds);
      setSearch({
        status: "error",
        query: trimmed,
        messageKey: retryAfterSeconds
          ? "onboarding.club.search.rateLimited"
          : "onboarding.club.search.failed",
        requestId: GameDataClientError.is(cause) ? cause.requestId : undefined,
        retryAfterSeconds,
      });
    }
  }

  function invalidateClubSearch() {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    searchRevision.current += 1;
    setSearch({ status: "idle" });
  }

  function selectClub(club: ExternalClubDto) {
    onSelect({
      providerKey: club.providerKey,
      externalClubId: club.externalClubId,
      platform: club.platform,
      gameEdition: club.gameEdition,
      name: club.name,
      imageUrl: club.imageUrl,
    });
  }

  function resetClubSearch() {
    onClear();
    invalidateClubSearch();
    setQuery("");
    queryRef.current?.focus();
  }

  const canResetSearch = Boolean(query.trim()) || search.status !== "idle" || Boolean(selected);

  const liveStatus =
    search.status === "loading"
      ? t("onboarding.club.search.loadingStatus", { query: search.query })
      : search.status === "empty"
        ? t("onboarding.club.search.empty", { query: search.query })
        : search.status === "success"
          ? t(dialog ? "shell.commandPalette.resultsCount" : "onboarding.club.search.results", {
              count: search.clubs.length,
            })
          : search.status === "error" && !dialog
            ? t("onboarding.club.search.failedStatus")
            : null;

  const input = (
    <Input
      dense={dialog}
      disabled={busy}
      className={dialog ? styles.dialogInput : undefined}
      aria-label={dialog ? t("onboarding.club.name.label") : undefined}
      autoComplete="off"
      id={clubNameId}
      maxLength={CLUB_SEARCH_QUERY_MAX_LENGTH}
      onChange={(event) => {
        if (dialog && selected) onClear();
        setQuery(event.target.value);
        if (search.status !== "idle") invalidateClubSearch();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void searchClubs();
        }
      }}
      placeholder={
        dialog ? t("shell.workspace.addClub.placeholder") : t("onboarding.club.name.placeholder")
      }
      ref={queryRef}
      value={query}
    />
  );
  const platformPicker = (
    <Select
      disabled={busy}
      items={[...eaSearchPlatforms]}
      onValueChange={(value) => {
        if (!value) return;
        const nextPlatform = asEaSearchPlatform(value);
        if (!nextPlatform) return;
        setPlatform(nextPlatform);
        invalidateClubSearch();
        onClear();
      }}
      value={platform}
    >
      <SelectTrigger
        aria-label={t("onboarding.club.platform.aria")}
        dense={dialog}
        className={dialog ? styles.dialogPlatform : styles.platformTrigger}
        data-hide-icon={dialog ? undefined : "true"}
      >
        <span {...applyStyles(styles.platformOption)}>
          <PlatformLogo
            className={logo.className}
            platform={gamePlatformForEaSearchLogo(platform)}
            style={logo.style}
          />
          {dialog && eaPlatformLabel(platform)}
        </span>
      </SelectTrigger>
      <SelectContent align="end" className={platformMenu.className} style={platformMenu.style}>
        {eaSearchPlatforms.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span {...applyStyles(styles.platformOption)}>
              <PlatformLogo
                className={logo.className}
                platform={gamePlatformForEaSearchLogo(option.value)}
                style={logo.style}
              />
              {option.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return (
    <div {...applyStyles(styles.root, dialog && styles.dialogRoot)}>
      <div {...applyStyles(dialog ? styles.dialogSearch : styles.search)}>
        {dialog ? (
          <div {...applyStyles(styles.query)}>
            <MagnifyingGlassIcon size={17} aria-hidden="true" {...applyStyles(styles.glass)} />
            {input}
            {canResetSearch && (
              <Button
                dense
                size="icon"
                variant="ghost"
                aria-label={t("onboarding.club.reset")}
                disabled={busy}
                onClick={resetClubSearch}
                className={styles.clear}
              >
                <XCircleIcon aria-hidden="true" />
              </Button>
            )}
          </div>
        ) : (
          <Field className={fieldGap.className} style={fieldGap.style}>
            <FieldLabel htmlFor={clubNameId}>{t("onboarding.club.name.label")}</FieldLabel>
            {input}
          </Field>
        )}
        <div {...applyStyles(styles.actions, dialog && styles.dialogActions)}>
          {!dialog && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={t("onboarding.club.reset")}
                      disabled={!canResetSearch || search.status === "loading" || busy}
                      onClick={resetClubSearch}
                      size="icon"
                      variant="outline"
                    />
                  }
                >
                  <ArrowCounterClockwiseIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent icon={<ArrowCounterClockwiseIcon aria-hidden size={16} />}>
                  {t("onboarding.club.reset")}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {platformPicker}
          <Button
            dense={dialog}
            className={dialog ? styles.dialogSubmit : styles.searchButton}
            disabled={!query.trim() || search.status === "loading" || busy || retry.blocked}
            onClick={() => void searchClubs()}
            variant="outline"
          >
            {search.status === "loading"
              ? t("onboarding.club.search.loading")
              : retry.blocked
                ? t("onboarding.club.search.retry", { seconds: retry.remainingSeconds })
                : dialog
                  ? t("shell.workspace.addClub.search")
                  : t("onboarding.club.search.action")}
          </Button>
        </div>
      </div>

      <div
        aria-live="polite"
        id={statusId}
        {...applyStyles(typography.caption, styles.status, dialog && styles.dialogStatus)}
      >
        {liveStatus}
      </div>

      {search.status === "error" ? (
        <SupportErrorAlert
          className={dialog ? applyStyles(styles.errorGap).className : undefined}
          copy={{
            retryAfter: (seconds) => t("support.retryAfter", { seconds }),
            codeLabel: t("support.codeLabel"),
            copyAria: t("support.copy.aria"),
            copyAction: t("support.copy.action"),
            copyDone: t("support.copy.done"),
            copySuccess: t("support.copy.success"),
            copyFailure: t("support.copy.failure"),
          }}
          error={{
            message: t(search.messageKey),
            ...buildSupportFields({
              requestId: search.requestId,
              retryAfterSeconds: retry.remainingSeconds || undefined,
            }),
          }}
        />
      ) : null}

      <EaClubLinkResults
        layout={dialog ? "cards" : "rows"}
        clubs={search.status === "success" ? search.clubs : null}
        disabled={busy}
        onSelectClub={selectClub}
        selected={selected}
        statusId={statusId}
      />
    </div>
  );
}
