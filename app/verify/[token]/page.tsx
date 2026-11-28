import Link from "next/link";
import { verifyEmailToken } from "@/lib/auth";

export const metadata = { referrer: "no-referrer" };

const MESSAGES = {
  verified: { title: "Email confirmed ✅", body: "You’re set. If you ever forget your password, you can reset it from the login page." },
  invalid: { title: "This link doesn’t work anymore", body: "Confirmation links work for 24 hours and only once. Send a new one from your profile settings." },
  changed: { title: "This link is for an old email", body: "The email on your account changed after this link was sent. Use the newest link, or send one from your profile settings." },
  taken: { title: "That email is already in use", body: "Another account already confirmed this email. Add a different one in your profile settings." },
};

export default async function VerifyEmailPage({ params }: PageProps<"/verify/[token]">) {
  const { token } = await params;
  const m = MESSAGES[await verifyEmailToken(token)];
  return (
    <div className="mx-auto grid max-w-md gap-4">
      <div className="card grid gap-3 p-6">
        <h1 className="text-xl font-bold">{m.title}</h1>
        <p className="text-sm text-muted">{m.body}</p>
        <div className="flex gap-2">
          <Link href="/" className="btn">Go to the feed</Link>
          <Link href="/settings/profile" className="btn-ghost">Profile settings</Link>
        </div>
      </div>
    </div>
  );
}
