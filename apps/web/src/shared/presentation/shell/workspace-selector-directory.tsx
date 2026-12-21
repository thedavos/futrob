import { useRef, useState, type ReactNode } from "react";
import {
  AdaptiveDialogBody,
  AdaptiveDialogFooter,
  Button,
  applyStyles,
  useExternalSync,
} from "@futrob/ui";
import {
  BuildingsIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusCircleIcon,
  ShieldPlusIcon,
  TrophyIcon,
  UserCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { normalizeSearchText } from "./command-palette-model.ts";
import { ShellPitch } from "./shell-pitch.tsx";
import { workspaceRoleMessageKey } from "./workspace-role-icons.ts";
import {
  isSameWorkspaceSelection,
  workspaceSelectionKey,
  type WorkspaceSelection,
} from "./workspace-selection.ts";
import type { WorkspaceSelectorModel, WorkspaceDisplayRole } from "./workspace-selector-model.ts";
import { SelectorTriggerIcon } from "./workspace-selector-items.tsx";
import { styles } from "./workspace-selector.styles.ts";

const SEARCH_THRESHOLD = 6;

export type DirectoryProps = {
  readonly selection: WorkspaceSelection;
  readonly model: WorkspaceSelectorModel;
  readonly onSelect: (selection: WorkspaceSelection) => void;
  readonly onRequestAddClub: () => void;
  readonly onPrefetchOption?: (selection: WorkspaceSelection) => void;
  readonly context: string;
  readonly label: string;
  readonly onCreateCompetition: () => void;
  readonly onCreateOrganization: () => void;
};

type Destination = {
  icon: ReactNode;
  name: string;
  role: WorkspaceDisplayRole;
  selection: WorkspaceSelection;
};

function destinations(model: WorkspaceSelectorModel): Destination[] {
  return [
    ...model.clubs.map(({ externalClubId, name, role, imageUrl }) => ({
      name,
      role,
      icon: <WorkspaceClubCrest name={name} imageUrl={imageUrl} />,
      selection: { kind: "personal" as const, externalClubId },
    })),
    ...model.competitions.map(({ competitionId, organizationId, name, role }) => ({
      name,
      role,
      icon: <TrophyIcon aria-hidden="true" size={18} />,
      selection: { kind: "competition" as const, organizationId, competitionId, label: name },
    })),
    ...model.organizations.map(({ organizationId, name, role, logo }) => ({
      name,
      role,
      icon: <OrganizationAvatar name={name} logo={logo} size="row" />,
      selection: { kind: "organization" as const, organizationId, label: name },
    })),
  ];
}

export function WorkspaceDirectory({
  model,
  selection,
  context,
  label,
  onSelect,
  onRequestAddClub,
  onPrefetchOption,
  onCreateCompetition,
  onCreateOrganization,
}: DirectoryProps) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previousView = useRef(adding);
  useExternalSync(() => {
    if (previousView.current !== adding) {
      (adding ? back : add).current?.focus();
      previousView.current = adding;
    }
  }, [adding]);
  const all = destinations(model);
  const active = all.find((item) => isSameWorkspaceSelection(selection, item.selection));
  const searchable = all.length >= SEARCH_THRESHOLD;
  const term = searchable ? normalizeSearchText(query) : "";
  const matches = all.filter(
    (item) => item !== active && (!term || normalizeSearchText(item.name).includes(term)),
  );
  const groups = [
    ["personal", t("shell.workspace.eaClubs")],
    ["competition", t("shell.workspace.competitions")],
    ["organization", t("shell.workspace.organizations")],
  ] as const;
  function clear() {
    setQuery("");
    search.current?.focus();
  }
  const actions = [
    { Icon: ShieldPlusIcon, title: t("shell.workspace.addClub"), run: onRequestAddClub },
    { Icon: TrophyIcon, title: t("shell.workspace.createCompetition"), run: onCreateCompetition },
    {
      Icon: BuildingsIcon,
      title: t("shell.workspace.createOrganization"),
      run: onCreateOrganization,
    },
  ];
  const empty = all.length === 0 && selection.kind === "personal";
  if (adding || empty)
    return (
      <>
        {adding ? (
          <div {...applyStyles(styles.actionHeader)}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.back")}
              data-navigable=""
              onClick={() => setAdding(false)}
              ref={back}
            >
              <CaretLeftIcon aria-hidden="true" />
            </Button>
            {t("shell.workspace.addOrCreate")}
          </div>
        ) : null}
        <AdaptiveDialogBody className={styles.body}>
          {empty ? (
            <div {...applyStyles(styles.empty)}>
              <span {...applyStyles(styles.tile, styles.accent)}>
                <ShieldPlusIcon size={21} aria-hidden="true" />
              </span>
              <strong>{t("shell.workspace.personalTitle")}</strong>
              <span {...applyStyles(styles.hint)}>{t("shell.workspace.personalHint")}</span>
            </div>
          ) : null}
          {actions.map(({ Icon, title, run }) => (
            <button
              type="button"
              data-navigable=""
              key={title}
              onClick={run}
              {...applyStyles(styles.action)}
            >
              <Icon size={18} aria-hidden="true" {...applyStyles(styles.lime)} />
              {title}
              <CaretRightIcon size={15} aria-hidden="true" {...applyStyles(styles.arrow)} />
            </button>
          ))}
        </AdaptiveDialogBody>
      </>
    );

  const role = active ? t(workspaceRoleMessageKey(active.role)) : undefined;
  const name = active?.name ?? label;
  return (
    <>
      <div {...applyStyles(styles.hero)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <div {...applyStyles(styles.current)}>
          <CheckCircleIcon size={15} aria-hidden="true" />
          {t("shell.workspace.current")}
        </div>
        <div
          role="group"
          aria-current="true"
          aria-label={role ? name + ", " + role : name}
          {...applyStyles(styles.identity)}
        >
          <span
            {...applyStyles(styles.heroIcon, selection.kind === "competition" && styles.accent)}
          >
            {selection.kind === "personal" && !active ? (
              <UserCircleIcon size={26} aria-hidden="true" />
            ) : (
              <SelectorTriggerIcon
                prominent
                clubs={model.clubs}
                organizations={model.organizations}
                selection={selection}
              />
            )}
          </span>
          <div {...applyStyles(styles.copy)}>
            <span title={name} {...applyStyles(styles.name, styles.truncate)}>
              {name}
            </span>
            {role ? (
              <span {...applyStyles(styles.caption)}>
                {context} · {role}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      {searchable ? (
        <div {...applyStyles(styles.search)}>
          <MagnifyingGlassIcon aria-hidden="true" size={18} {...applyStyles(styles.lime)} />
          <input
            type="text"
            role="searchbox"
            ref={search}
            data-navigable=""
            aria-label={t("shell.workspace.search")}
            placeholder={t("shell.workspace.search") + "…"}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            {...applyStyles(styles.input)}
          />
          {query ? (
            <Button
              size="icon"
              variant="ghost"
              aria-label={t("shell.commandPalette.clearSearch")}
              onClick={clear}
            >
              <XCircleIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}
      <AdaptiveDialogBody className={styles.body} key={term}>
        {groups.map(([kind, title]) => {
          const items = matches.filter((item) => item.selection.kind === kind);
          if (!items.length) return null;
          return (
            <div key={kind} role="group" aria-label={title} {...applyStyles(styles.group)}>
              <div {...applyStyles(styles.groupLabel)}>
                {title} · {items.length}
              </div>
              {items.map((item) => {
                const next = item.selection;
                const prefetch =
                  next.kind === "personal" ? undefined : () => onPrefetchOption?.(next);
                const roleLabel = t(workspaceRoleMessageKey(item.role));
                return (
                  <button
                    type="button"
                    key={workspaceSelectionKey(next)}
                    aria-label={item.name + ", " + roleLabel}
                    onMouseEnter={prefetch}
                    onFocus={prefetch}
                    onClick={() => onSelect(next)}
                    data-navigable=""
                    data-destination=""
                    {...applyStyles(styles.row)}
                  >
                    <span
                      {...applyStyles(styles.tile, kind === "competition" && styles.competition)}
                    >
                      {item.icon}
                    </span>
                    <span {...applyStyles(styles.copy)}>
                      <span title={item.name} {...applyStyles(styles.rowName, styles.truncate)}>
                        {item.name}
                      </span>
                      <span {...applyStyles(styles.caption)}>{roleLabel}</span>
                    </span>
                    <CaretRightIcon size={15} aria-hidden="true" {...applyStyles(styles.arrow)} />
                  </button>
                );
              })}
            </div>
          );
        })}
        {!matches.length ? (
          <div role="status" {...applyStyles(styles.empty)}>
            {term ? (
              <>
                {active && normalizeSearchText(active.name).includes(term)
                  ? t("shell.workspace.alreadyHere")
                  : t("shell.commandPalette.noMatchesTitle")}
                <Button dense variant="link" onClick={clear}>
                  {t("shell.workspace.showAll")}
                </Button>
              </>
            ) : (
              t("shell.workspace.only")
            )}
          </div>
        ) : null}
      </AdaptiveDialogBody>
      <AdaptiveDialogFooter className={styles.footer}>
        <button
          ref={add}
          type="button"
          data-navigable=""
          onClick={() => setAdding(true)}
          {...applyStyles(styles.action)}
        >
          <PlusCircleIcon size={18} aria-hidden="true" {...applyStyles(styles.lime)} />
          {t("shell.workspace.addOrCreate")}
          <CaretRightIcon size={15} aria-hidden="true" {...applyStyles(styles.arrow)} />
        </button>
      </AdaptiveDialogFooter>
    </>
  );
}
