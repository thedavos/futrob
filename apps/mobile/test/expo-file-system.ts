/** In-memory stand-in for the subset of `expo-file-system` the app uses. */
interface StoredFile {
  readonly content: string;
  readonly encoding: string;
}

/** Written files by URI. Tests read them and clear them between runs. */
export const writtenFiles = new Map<string, StoredFile>();

export class File {
  readonly uri: string;

  constructor(parent: Directory, name: string) {
    this.uri = `${parent.uri}/${name}`;
  }

  create(options: { overwrite?: boolean } = {}): void {
    if (writtenFiles.has(this.uri) && !options.overwrite) throw new Error("File already exists");
    writtenFiles.set(this.uri, { content: "", encoding: "utf8" });
  }

  write(content: string, options: { encoding?: string } = {}): void {
    writtenFiles.set(this.uri, { content, encoding: options.encoding ?? "utf8" });
  }
}

export class Directory {
  constructor(readonly uri: string) {}

  static async pickDirectoryAsync(): Promise<Directory> {
    return new Directory("content://chosen");
  }

  createFile(name: string, _mimeType: string | null): File {
    const file = new File(this, name);
    file.create();
    return file;
  }
}

export const Paths = { cache: new Directory("file:///cache") };
