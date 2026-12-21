"use client";

import { ArrowRightIcon, HouseIcon } from "@phosphor-icons/react";
import { Button } from "@futrob/ui";
import { Link } from "@tanstack/react-router";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RouteScoreboard } from "./route-scoreboard.tsx";

export type NotFoundAudience = "visitor" | "member";

const notFoundExits = {
  visitor: { to: "/", actionKey: "notFound.visitor.action" },
  member: { to: "/player", actionKey: "notFound.member.action" },
} as const satisfies Record<
  NotFoundAudience,
  {
    readonly to: "/" | "/player";
    readonly actionKey: "notFound.visitor.action" | "notFound.member.action";
  }
>;

export function notFoundAudience(input: { readonly user: unknown }): NotFoundAudience {
  return input.user == null ? "visitor" : "member";
}

function notFoundExit(audience: NotFoundAudience) {
  switch (audience) {
    case "visitor":
      return notFoundExits.visitor;
    case "member":
      return notFoundExits.member;
    default: {
      const _exhaustive: never = audience;
      return _exhaustive;
    }
  }
}

export function NotFoundPage({ audience }: { readonly audience: NotFoundAudience }) {
  const { t } = useI18n();
  const exit = notFoundExit(audience);
  const Icon = audience === "visitor" ? HouseIcon : ArrowRightIcon;
  return (
    <RouteScoreboard
      signal="notFound"
      title={t("notFound.title")}
      description={t("notFound.description")}
    >
      <Button nativeButton={false} render={<Link to={exit.to} />} role="link">
        <Icon aria-hidden size={17} />
        {t(exit.actionKey)}
      </Button>
    </RouteScoreboard>
  );
}

export function RootNotFoundPage() {
  const session = authClient.useSession();
  const user = session.isPending ? undefined : session.data?.user;
  return <NotFoundPage audience={notFoundAudience({ user })} />;
}
