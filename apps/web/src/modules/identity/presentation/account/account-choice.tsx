import { useId, type ReactNode } from "react";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, ChoiceGroupItem, Text } from "@futrob/ui";
import { choiceStyles as styles } from "./account-choice.styles.ts";

export function AccountChoice({
  value,
  selected,
  label,
  hint,
  children,
}: {
  readonly value: string;
  readonly selected: boolean;
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <ChoiceGroupItem
      className={styles.tile}
      aria-label={label}
      aria-describedby={hint ? id : undefined}
      value={value}
    >
      {children}
      <span {...applyStyles(styles.name)}>
        <Text as="span" className={styles.title}>
          {label}
        </Text>
        {selected ? (
          <CheckCircleIcon
            aria-hidden
            weight="fill"
            {...applyStyles(styles.indicator, styles.highlight)}
          />
        ) : (
          <CircleIcon aria-hidden weight="light" {...applyStyles(styles.indicator)} />
        )}
      </span>
      {hint ? (
        <Caption as="span" id={id}>
          {hint}
        </Caption>
      ) : null}
    </ChoiceGroupItem>
  );
}
