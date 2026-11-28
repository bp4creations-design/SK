import Link from "next/link";
import { redirect } from "next/navigation";
import { signup } from "../actions";
import { getUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/ui";
import { Pitch } from "@/components/Pitch";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <div className="grid gap-8 md:grid-cols-2 md:items-center">
      <Pitch />
      <div className="card p-6">
        <h2 className="mb-4 text-xl font-bold">Create your account</h2>
        <ActionForm action={signup} className="grid gap-3">
          <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
          <input name="username" placeholder="Username (letters, numbers, _)" autoComplete="username" required />
          <input name="email" type="email" placeholder="Email (for password resets)" autoComplete="email" required maxLength={254} />
          <input name="display_name" placeholder="Display name" maxLength={40} />
          <input name="password" type="password" placeholder="Password (8+ characters)" autoComplete="new-password" required minLength={8} />
          <SubmitButton pendingText="Creating…">Sign up</SubmitButton>
        </ActionForm>
        <p className="mt-4 text-sm text-muted">
          Already have an account? <Link href="/login" className="text-brand hover:underline">Log in</Link>
        </p>
      </div>
    </div>
  );
}
