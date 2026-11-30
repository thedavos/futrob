import { describe, expect, it } from "vite-plus/test";
import { Route as DirectedInvitationRoute } from "@/routes/_app/entry-invitations/$invitationId.tsx";
import { Route as InvitationLinkRoute } from "@/routes/entry-invitations/link.$code.tsx";

type HeadContext = Parameters<NonNullable<typeof InvitationLinkRoute.options.head>>[0];

function headFor(route: { readonly options: { readonly head?: unknown } }, locale: string) {
  const head = route.options.head as
    | ((context: HeadContext) => {
        readonly meta?: readonly Record<string, string>[];
      })
    | undefined;
  // SAFETY: localized heads only read the root match locale from `matches`.
  return head?.({ matches: [{ loaderData: locale }] } as unknown as HeadContext);
}

describe("entry invitation route heads", () => {
  it("titles the shared link page in the active locale and keeps it out of search", () => {
    expect(headFor(InvitationLinkRoute, "es")?.meta?.[0]?.title).toBe(
      "Inscribe tu equipo | Futrob",
    );
    const en = headFor(InvitationLinkRoute, "en");
    expect(en?.meta?.[0]?.title).toBe("Register your team | Futrob");
    expect(en?.meta).toContainEqual(expect.objectContaining({ name: "robots" }));
  });

  it("titles the directed invitation page in the active locale", () => {
    expect(headFor(DirectedInvitationRoute, "es")?.meta?.[0]?.title).toBe(
      "Invitación a una competición | Futrob",
    );
    expect(headFor(DirectedInvitationRoute, "en")?.meta?.[0]?.title).toBe(
      "Competition invitation | Futrob",
    );
  });
});
