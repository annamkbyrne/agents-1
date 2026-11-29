// Pure copy and parsing for the download button (no DOM), so it is unit-testable.
export function downloadMessage(status: number, online: boolean): { text: string; signIn: boolean } {
  if (!online) return { text: "You're offline. Connect to download.", signIn: false };
  if (status === 401) return { text: "Your session ended. Sign in to carry on where you were.", signIn: true };
  if (status === 404) return { text: "This download is no longer available.", signIn: false };
  return { text: "The download didn't finish. Try again.", signIn: false };
}

export function filenameFrom(disposition: string | null, fallback: string): string {
  const m = disposition ? /filename="?([A-Za-z0-9._-]{1,120})"?/.exec(disposition) : null;
  return m ? m[1]! : fallback;
}
