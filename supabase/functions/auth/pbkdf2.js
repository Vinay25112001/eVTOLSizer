/* =====================================================================
   CHECKING A PASSWORD HASHED BEFORE CHG-134, ON THE SERVER
   =====================================================================
   Accounts made before CHG-134 keep their password as
       pbkdf2$<iterations>$<salt-b64>$<hash-b64>
   written by src/lib/password.js (PBKDF2-SHA256, 32-byte key). The auth
   function checks such a hash once, at the account's next sign-in, and
   then moves the password into Supabase Auth. This is the same derivation
   as src/lib/password.js; validation/auth-function.mjs hashes with that
   file and checks with this one, so the two cannot drift apart.

   Only the pbkdf2 form is accepted. The older reversible base64 form is
   refused: none is left on the live project, and accepting it would let
   anyone who once read the table sign in.
   ===================================================================== */

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const MAX_ITERATIONS = 2_000_000;   // a stored count above this is refused, not run

export async function verifyPbkdf2(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return false;
  let salt, want;
  try { salt = unb64(parts[2]); want = parts[3]; unb64(want); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  const got = b64(bits);
  if (got.length !== want.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return d === 0;
}
