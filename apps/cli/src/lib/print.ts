export function print(message: string): void {
  console.log(message);
}

export function printError(message: string): void {
  console.error(message);
}

export function printJson<T>(value: T): void {
  console.log(JSON.stringify(value, null, 2));
}

/** Human-readable output omits the internal edition. Explicit --json returns the wire data. */
export function formatGameData<T>(value: T, indent?: number): string {
  return JSON.stringify(
    value,
    <V>(key: string, item: V) => (key === "gameEdition" || key === "edition" ? undefined : item),
    indent,
  );
}
