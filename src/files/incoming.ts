/**
 * Files another Android app handed us. `view`: "Open with" (show it) rather than "Share".
 * `shortcut`: a launcher shortcut (long-press on the app icon) that was tapped.
 */
export type Incoming = { uris: string[]; view: boolean; shortcut?: "open" | "last" | "convert"; /** The note whose reminder was tapped. */ note?: string };

/**
 * Takes the files waiting in the Android plugin and passes them on. A failed take (the plugin not
 * ready yet at launch) is retried, since the file stays queued natively until a take succeeds.
 */
export function incomingTaker(
  take: () => Promise<Incoming>,
  onFiles: (got: Incoming) => void,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  tries = 6,
): () => Promise<void> {
  return async () => {
    for (let i = 0; i < tries; i++) {
      let got: Incoming;
      try {
        got = await take();
      } catch {
        await wait(150 * (i + 1));
        continue;
      }
      if (got.uris.length || got.shortcut || got.note) onFiles(got);
      return;
    }
  };
}
