import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton } from "@futrob/ui";
import { styles } from "./profile.styles.ts";

const bones = stylex.create({
  name: { width: "9rem", maxWidth: "100%", height: "1.25rem" },
  email: { width: "13rem", maxWidth: "100%", height: "0.875rem" },
  platform: { width: "2.5rem", height: "2.5rem", borderRadius: "var(--corner-lg)", flexShrink: 0 },
  label: { width: "5rem", marginLeft: "auto", height: "0.875rem" },
});

export function PlayerProfileIdentitySkeleton() {
  return (
    <div aria-busy="true">
      <div aria-hidden="true" {...applyStyles(styles.cover)}>
        <Skeleton className={styles.avatar} />
        <div {...applyStyles(styles.copy)}>
          <Skeleton className={bones.name} />
          <Skeleton className={bones.email} />
        </div>
      </div>
    </div>
  );
}

export function PlayerProfileAccountsSkeleton() {
  return (
    <div aria-busy="true">
      <ul aria-hidden="true" {...applyStyles(styles.list)}>
        {[0, 1].map((index) => (
          <li key={index} {...applyStyles(styles.row)}>
            <Skeleton className={bones.platform} />
            <Skeleton className={bones.name} />
            <Skeleton className={bones.label} />
          </li>
        ))}
      </ul>
    </div>
  );
}
