// Console entry (bundled to /_astro/*.js; no inline script, CSP script-src 'self').
// One static page; the view comes from the query string so no dynamic routes are prerendered:
//   /console/                    S10 agents (or ?tab=proposals)
//   /console/?chat=<agentId>     S11 chat
//   /console/?proposal=<id>      S12 review
import { renderHome } from "./home.ts";
import { renderChat } from "./chat.ts";
import { renderReview } from "./review.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function route(): void {
  const root = document.getElementById("console-root");
  if (!root) return;
  const q = new URLSearchParams(location.search);
  const chat = q.get("chat");
  const proposal = q.get("proposal");
  if (chat && ID.test(chat)) void renderChat(root, chat, q.get("draft") === "refresh" ? "refresh" : null);
  else if (proposal && ID.test(proposal)) void renderReview(root, proposal);
  else void renderHome(root, q.get("tab") === "proposals" ? "proposals" : "agents");
}

route();
