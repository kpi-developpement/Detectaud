/**
 * Session de connexion : deux comptes définis dans .env (admin + utilisateur).
 * Le cookie est un jeton signé HMAC-SHA256 (Web Crypto), vérifié par le proxy
 * pour chaque page et chaque appel /api. Aucune donnée en base.
 */
export type Role = "admin" | "user";

export interface Session {
  u: string;
  r: Role;
  exp: number;
}

export const SESSION_COOKIE = "detectaud_session";
export const SESSION_HOURS = Number(process.env.AUTH_SESSION_HOURS || 12);

interface Account {
  username: string;
  password: string;
  role: Role;
}

export function accounts(): Account[] {
  const list: Account[] = [];
  const admin = process.env.AUTH_ADMIN_PASSWORD;
  const user = process.env.AUTH_USER_PASSWORD;
  if (admin) list.push({ username: process.env.AUTH_ADMIN_USER || "admin", password: admin, role: "admin" });
  if (user) list.push({ username: process.env.AUTH_USER_USER || "auditeur", password: user, role: "user" });
  return list;
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

let keyPromise: Promise<CryptoKey> | null = null;

function key(): Promise<CryptoKey> {
  if (!keyPromise) {
    // Sans AUTH_SECRET, la clé dérive des mots de passe : changer un mot de passe déconnecte tout le monde.
    const secret = process.env.AUTH_SECRET || "detectaud:" + accounts().map((a) => `${a.username}:${a.password}`).join("|");
    keyPromise = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return keyPromise;
}

export async function signSession(s: Session): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(s)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function verifySession(token: string | undefined | null): Promise<Session | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  try {
    const sig = fromB64url(token.slice(dot + 1));
    const ok = await crypto.subtle.verify("HMAC", await key(), sig as BufferSource, enc.encode(body) as BufferSource);
    if (!ok) return null;
    const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
    if (!s || typeof s.exp !== "number" || s.exp < Date.now()) return null;
    if (s.r !== "admin" && s.r !== "user") return null;
    // Compte supprimé ou renommé dans .env : la session n'est plus valable
    if (!accounts().some((a) => a.username === s.u && a.role === s.r)) return null;
    return s;
  } catch {
    return null;
  }
}

/** Comparaison en temps constant (évite de deviner un mot de passe au chronomètre). */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function checkCredentials(username: string, password: string): Promise<Account | null> {
  let found: Account | null = null;
  for (const a of accounts()) {
    const userOk = await sameSecret(a.username.toLowerCase(), username.trim().toLowerCase());
    const passOk = await sameSecret(a.password, password);
    if (userOk && passOk) found = a;
  }
  return found;
}

/**
 * Réservé à l'admin : la liste des mots-clés (lecture comprise) et la ré-évaluation de l'historique.
 * L'utilisateur voit seulement les mots détectés dans chaque appel.
 */
export function isAdminOnly(pathname: string, method: string): boolean {
  if (pathname === "/api/keywords" || pathname.startsWith("/api/keywords/")) return true;
  return pathname.startsWith("/api/recordings/re-evaluate") && method !== "GET" && method !== "HEAD";
}
