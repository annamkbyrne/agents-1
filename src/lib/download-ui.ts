// Download button states from docs/design/v1-flows.md S6 and
// knowledge/ux-designer-apple-hig/examples/states-download-button.md.
// The link still works without JavaScript; this fetches the file so a 401 or error never shows raw JSON.
import { announce, raiseAlert } from "./shell.ts";
import { downloadMessage, filenameFrom } from "./download-text.ts";

export function initDownloadButton(): void {
  const btn = document.getElementById("download-btn") as HTMLAnchorElement | null;
  const error = document.getElementById("download-error");
  const signIn = document.getElementById("download-signin") as HTMLAnchorElement | null;
  if (!btn || !error) return;
  const idle = btn.textContent?.trim() ?? "Download";
  const slug = btn.dataset.slug ?? "download";
  let busy = false;

  const setLabel = (text: string) => (btn.textContent = text);
  const fail = (status: number) => {
    const { text, signIn: needsSignIn } = downloadMessage(status, navigator.onLine);
    error.hidden = false;
    error.textContent = text;
    if (signIn) {
      signIn.hidden = !needsSignIn;
      signIn.href = `/login/?expired=1&next=${encodeURIComponent(location.pathname)}`;
    }
    raiseAlert(text);
  };

  btn.addEventListener("click", async (event) => {
    event.preventDefault();
    if (busy) return;
    error.hidden = true;
    if (signIn) signIn.hidden = true;
    busy = true;
    btn.setAttribute("aria-disabled", "true");
    setLabel("Downloading…");
    announce("Downloading");
    try {
      const res = await fetch(btn.href, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) {
        fail(res.status);
        setLabel(idle);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenameFrom(res.headers.get("content-disposition"), slug);
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setLabel("Downloaded");
      announce("Downloaded");
      window.setTimeout(() => setLabel(idle), 2000);
    } catch {
      fail(0);
      setLabel(idle);
    } finally {
      busy = false;
      btn.setAttribute("aria-disabled", "false");
    }
  });
}
