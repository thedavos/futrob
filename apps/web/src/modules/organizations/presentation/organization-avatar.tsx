import * as stylex from "@stylexjs/stylex";
import type { OrganizationLogoDto } from "@futrob/api-contracts";
import { Avatar, AvatarFallback, AvatarImage } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { organizationLogoUrl, organizationMonogram } from "./organization-logo.ts";

const styles = stylex.create({
  root: { borderRadius: "26%" },
  sm: { width: "1.5rem", height: "1.5rem" },
  row: { width: "2rem", height: "2rem" },
  md: { width: "2.5rem", height: "2.5rem" },
  lg: { width: "4rem", height: "4rem" },
  logo: {
    position: "absolute",
    inset: 0,
    objectFit: "contain",
    padding: "10%",
    visibility: { default: "visible", ":is([data-loading], [data-error])": "hidden" },
  },
});

/** Show the selected file immediately and keep the monogram while the logo loads or if it fails. */
export function OrganizationAvatar({
  name,
  logo,
  previewUrl,
  size = "md",
}: Readonly<{
  name: string;
  logo?: OrganizationLogoDto;
  previewUrl?: string | null;
  size?: "sm" | "row" | "md" | "lg";
}>) {
  const { t } = useI18n();
  const source = previewUrl ?? (logo ? organizationLogoUrl(logo) : null);

  return (
    <Avatar className={[styles.root, styles[size]]}>
      {source ? (
        <AvatarImage
          keepMounted
          className={styles.logo}
          alt={t("organizations.profile.logo.alt", { name })}
          src={source}
        />
      ) : null}
      <AvatarFallback aria-hidden="true">{organizationMonogram(name)}</AvatarFallback>
    </Avatar>
  );
}
