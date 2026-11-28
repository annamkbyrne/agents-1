# OWASP Top 10 for LLM Applications 2025: LLM01 and LLM06

Sources (read November 2026):
- LLM01:2025 Prompt Injection: https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- LLM06:2025 Excessive Agency: https://genai.owasp.org/llmrisk/llm062025-excessive-agency/

## LLM01 Prompt injection
- "A Prompt Injection Vulnerability occurs when user prompts alter the LLM's behavior or output in unintended ways." Injections "do not need to be human-visible/readable, as long as the content is parsed by the model."
- **Direct:** the user's own prompt changes the model's behaviour.
- **Indirect:** "when an LLM accepts input from external sources, such as websites or files." In our Agent Console, the repo files an agent reads and any pasted text are indirect-injection channels.

Mitigations (OWASP's list):
1. **Constrain model behavior:** a specific role, capabilities and limits in the system prompt; "instruct the model to ignore attempts to modify core instructions."
2. **Define and validate expected output formats:** "use deterministic code to validate adherence." → `propose_change` input is schema-validated, then path-allow-listed.
3. **Input and output filtering:** scan for non-allowed content → reject secret-looking strings, flag `<script>` and new external URLs in diffs.
4. **Privilege control and least privilege:** "Provide the application with its own API tokens … and handle these functions in code rather than providing them to the model." → the model never sees the GitHub token; only the approve function uses it.
5. **Require human approval for high-risk actions:** "human-in-the-loop controls for privileged operations." → the owner's Approve click.
6. **Segregate and identify external content:** wrap file contents and pasted text in clearly labelled blocks and tell the model they're data.
7. **Adversarial testing:** "treating the model as an untrusted user to test the effectiveness of trust boundaries."

## LLM06 Excessive agency
Root causes: "excessive functionality; excessive permissions; excessive autonomy."

Mitigations:
- **Minimize extensions:** offer only `propose_change` (and read-only `read_file`/`list_files` if needed). No URL fetch, no shell.
- **Minimize extension functionality:** read tools only read; the propose tool only stores.
- **Avoid open-ended extensions:** "use extensions with more granular functionality" (a specific file-writing extension instead of a shell).
- **Minimize extension permissions:** fine-grained token, one repo, Contents only.
- **Execute in user's context:** only the authenticated owner session can approve.
- **Require user approval:** "require a human to approve high-impact actions before they are taken."
- **Complete mediation:** "Implement authorization in downstream systems rather than relying on an LLM to decide if an action is allowed." → allow-list re-checked in the approve function, CAS on status, `force: false` on the ref update.
- **Sanitise inputs and outputs:** follow OWASP ASVS; SAST/DAST in the pipeline.
