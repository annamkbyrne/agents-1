// Fake secrets for every test run (threat-model section 5). Never real values.
// The scrypt hashes are produced lazily by the real auth module in function tests; here we keep
// the plaintext test credentials and the fake secret strings that must never leak.
export const FAKE_ANTHROPIC_API_KEY = "sk-ant-test-FAKE-0001";
export const FAKE_GITHUB_TOKEN = "github_pat_FAKE_0002";
export const FAKE_SESSION_SECRET = "fake-session-secret-0003-at-least-32-chars";
export const TEST_OWNER_PASSWORD = "owner-test-password";
export const TEST_CLIENT_ID = "acme";
export const TEST_CLIENT_CODE = "acme-ABCDEFGHIJKLMNOPQRST";
export const TEST_ORIGIN = "https://solo-journal.test";

/** Every value that must never appear in a response, header, log line or dist/ file. */
export const FAKE_SECRET_VALUES: readonly string[] = [
  FAKE_ANTHROPIC_API_KEY,
  FAKE_GITHUB_TOKEN,
  FAKE_SESSION_SECRET,
];

/** Substrings that must never appear either, whatever the value. */
export const SECRET_PATTERNS: readonly RegExp[] = [
  /sk-ant-/,
  /github_pat_/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /scrypt\$/,
  /api\.netlify\.com\/build_hooks\//,
];

export interface FakeEnvOverrides {
  OWNER_PASSWORD_HASH?: string;
  CLIENT_ACCESS_CODES_HASH?: Record<string, string>;
  [k: string]: unknown;
}

/** Source object for readEnv(source). Pass real hashes from hashSecret() when a test logs in. */
export function fakeEnvSource(over: FakeEnvOverrides = {}): Record<string, string | undefined> {
  const { CLIENT_ACCESS_CODES_HASH, ...rest } = over;
  return {
    ANTHROPIC_API_KEY: FAKE_ANTHROPIC_API_KEY,
    GITHUB_TOKEN: FAKE_GITHUB_TOKEN,
    GITHUB_REPO: "example-owner/example-repo",
    GITHUB_BRANCH: "main",
    SESSION_SECRET: FAKE_SESSION_SECRET,
    OWNER_PASSWORD_HASH: "scrypt$16384$8$5$placeholder$placeholder",
    CLIENT_ACCESS_CODES_HASH: JSON.stringify(CLIENT_ACCESS_CODES_HASH ?? { [TEST_CLIENT_ID]: "scrypt$16384$8$5$placeholder$placeholder" }),
    AGENT_DAILY_TOKEN_BUDGET: "200000",
    SITE_URL: TEST_ORIGIN,
    ...(rest as Record<string, string | undefined>),
  };
}
