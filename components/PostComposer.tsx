import { createPost } from "@/app/actions";
import { MAX_POST_PHOTOS } from "@/lib/posts";
import { ActionForm, SubmitButton } from "./ui";
import { PhotoPicker } from "./PhotoPicker";

/**
 * "Post a win" form. Pass `teamId` to post into one team (team page), or
 * `teams` to let the user pick where it goes (main feed).
 */
export function PostComposer({
  teamId,
  teams = [],
  title = "Post a win 🏆",
  inDialog = false,
}: {
  teamId?: number;
  teams?: { id: number; slug: string }[];
  title?: string;
  /** Rendered inside the new-post popup: no card, no heading, closes after posting. */
  inDialog?: boolean;
}) {
  return (
    <div className={inDialog ? "" : "card p-4"}>
      {!inDialog && <h2 className="mb-3 font-bold">{title}</h2>}
      <ActionForm action={createPost} className="grid gap-3" resetOnOk closeDialogOnOk={inDialog}>
        <textarea name="body" rows={inDialog ? 4 : 3} autoFocus={inDialog} placeholder="What hit? Tell the story…" required maxLength={1000} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input name="pick" placeholder="Pick (e.g. Lions -3.5)" className="col-span-2" />
          <input name="odds" placeholder="Odds (+250)" />
          <input name="stake" placeholder="Risked" inputMode="decimal" />
          <input name="payout" placeholder="Paid out" inputMode="decimal" className="col-span-2 sm:col-span-4" />
        </div>
        {teamId !== undefined && <input type="hidden" name="team_id" value={teamId} />}
        <PhotoPicker max={MAX_POST_PHOTOS} />
        <div className="flex flex-wrap items-center gap-2">
          {teamId === undefined && teams.length > 0 && (
            <select name="team_id" defaultValue="" className="max-w-44" aria-label="Post to">
              <option value="">Post to: everyone</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>Post to: t/{t.slug}</option>
              ))}
            </select>
          )}
          <span className="ml-auto">
            <SubmitButton pendingText="Posting…">Post</SubmitButton>
          </span>
        </div>
      </ActionForm>
    </div>
  );
}
