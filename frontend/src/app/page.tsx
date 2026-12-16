import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DetectaudApp from "@/components/app/DetectaudApp";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  return <DetectaudApp user={{ name: session.u, role: session.r }} />;
}
