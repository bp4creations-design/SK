import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { requestPasswordReset } from "../actions";
import { ActionForm, SubmitButton } from "@/components/ui";

export default async function ForgotPasswordPage() {
  if (await getUser()) redirect("/settings/profile");
  return (
    <div className="mx-auto grid max-w-md gap-4">
      <div className="card p-6">
        <h1 className="mb-2 text-xl font-bold">Forgot your password?</h1>
        <p className="mb-4 text-sm text-muted">
          Enter your username or email. If your account has a confirmed email, we’ll send a link to pick a new password.
        </p>
        <ActionForm action={requestPasswordReset} className="grid gap-3">
          <input name="who" placeholder="Username or email" autoComplete="username" required maxLength={254} />
          <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
        </ActionForm>
        <p className="mt-4 text-sm text-muted">
          Remembered it? <Link href="/login" className="text-brand hover:underline">Log in</Link>
        </p>
      </div>
    </div>
  );
}
