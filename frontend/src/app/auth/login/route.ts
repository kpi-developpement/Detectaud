import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_HOURS, checkCredentials, accounts, signSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Anti-bruteforce simple : 8 essais ratés par IP sur 10 minutes
const WINDOW_MS = 10 * 60_000;
const MAX_FAILS = 8;
const fails = new Map<string, number[]>();

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

export async function POST(req: NextRequest) {
  if (accounts().length === 0) {
    return NextResponse.json(
      { error: "Aucun compte configuré : ajoutez AUTH_ADMIN_PASSWORD et AUTH_USER_PASSWORD dans .env puis redémarrez le frontend." },
      { status: 503 }
    );
  }

  const ip = clientIp(req);
  const now = Date.now();
  const recent = (fails.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) {
    const wait = Math.ceil((WINDOW_MS - (now - recent[0])) / 60_000);
    return NextResponse.json({ error: `Trop d'essais. Réessayez dans ${wait} min.` }, { status: 429 });
  }

  let username = "";
  let password = "";
  try {
    const body = await req.json();
    username = String(body?.username ?? "");
    password = String(body?.password ?? "");
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const account = await checkCredentials(username, password);
  if (!account) {
    recent.push(now);
    fails.set(ip, recent);
    return NextResponse.json({ error: "Identifiant ou mot de passe incorrect." }, { status: 401 });
  }
  fails.delete(ip);

  const exp = now + SESSION_HOURS * 3_600_000;
  const token = await signSession({ u: account.username, r: account.role, exp });
  const res = NextResponse.json({ username: account.username, role: account.role });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // L'app tourne en http://10.10.10.25 : Secure seulement derrière HTTPS
    secure: req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return res;
}
