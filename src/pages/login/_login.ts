// Login form behaviour for /login and /login/owner. Imports only from the login folder (threat model R10).
import { safeNext } from "./_next.ts";

const ROLE_HINT_KEY = "sj-role-hint"; // UI hint for the Console tab only; the gate decides access

const form = document.getElementById("login-form") as HTMLFormElement | null;
if (form) {
  const role = form.dataset.role === "owner" ? "owner" : "client";
  const input = document.getElementById("secret") as HTMLInputElement;
  const submit = document.getElementById("submit") as HTMLButtonElement;
  const fieldError = document.getElementById("field-error") as HTMLElement;
  const alertBox = document.getElementById("login-alert") as HTMLElement;
  const toggle = document.getElementById("show") as HTMLButtonElement;
  const notice = document.getElementById("notice") as HTMLElement;
  const params = new URLSearchParams(location.search);
  const next = safeNext(params.get("next"), location.origin, role);
  const idle = submit.textContent ?? "Sign in";
  let retryTimer: number | undefined;

  const ownerLink = document.getElementById("other-link") as HTMLAnchorElement | null;
  if (ownerLink && params.get("next")) ownerLink.href += `?next=${encodeURIComponent(next)}`;

  if (params.get("signedout")) {
    notice.hidden = false;
    notice.textContent = "You've signed out.";
  } else if (params.get("expired")) {
    notice.hidden = false;
    notice.textContent = "You've been signed out. Sign in to continue.";
  }

  // A valid session (for example after an email link, where SameSite=Strict cookies were not sent
  // to the gate) goes straight on. The owner page needs an owner session.
  fetch("/api/session", { credentials: "same-origin", cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) return;
      const body = (await r.json()) as { role?: string };
      if (role === "client" || body.role === "owner") location.replace(next);
    })
    .catch(() => undefined);

  const setError = (msg: string) => {
    fieldError.textContent = msg;
    fieldError.hidden = !msg;
    input.setAttribute("aria-invalid", msg ? "true" : "false");
  };
  const setAlert = (msg: string) => {
    alertBox.textContent = "";
    window.setTimeout(() => (alertBox.textContent = msg), 50);
  };
  const busy = (on: boolean) => {
    submit.setAttribute("aria-disabled", on ? "true" : "false");
    submit.textContent = on ? "Checking…" : idle;
  };

  toggle.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.getAttribute("aria-disabled") === "true") return;
    setError("");
    setAlert("");
    const value = input.value.trim();
    if (!value) {
      setError(role === "owner" ? "Enter your password." : "Enter your access code.");
      input.focus();
      return;
    }
    if (!navigator.onLine) {
      setAlert("You're offline. Connect to sign in.");
      return;
    }
    busy(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(role === "owner" ? { role, password: value } : { role, code: value }),
      });
      if (res.ok) {
        try {
          if (role === "owner") localStorage.setItem(ROLE_HINT_KEY, "owner");
          else localStorage.removeItem(ROLE_HINT_KEY);
        } catch { /* hint is optional */ }
        location.assign(next);
        return;
      }
      let code = "";
      try {
        code = ((await res.json()) as { error?: { code?: string } }).error?.code ?? "";
      } catch { /* non-JSON error */ }
      if (res.status === 401) {
        setError(role === "owner" ? "That password didn't work. Try again." : "That code didn't work. Check it and try again.");
        input.focus();
        input.select();
      } else if (res.status === 429 && code === "locked") {
        setAlert("Sign-in is paused for 15 minutes after several tries. Try again later, or contact your Solo Journal host.");
        input.disabled = true;
        submit.setAttribute("aria-disabled", "true");
        return;
      } else if (res.status === 429) {
        setAlert("Too many tries. Wait a minute, then try again.");
        const wait = Math.min(Math.max(Number(res.headers.get("retry-after")) || 60, 1), 900);
        submit.setAttribute("aria-disabled", "true");
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => busy(false), wait * 1000);
        return;
      } else {
        setAlert("Something went wrong on our side. Nothing was lost. Try again in a minute.");
      }
    } catch {
      setAlert(navigator.onLine ? "Something went wrong on our side. Nothing was lost. Try again in a minute." : "You're offline. Connect to sign in.");
    }
    busy(false);
  });
}
