export function museBearer(request: Request) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") || "")?.[1] || "";
}

export async function museKeyMatches(token: string, fingerprint?: string, expires?: string, now = Date.now()) {
  if (!token || !fingerprint || !/^[a-f0-9]{64}$/.test(fingerprint) || !expires || !(Date.parse(expires) > now)) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  let diff = 0;
  for (let i = 0; i < digest.length; i++) diff |= digest[i] ^ parseInt(fingerprint.slice(2 * i, 2 * i + 2), 16);
  return diff === 0;
}
