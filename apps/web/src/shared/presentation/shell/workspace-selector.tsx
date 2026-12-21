"use client";

import { useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  Button,
  applyStyles,
  vis,
} from "@futrob/ui";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceDirectory, type DirectoryProps } from "./workspace-selector-directory.tsx";
import { SelectorTriggerIcon, selectorTriggerLabel } from "./workspace-selector-items.tsx";
import { useWorkspaceActions, WorkspaceHostDialogs } from "./use-workspace-actions.tsx";
import { styles } from "./workspace-selector.styles.ts";

type SelectorProps = Pick<
  DirectoryProps,
  "selection" | "model" | "onSelect" | "onRequestAddClub" | "onPrefetchOption"
> & {
  readonly borderless?: boolean;
  readonly triggerContent?: ReactNode;
  readonly control?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void };
};
function handleNavigation(event: KeyboardEvent<HTMLElement>) {
  if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  const input = event.target instanceof HTMLInputElement;
  if (input && event.key === "Enter") {
    event.preventDefault();
    event.currentTarget.querySelector<HTMLButtonElement>("[data-destination]")?.click();
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-navigable]"));
  if (!options.length) return;
  event.preventDefault();
  const index = options.findIndex((item) => item === event.target);
  const next =
    event.key === "ArrowDown"
      ? (index + 1) % options.length
      : index <= 0
        ? options.length - 1
        : index - 1;
  options[next]?.focus();
}

export function WorkspaceSelector({
  selection,
  model,
  onSelect,
  onRequestAddClub,
  onPrefetchOption,
  borderless = false,
  triggerContent,
  control,
}: SelectorProps) {
  const { t } = useI18n();
  const [localOpen, setLocalOpen] = useState(false);
  const open = control?.open ?? localOpen;
  const setOpen = control?.onOpenChange ?? setLocalOpen;
  const panel = useRef<HTMLDivElement>(null);
  const {
    dialog,
    setDialog,
    chooseWorkspace,
    chooseClub,
    startCreateCompetition,
    startCreateOrganization,
  } = useWorkspaceActions({ onSelect });
  const club =
    selection.kind === "personal"
      ? (model.clubs.find((c) => c.externalClubId === selection.externalClubId) ?? model.clubs[0])
      : undefined;
  const current = club
    ? { kind: "personal" as const, externalClubId: club.externalClubId }
    : selection;
  const context =
    selection.kind === "personal"
      ? club
        ? t("shell.workspace.eaClub")
        : t("player.workspace.eyebrow")
      : selection.kind === "organization"
        ? t("shell.workspace.organizationFallback")
        : t("shell.workspace.competitionFallback");
  const label = selectorTriggerLabel(
    selection,
    club?.name ?? t("shell.workspace.addClub"),
    t("shell.workspace.organizationFallback"),
    t("shell.workspace.competitionFallback"),
  );
  const trigger = applyStyles(styles.trigger, borderless && styles.contextTrigger);
  function run(action: () => void) {
    setOpen(false);
    action();
  }
  return (
    <>
      <AdaptiveDialog open={open} onOpenChange={setOpen}>
        <AdaptiveDialogTrigger
          render={
            <Button
              className={trigger.className}
              dense
              style={trigger.style}
              variant={borderless ? "ghost" : "outline"}
            />
          }
        >
          {triggerContent ? (
            <>
              <span {...applyStyles(vis.srOnly)}>{t("shell.workspace.switch")} </span>
              {triggerContent}
            </>
          ) : (
            <span {...applyStyles(styles.triggerLabel)}>
              <SelectorTriggerIcon
                prominent={borderless}
                clubs={model.clubs}
                organizations={model.organizations}
                selection={selection}
              />
              <span {...applyStyles(styles.copy)}>
                {borderless && label !== context ? (
                  <span aria-hidden="true" {...applyStyles(styles.caption, styles.truncate)}>
                    {context}
                  </span>
                ) : null}
                <span
                  title={label}
                  {...applyStyles(styles.truncate, borderless && styles.contextName)}
                >
                  {label}
                </span>
              </span>
            </span>
          )}
          <CaretDownIcon aria-hidden="true" {...applyStyles(styles.caret)} data-caret="expand" />
        </AdaptiveDialogTrigger>
        <AdaptiveDialogContent
          ref={panel}
          showNestedBackdrop
          initialFocus={(type) =>
            type === "touch"
              ? panel.current
              : (panel.current?.querySelector("input") ?? panel.current)
          }
          className={styles.panel}
          closeLabel={t("common.close")}
          onKeyDown={handleNavigation}
        >
          <AdaptiveDialogTitle className={vis.srOnly}>
            {t("shell.workspace.switch")}
          </AdaptiveDialogTitle>
          <WorkspaceDirectory
            model={model}
            selection={current}
            label={club || selection.kind !== "personal" ? label : context}
            context={context}
            onPrefetchOption={onPrefetchOption}
            onSelect={(next) =>
              run(() =>
                next.kind === "personal" && next.externalClubId
                  ? chooseClub(next.externalClubId)
                  : chooseWorkspace(next),
              )
            }
            onRequestAddClub={() => run(onRequestAddClub)}
            onCreateCompetition={() =>
              run(() => startCreateCompetition(model.createCompetitionIntent))
            }
            onCreateOrganization={() => run(startCreateOrganization)}
          />
        </AdaptiveDialogContent>
      </AdaptiveDialog>
      <WorkspaceHostDialogs dialog={dialog} onClose={() => setDialog({ kind: "closed" })} />
    </>
  );
}
