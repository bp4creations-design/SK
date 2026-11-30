import Link from "next/link";

/** A person's name that opens their profile. */
export function UserLink({ username, children, className = "" }: { username: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={`/u/${username}`} className={`hover:text-brand hover:underline ${className}`}>
      {children}
    </Link>
  );
}
