import Link from "next/link";
import { peekAuthToken } from "@/lib/auth";
import { one } from "@/lib/db";
import { resetPassword } from "../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";

export const metadata = { referrer: "no-referrer" };

export default async function ResetPasswordPage({ params }: PageProps<"/reset/[token]">) {
  const { token } = await params;
  const t = await peekAuthToken(token, "reset");
  const user = t ? await one<{ username: string }>("SELECT username FROM users WHERE id = ?", t.user_id) : undefined;
  return (
    <div className="mx-auto grid max-w-md gap-4">
      <div className="card p-6">
        {!user ? (
          <>
            <h1 className="mb-2 text-xl font-bold">This link doesn’t work anymore</h1>
            <p className="mb-4 text-sm text-muted">
              Reset links work for 1 hour and only once, and a newer link replaces older ones.
            </p>
            <Link href="/forgot" className="btn">Get a new link</Link>
          </>
        ) : (
          <>
            <h1 className="mb-2 text-xl font-bold">Pick a new password</h1>
            <p className="mb-4 text-sm text-muted">
              For <b className="text-foreground">@{user.username}</b>. You’ll be logged out on every other device.
            </p>
            <ActionForm action={resetPassword} className="grid gap-3">
              <input type="hidden" name="token" value={token} />
              <input type="text" name="username" value={user.username} autoComplete="username" readOnly hidden />
              <input name="password" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" required minLength={8} />
              <input name="confirm" type="password" placeholder="Type it again" autoComplete="new-password" required minLength={8} />
              <SubmitButton pendingText="Saving…">Save new password</SubmitButton>
            </ActionForm>
          </>
        )}
      </div>
    </div>
  );
}
