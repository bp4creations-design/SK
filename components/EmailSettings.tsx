import { updateEmail } from "@/app/actions";
import { ActionForm, SubmitButton } from "./ui";

/** Email card on the profile settings page: add, change, or resend the confirmation link. */
export function EmailSettings({ email, verified }: { email: string | null; verified: boolean }) {
  return (
    <div className="card grid gap-3 p-5">
      <div>
        <h2 className="font-bold">Email</h2>
        <p className="text-sm text-muted">
          {!email
            ? "Add an email so you can reset your password if you forget it."
            : verified
              ? <>✅ <b className="text-foreground">{email}</b> is confirmed. Password reset links go here.</>
              : <>⚠️ <b className="text-foreground">{email}</b> isn’t confirmed yet. Open the link we sent, or send a new one. Password resets only work once it’s confirmed.</>}
        </p>
      </div>
      <ActionForm action={updateEmail} className="grid gap-2">
        <input name="email" type="email" defaultValue={email ?? ""} placeholder="you@example.com" autoComplete="email" required maxLength={254} />
        <SubmitButton pendingText="Sending…">
          {!email ? "Add email" : verified ? "Change email" : "Send confirmation link"}
        </SubmitButton>
      </ActionForm>
    </div>
  );
}
