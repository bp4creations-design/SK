import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listNotifications, markAllRead, type NotificationType } from "@/lib/notify";
import { requestNow } from "@/lib/week";
import { Avatar } from "@/components/PostCard";
import { LocalTime } from "@/components/ui";

const ICON: Partial<Record<NotificationType, string>> = {
  follow: "👤",
  like: "🔥",
  repost: "↻",
  comment: "💬",
  challenge_offer: "🥊",
  challenge_open: "🥊",
  challenge_accepted: "🔒",
  challenge_declined: "🙅",
  challenge_cancelled: "🚫",
  challenge_void: "⚠️",
  challenge_expired: "⌛",
  challenge_result: "🏆",
  bet_result: "🎟️",
  rivalry_join: "⚔️",
  rivalry_season: "📅",
  rivalry_result: "🏆",
  rivalry_request: "🙋",
  rivalry_member: "⚔️",
  comment_like: "🔥",
  team_role: "🛡️",
};

export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await listNotifications(user.id);
  // Seeing the list counts as reading it; unread ones stay highlighted on this visit.
  await markAllRead(user.id);
  const now = requestNow();

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <h1 className="text-2xl font-bold">Notifications</h1>
      {items.length === 0 ? (
        <p className="card p-6 text-center text-muted">
          Nothing yet. New followers, challenges, results and replies will show up here.
        </p>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {items.map((n) => {
            // System notices (no actor) start with their own emoji, e.g. "🏆 You beat…"; use it as the icon.
            const lead = n.actor_name ? null : n.text.match(/^(\p{Extended_Pictographic}️?)\s*/u);
            const icon = lead?.[1] ?? ICON[n.type] ?? "🔔";
            const text = lead ? n.text.slice(lead[0].length) : n.text;
            const body = (
              <>
                <div className="relative shrink-0">
                  {n.actor_name ? (
                    <Avatar name={n.actor_name} src={n.actor_avatar} />
                  ) : (
                    <div className="grid size-9 place-items-center rounded-full bg-card-2 text-lg">{icon}</div>
                  )}
                  {n.actor_name && (
                    <span className="absolute -bottom-1 -right-1 text-sm" aria-hidden>{icon}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="break-words">
                    {n.actor_name && <b>{n.actor_name} </b>}
                    {text}
                  </p>
                  <p className="mt-0.5 text-xs text-muted"><LocalTime t={n.created_at} now={now} /></p>
                </div>
                {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-label="New" />}
              </>
            );
            const cls = `flex items-start gap-3 px-4 py-3 ${n.read_at ? "" : "bg-brand/5"}`;
            return (
              <li key={n.id}>
                {n.link ? (
                  <Link href={n.link} className={`${cls} hover:bg-card-2`}>{body}</Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
