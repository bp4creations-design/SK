import { getUser } from "@/lib/auth";
import { unreadCount } from "@/lib/notify";

/** Unread notification count for the bell, polled by the browser. */
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ count: 0 }, { status: 401 });
  return Response.json(
    { count: await unreadCount(user.id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
