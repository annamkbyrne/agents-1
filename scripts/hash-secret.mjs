// Owner CLI. Makes scrypt hashes for OWNER_PASSWORD_HASH and CLIENT_ACCESS_CODES_HASH.
//   printf '%s' 'the owner password' | node scripts/hash-secret.mjs        -> prints the hash
//   node scripts/hash-secret.mjs --client acme                              -> makes a new access code,
//        prints the code once (give it to the client) and the JSON entry to merge into CLIENT_ACCESS_CODES_HASH
// The secret is read from stdin, never from an argument (arguments show up in shell history and `ps`).
// Same parameters as netlify/functions/_lib/auth.ts (scrypt N=2^14, r=8, p=5, NFKC); a unit test checks they interoperate.
// Params: OWASP Password Storage Cheat Sheet. Decision: docs/decisions/0002-client-access-codes.md.
import { scrypt as scryptCb, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const scrypt = promisify(scryptCb);
const PARAMS = { N: 2 ** 14, r: 8, p: 5 };
const KEYLEN = 32;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export async function hashSecret(plain) {
  const salt = randomBytes(16);
  const hash = await scrypt(plain.normalize("NFKC"), salt, KEYLEN, { ...PARAMS, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

/** 20 base32 characters = 100 bits from the CSPRNG (32 divides 256, so there is no modulo bias). */
export function generateSecret(length = 20) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => BASE32[b % 32]).join("");
}

export function makeClientCode(clientId) {
  if (!/^[a-z0-9-]{2,32}$/.test(clientId ?? "")) throw new Error("clientId must match ^[a-z0-9-]{2,32}$");
  return `${clientId}.${generateSecret()}`;
}

async function readStdin() {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  return input.replace(/\r?\n$/, "");
}

async function main(argv) {
  const i = argv.indexOf("--client");
  if (i !== -1) {
    const code = makeClientCode(argv[i + 1]);
    const id = argv[i + 1];
    console.error("Give this access code to the client. It is shown once and is not stored anywhere:");
    console.error(`  ${code}`);
    console.error("Merge this entry into the CLIENT_ACCESS_CODES_HASH JSON in the Netlify UI (scope Functions, secret), then redeploy:");
    console.log(JSON.stringify({ [id]: await hashSecret(code) }));
    return;
  }
  const plain = await readStdin();
  if (plain.length < 12) { console.error("Refusing: that is shorter than 12 characters."); process.exitCode = 1; return; }
  console.log(await hashSecret(plain));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
