"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/actions";

const PendingContext = createContext(false);

export function SubmitButton({
  children,
  className = "btn",
  pendingText,
}: {
  children: React.ReactNode;
  className?: string;
  pendingText?: string;
}) {
  const status = useFormStatus();
  const ctxPending = useContext(PendingContext);
  const pending = status.pending || ctxPending;
  return (
    <button className={className} disabled={pending}>
      {pending ? (pendingText ?? "…") : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p className="text-sm text-loss">{state.error}</p>;
  if (state.ok) return <p className="text-sm text-win">{state.ok}</p>;
  return null;
}

/**
 * A form bound to a server action that returns FormState. Submits through
 * onSubmit so a validation error keeps what the user typed (React resets forms
 * after `action=` submissions); clears itself only on success when resetOnOk.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnOk = false,
  closeDialogOnOk = false,
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode;
  className?: string;
  resetOnOk?: boolean;
  /** Inside a <dialog>: close it once the action succeeds. */
  closeDialogOnOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state?.ok) ref.current?.reset();
    if (closeDialogOnOk && state?.ok) ref.current?.closest("dialog")?.close();
  }, [state, resetOnOk, closeDialogOnOk]);
  return (
    <PendingContext value={pending}>
      <form
        ref={ref}
        className={className}
        // `action` makes the form POST to the server even before the page's
        // JavaScript loads; once it has, onSubmit takes over.
        action={formAction}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget);
          startTransition(() => formAction(fd));
        }}
      >
        {children}
        <FormMessage state={state} />
      </form>
    </PendingContext>
  );
}

/** Renders a timestamp. Pass `now` (from the server render) for "5m ago"-style output. */
export function FilePicker({ name, accept, label }: { name: string; accept: string; label: string }) {
  const [file, setFile] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.form;
    const clear = () => setFile(null);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  return (
    <label className="btn-ghost cursor-pointer truncate">
      <input
        ref={ref}
        type="file"
        name={name}
        accept={accept}
        className="sr-only"
        onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)}
      />
      {file ? `📎 ${file}` : label}
    </label>
  );
}

export function LocalTime({ t, now }: { t: number; now?: number }) {
  const d = new Date(t);
  let text: string;
  if (now !== undefined) {
    const s = Math.round((now - t) / 1000);
    text =
      s < 60 ? "just now"
      : s < 3600 ? `${Math.floor(s / 60)}m`
      : s < 86400 ? `${Math.floor(s / 3600)}h`
      : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } else {
    text = d.toLocaleString(undefined, {
      weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
  }
  return <time suppressHydrationWarning dateTime={d.toISOString()}>{text}</time>;
}
