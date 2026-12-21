import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton } from "@futrob/ui";
import { styles } from "./organization-settings-form.styles.ts";

const bones = stylex.create({
  identity: {
    width: "100%",
    height: { default: "10rem", "@container (min-width: 34rem)": "7rem" },
    borderRadius: "var(--corner-xl)",
  },
  title: { width: "9rem", height: "1.5rem" },
  field: { width: "100%", height: "5.5rem" },
  zone: { width: "100%", height: "2.75rem" },
  action: {
    width: { default: "100%", "@container (min-width: 34rem)": "9rem" },
    height: "var(--control-height-touch)",
    justifySelf: "end",
  },
});

export function OrganizationSettingsFormSkeleton({
  showSubmit,
}: Readonly<{ showSubmit: boolean }>) {
  return (
    <div
      data-slot="organization-settings-form-skeleton"
      aria-hidden="true"
      {...applyStyles(styles.form)}
    >
      <Skeleton className={bones.identity} />
      <Skeleton className={bones.title} />
      <div {...applyStyles(styles.columns)}>
        <Skeleton className={bones.field} />
        <Skeleton className={bones.field} />
      </div>
      {showSubmit ? (
        <>
          <Skeleton className={bones.zone} />
          <Skeleton className={bones.action} />
        </>
      ) : null}
    </div>
  );
}
