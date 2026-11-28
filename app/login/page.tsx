import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "../actions";
import { getUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/ui";
import { Pitch } from "@/components/Pitch";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <div className="grid gap-8 md:grid-cols-2 md:items-center">
      <Pitch />
      <div className="card p-6">
        <h2 className="mb-4 text-xl font-bold">Log in</h2>
        <ActionForm action={login} className="grid gap-3">
          <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
          <input name="username" placeholder="Username" autoComplete="username" required />
          <input name="password" type="password" placeholder="Password" autoComplete="current-password" required />
          <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
        </ActionForm>
        <p className="mt-3 text-sm">
          <Link href="/forgot" className="text-brand hover:underline">Forgot password?</Link>
        </p>
        <p className="mt-4 text-sm text-muted">
          New here? <Link href="/signup" className="text-brand hover:underline">Create an account</Link>
        </p>
      </div>
    </div>
  );
}
