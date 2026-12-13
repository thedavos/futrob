import { Zip, ZipPassThrough } from "fflate";

// Keep completed PNGs as Blob parts. They are already compressed, and a single
// concatenated buffer would duplicate the whole archive on the JS heap.
export function createPngZip(name: string) {
  const parts: Blob[] = [];
  const files: File[] = [];
  // ZipPassThrough emits the original PNG chunk. Reuse the same immutable
  // File as a ZIP part and as a share attachment, without retaining its buffer.
  const pages = new WeakMap<Uint8Array, File>();
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    parts.push(pages.get(chunk) ?? new Blob([new Uint8Array(chunk)]));
  });
  return {
    get count() {
      return files.length;
    },
    append(bytes: Uint8Array<ArrayBuffer>) {
      const page = String(files.length + 1).padStart(2, "0");
      const file = new File([bytes], name + "-" + page + ".png", { type: "image/png" });
      pages.set(bytes, file);
      const entry = new ZipPassThrough(file.name);
      zip.add(entry);
      entry.push(bytes, true);
      files.push(file);
    },
    finish() {
      zip.end();
      return { files, zip: new File(parts, name + ".zip", { type: "application/zip" }) };
    },
  };
}
