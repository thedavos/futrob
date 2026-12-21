export function initialsFromName(name: string): string {
  const [first, second] = name.trim().split(/\s+/);
  if (!first) return "?";
  const letters = Array.from(first);
  const initials = second ? [letters[0], Array.from(second)[0]] : letters.slice(0, 2);
  return initials.join("").toLocaleUpperCase();
}

/** Keep the two meaningful words in team names such as «Lobos de la Costa». */
export function teamInitials(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const next = rest.find((word) => !/^(de|del|la|los|las)$/i.test(word)) ?? rest[0];
  return initialsFromName(next ? `${first} ${next}` : name);
}
