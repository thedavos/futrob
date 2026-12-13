// The Start compiler is absent in Storybook. Never load server modules or live
// team data when a public standings story requests the full-table graphic.
export async function getPublicStandingsCrests() {
  return { status: "ready", data: null } as const;
}
