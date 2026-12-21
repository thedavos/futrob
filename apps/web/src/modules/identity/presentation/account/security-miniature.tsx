import { EnvelopeSimpleIcon, LockKeyIcon } from "@phosphor-icons/react";
import { applyStyles } from "@futrob/ui";
import { choiceStyles } from "./account-choice.styles.ts";

export function SecurityMiniature({ password }: { readonly password: boolean }) {
  const Icon = password ? LockKeyIcon : EnvelopeSimpleIcon;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 240 82"
      fill="none"
      {...applyStyles(choiceStyles.miniature, choiceStyles.highlight)}
    >
      <g stroke="currentColor" opacity=".17">
        <path d="M0 9H240M0 73H240M120 9V73M0 20H27V62H0M240 20H213V62H240M0 31H10V51H0M240 31H230V51H240M27 29q14 12 0 24m186 0q-14-12 0-24" />
      </g>
      <path
        stroke="var(--muted-foreground)"
        strokeDasharray="3 4"
        strokeLinecap="round"
        d={
          password
            ? "M45 23L68 53L82 24M158 24L172 53L195 23"
            : "M49 57Q55 26 90 37M151 43Q177 54 193 24"
        }
      />
      <g fill="var(--muted-foreground)">
        <circle cx="46" cy={password ? 23 : 57} r="3" />
        <circle cx="194" cy="23" r="3" />
      </g>
      <path
        stroke="currentColor"
        opacity=".75"
        strokeWidth="1.6"
        strokeLinecap="round"
        d={
          password
            ? "M65 50l6 6m-6 0l6-6m98 0l6 6m-6 0l6-6"
            : "M61 23l6 6m-6 0l6-6m108 27l6 6m-6 0l6-6"
        }
      />
      <g fill="currentColor" stroke="currentColor">
        <circle cx="120" cy="41" r="32" fillOpacity=".06" strokeOpacity=".24" />
        <circle cx="120" cy="41" r="26" fillOpacity=".07" strokeOpacity=".38" />
      </g>
      <Icon x="100" y="21" size={40} weight="regular" />
    </svg>
  );
}
