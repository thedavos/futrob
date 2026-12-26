/** The contract accepts both bounds or neither. */
export function gameProfilePeriod(query: {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}): { readonly from: Date; readonly to: Date } | undefined {
  if (query.from === undefined || query.to === undefined) return undefined;
  return { from: new Date(query.from), to: new Date(query.to) };
}
