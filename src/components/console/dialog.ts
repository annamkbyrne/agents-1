// Confirmation dialog. Port of knowledge/accessibility-specialist/examples/approve-dialog.html
// (APG Dialog (Modal) pattern): native showModal() gives role=dialog, aria-modal and an inert
// background; labelled by its title, described by its body; Cancel is first in the DOM and gets
// initial focus; Tab and Shift+Tab wrap; Escape equals Cancel; focus returns to the opener.
// While open, body carries data-overlay-open so glass bars turn solid (Sable's spec 0).
import { h, nextId } from "./dom.ts";

export function confirmDialog(opts: { title: string; body: string; confirm: string; opener: HTMLElement; danger?: boolean }): Promise<boolean> {
  const titleId = nextId("dlg-title"), descId = nextId("dlg-desc");
  const cancel = h("button", { type: "button", class: "btn btn--secondary" }, "Cancel");
  const confirm = h("button", { type: "button", class: opts.danger ? "btn btn--danger" : "btn btn--primary" }, opts.confirm);
  const dialog = h("dialog", { class: "c-dialog", "aria-labelledby": titleId, "aria-describedby": descId },
    h("h2", { id: titleId, class: "c-dialog__title" }, opts.title),
    h("p", { id: descId }, opts.body),
    h("div", { class: "c-dialog__actions" }, cancel, confirm),
  );
  document.body.append(dialog);

  return new Promise<boolean>((resolve) => {
    cancel.addEventListener("click", () => dialog.close("cancel"));
    confirm.addEventListener("click", () => dialog.close("confirm"));
    dialog.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const items = [cancel, confirm];
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[1].focus(); }
      else if (!e.shiftKey && document.activeElement === items[1]) { e.preventDefault(); items[0].focus(); }
    });
    // Escape fires "cancel" natively; returnValue stays "" so it counts as Cancel.
    dialog.addEventListener("close", () => {
      document.body.removeAttribute("data-overlay-open");
      const ok = dialog.returnValue === "confirm";
      dialog.remove();
      opts.opener.focus();
      resolve(ok);
    }, { once: true });
    document.body.setAttribute("data-overlay-open", "");
    dialog.showModal();
    cancel.focus(); // initial focus on the least destructive action
  });
}

export type PasswordSubmit = { close: true } | { close: false; error: string };

/**
 * Confirmation with a password step-up (Ward H2), same APG modal behaviour as confirmDialog:
 * labelled and described, Tab and Shift+Tab wrap inside, Escape equals Cancel, focus returns to the
 * opener. Initial focus goes to the password field (the first focusable element; typing in it can't
 * publish anything). The field uses autocomplete="current-password" and allows paste (WCAG 3.3.8).
 * Publish runs `onSubmit` with the dialog still open: a wrong password shows its error in the
 * dialog, marks the field invalid and puts focus back in it. Resolves true when closed after a
 * submit, false on Cancel or Escape.
 */
export function passwordConfirmDialog(opts: {
  title: string; body: string; label: string; confirm: string; busyLabel: string; opener: HTMLElement;
  onSubmit: (password: string) => Promise<PasswordSubmit>;
}): Promise<boolean> {
  const titleId = nextId("dlg-title"), descId = nextId("dlg-desc"), fieldId = nextId("dlg-pw"), errId = nextId("dlg-pw-err");
  const input = h("input", {
    type: "password", id: fieldId, name: "password", class: "c-input", autocomplete: "current-password",
    required: true, spellcheck: "false", autocapitalize: "off", "aria-describedby": errId,
  });
  const error = h("p", { id: errId, class: "c-field-error", role: "alert" });
  const cancel = h("button", { type: "button", class: "btn btn--secondary" }, "Cancel");
  const confirm = h("button", { type: "submit", class: "btn btn--primary" }, opts.confirm);
  const form = h("form", { novalidate: true },
    h("h2", { id: titleId, class: "c-dialog__title" }, opts.title),
    h("p", { id: descId }, opts.body),
    h("div", { class: "c-dialog__field" }, h("label", { for: fieldId, class: "c-label" }, opts.label), input, error),
    h("div", { class: "c-dialog__actions" }, cancel, confirm),
  );
  const dialog = h("dialog", { class: "c-dialog", "aria-labelledby": titleId, "aria-describedby": descId }, form);
  document.body.append(dialog);

  let busy = false;
  const setBusy = (on: boolean) => {
    busy = on;
    confirm.textContent = on ? opts.busyLabel : opts.confirm;
    confirm.setAttribute("aria-disabled", String(on));
    cancel.setAttribute("aria-disabled", String(on));
    form.setAttribute("aria-busy", String(on));
  };
  const showError = (text: string) => {
    error.textContent = text;
    input.setAttribute("aria-invalid", "true");
    input.focus();
    input.select();
  };

  return new Promise<boolean>((resolve) => {
    cancel.addEventListener("click", () => { if (!busy) dialog.close("cancel"); });
    // Escape fires "cancel"; while publishing, the outcome is pending, so stay open.
    dialog.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const password = input.value;
      if (!password) { showError("Enter your password to publish. Nothing was published."); return; }
      setBusy(true);
      let out: PasswordSubmit;
      try { out = await opts.onSubmit(password); } catch { out = { close: true }; }
      setBusy(false);
      if (out.close) { dialog.close("confirm"); return; }
      showError(out.error);
    });
    dialog.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const items = [input, cancel, confirm];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    dialog.addEventListener("close", () => {
      document.body.removeAttribute("data-overlay-open");
      const ok = dialog.returnValue === "confirm";
      input.value = ""; // don't leave the password in the DOM
      dialog.remove();
      opts.opener.focus();
      resolve(ok);
    }, { once: true });
    document.body.setAttribute("data-overlay-open", "");
    dialog.showModal();
    input.focus();
  });
}
