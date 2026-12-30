/** Keep inbound and in-app player links on the same read-only competition views.
 * API authorization remains authoritative. This only chooses the mobile presentation. */
export function playerRoute(path: string): string {
  const pathname = path.split(/[?#]/)[0]?.replace(/\/+$/, "");
  if (!pathname?.startsWith("/orgs/") && pathname !== "/orgs") return path;
  const match = /^\/orgs\/[^/]+\/competitions\/[^/]+(?:\/(.*))?$/.exec(pathname);
  if (!match) return "/player";
  const section = match[1] ?? "";
  if (section === "team" || section === "sanctions" || /^encounters\/[^/]+$/.test(section))
    return pathname + "?view=player";
  if (
    ["", "fixture", "standings", "bracket", "rankings", "rules", "teams"].includes(section) ||
    /^teams\/[^/]+$/.test(section)
  )
    return path;
  return "/player/competitions";
}
