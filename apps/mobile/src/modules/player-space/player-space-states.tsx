import { Redirect, useRouter } from "expo-router";
import { nativeRoute } from "@/modules/identity/native-route";
import { LOGIN_ROUTE } from "@/modules/identity/session-gate";
import { Button, PlayerEmptyState } from "@/ui";

/** Sends a 401 back to login; the session was already cleared where the read failed. */
export function LoginRedirect() {
  return <Redirect href={LOGIN_ROUTE} />;
}

/** A missing prerequisite names what is missing and links to where it is set up. */
export function PrerequisiteState({
  title,
  description,
  actionLabel,
  secondary,
  illustration,
  href,
}: {
  title: string;
  description: string;
  actionLabel: string;
  illustration?: "permissions" | "shirt" | "team";
  secondary?: { label: string; href: string };
  href: string;
}) {
  const router = useRouter();
  return (
    <PlayerEmptyState
      illustration={illustration ?? (href.startsWith("/player/ea-clubs") ? "team" : "shirt")}
      title={title}
      description={description}
    >
      <Button label={actionLabel} onPress={() => router.push(nativeRoute(href))} />
      {secondary ? (
        <Button
          variant="ghost"
          label={secondary.label}
          onPress={() => router.push(nativeRoute(secondary.href))}
        />
      ) : null}
    </PlayerEmptyState>
  );
}
