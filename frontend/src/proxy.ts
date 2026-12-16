import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isAdminOnly, verifySession } from "@/lib/auth";

/** Toute l'application exige une session, sauf la page de connexion et ses routes. */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const isApi = pathname.startsWith("/api/");

  if (pathname === "/login") {
    return session ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  }

  if (!session) {
    if (isApi) return NextResponse.json({ error: "Session expirée : reconnectez-vous." }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if (isApi && session.r !== "admin" && isAdminOnly(pathname, req.method)) {
    return NextResponse.json({ error: "Réservé à l'administrateur : la liste des mots-clés est visible seulement par l'admin." }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  // Pas de contrôle sur les fichiers statiques ni sur /auth/* (connexion, déconnexion)
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/|auth/).*)"],
};
