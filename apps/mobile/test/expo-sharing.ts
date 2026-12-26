/** Expo Sharing on a device that can share files; tests spy on it to change that. */
export async function isAvailableAsync(): Promise<boolean> {
  return true;
}

export async function shareAsync(_url: string, _options?: { mimeType?: string }): Promise<void> {}
