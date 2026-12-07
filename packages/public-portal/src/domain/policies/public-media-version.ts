/**
 * Cache-busting version of an uploaded image, derived from its storage key (FNV-1a, 32 bits).
 * A new upload gets a new key and so a new version; the key itself is never published.
 */
export function publicMediaVersion(key: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
