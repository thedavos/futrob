import { hasBrowserWindow } from "@futrob/ui";

export type InvitationKind = "competition" | "roster";

type InvitationInput =
  | { readonly kind: "empty" | "invalid" | "wrongKind" }
  | { readonly kind: "code" | "link"; readonly token: string };

/** Only extract the code. Opening the deep link itself would redeem it immediately. */
export function parseInvitationInput(
  input: string,
  kind: InvitationKind,
  origin = hasBrowserWindow() ? window.location.origin : "",
): InvitationInput {
  const value = input.trim();
  if (!value) return { kind: "empty" };
  if (/^[a-zA-Z0-9_-]+$/.test(value)) return { kind: "code", token: value };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: "invalid" };
  }
  if (url.origin !== origin || url.username || url.password || !/^https?:$/.test(url.protocol)) {
    return { kind: "invalid" };
  }
  const match = /^\/(roster-invitations|invitations)\/accept\/([a-zA-Z0-9_-]+)\/?$/.exec(
    url.pathname,
  );
  if (!match?.[2]) return { kind: "invalid" };
  const target = match[1] === "roster-invitations" ? "roster" : "competition";
  return target === kind ? { kind: "link", token: match[2] } : { kind: "wrongKind" };
}
