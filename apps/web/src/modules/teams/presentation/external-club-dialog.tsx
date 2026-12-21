"use client";
import { useRef, useState } from "react";
import type { ExternalClubDto } from "@futrob/api-contracts";
import {
  applyStyles,
  typography,
  Alert,
  AlertDescription,
  Button,
  type ButtonProps,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  useExternalSync,
} from "@futrob/ui";
import { LinkIcon, MagnifyingGlassIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { eaPlatformLabel } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { runAction } from "@/shared/presentation/run-action.ts";
import { styles } from "./competition-team-actions.styles.ts";
const searchAlert = applyStyles(styles.searchAlert);
export function ExternalClubDialog({
  dense,
  iconOnly,
  onConnectClub,
  onSearchClubs,
  triggerLabel,
  variant = "outline",
}: Readonly<{
  dense?: boolean;
  iconOnly?: boolean;
  onSearchClubs: (
    query: string,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<readonly ExternalClubDto[]>;
  onConnectClub: (club: ExternalClubDto) => Promise<void>;
  triggerLabel?: string;
  variant?: ButtonProps["variant"];
}>) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<readonly ExternalClubDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useExternalSync(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function search() {
    if (!query.trim() || searching) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSearching(true);
    setSearchFailed(false);
    try {
      const found = await onSearchClubs(query.trim(), { signal: controller.signal });
      if (controller.signal.aborted) return;
      setResults(found);
    } catch (cause) {
      if (controller.signal.aborted || (cause instanceof Error && cause.name === "AbortError")) {
        return;
      }
      setResults([]);
      setSearchFailed(true);
    } finally {
      if (abortRef.current === controller) {
        setSearching(false);
      }
    }
  }
  return (
    <Dialog>
      <DialogTrigger
        aria-label={iconOnly ? (triggerLabel ?? t("roster.club.trigger")) : undefined}
        render={<Button dense={dense} variant={variant} size={iconOnly ? "icon" : "default"} />}
      >
        {iconOnly ? (
          <PencilSimpleIcon aria-hidden="true" />
        ) : (
          <>
            <LinkIcon aria-hidden="true" data-icon="inline-start" />{" "}
            {triggerLabel ?? t("roster.club.trigger")}
          </>
        )}
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("roster.club.title")}</DialogTitle>
          <DialogDescription>{t("roster.club.description")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div {...applyStyles(styles.search)}>
            <Input
              aria-label={t("roster.club.nameAria")}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("roster.club.placeholder")}
              value={query}
            />
            <Button disabled={!query.trim() || searching} onClick={() => runAction(search)}>
              <MagnifyingGlassIcon aria-hidden="true" />{" "}
              {searching ? t("roster.club.searching") : t("roster.club.search")}
            </Button>
          </div>
          <ul {...applyStyles(styles.results)}>
            {results.map((club) => (
              <li
                key={`${club.providerKey}:${club.externalClubId}`}
                {...applyStyles(styles.result)}
              >
                <span {...applyStyles(styles.resultCopy)}>
                  <strong {...applyStyles(styles.resultName)}>{club.name}</strong>
                  <span {...applyStyles(typography.caption, styles.resultMeta)}>
                    {eaPlatformLabel(club.platform)}
                  </span>
                </span>
                <DialogClose
                  render={<Button dense variant="outline" />}
                  onClick={() => runAction(() => onConnectClub(club))}
                >
                  {t("roster.club.select")}
                </DialogClose>
              </li>
            ))}
          </ul>
          {searchFailed ? (
            <Alert
              className={searchAlert.className}
              style={searchAlert.style}
              variant="destructive"
            >
              <AlertDescription>{t("roster.club.searchFailed")}</AlertDescription>
            </Alert>
          ) : results.length === 0 ? (
            <p {...applyStyles(typography.caption, styles.searchHint)}>{t("roster.club.hint")}</p>
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
