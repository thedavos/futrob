import type { ComponentProps } from "react";
import * as stylex from "@stylexjs/stylex";
import { SearchableSelect } from "@futrob/ui";
import { WorkspaceClubCrest } from "./club-crest-avatar.tsx";
import { useI18n } from "./i18n/i18n-provider.tsx";

const styles = stylex.create({ crest: { width: "1.375rem", height: "1.375rem", flexShrink: 0 } });
type Props = Omit<ComponentProps<typeof SearchableSelect>, "emptyLabel" | "searchLabel"> & {
  readonly teamOptions?: boolean;
  readonly crestByValue?: ReadonlyMap<string, string>;
  readonly allTeamsValue?: string;
};

export function OptionSelect({
  teamOptions,
  crestByValue,
  allTeamsValue,
  dense = false,
  ...props
}: Props) {
  const { t } = useI18n();
  const selected =
    teamOptions && props.value !== allTeamsValue
      ? props.items.find((item) => item.value === props.value)
      : undefined;
  return (
    <SearchableSelect
      icon={
        selected && !props.children ? (
          <WorkspaceClubCrest
            name={selected.label}
            imageUrl={crestByValue?.get(selected.value) ?? null}
            className={styles.crest}
          />
        ) : undefined
      }
      dense={dense}
      searchLabel={t("common.searchOptions")}
      emptyLabel={t("common.noOptionsFound")}
      renderIcon={
        teamOptions
          ? (item) =>
              item.value === allTeamsValue ? null : (
                <WorkspaceClubCrest
                  name={item.label}
                  imageUrl={crestByValue?.get(item.value) ?? null}
                  className={styles.crest}
                />
              )
          : undefined
      }
      {...props}
    />
  );
}
