import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { logout } from "./actions";
import { getUser } from "@/lib/auth";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Sports Kings: post wins, beat your friends",
  description: "Share your sports betting wins and run free-to-play token leagues with friends.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-background/85 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-3 sm:gap-5 sm:px-4">
            <Link href="/" className="whitespace-nowrap text-lg font-black tracking-tight">
              <span aria-hidden>👑 </span>Sports <span className="text-gold">Kings</span>
            </Link>
            {user && (
              <>
                <Link href="/" className="text-sm text-muted hover:text-foreground">Feed</Link>
                <Link href="/groups" className="text-sm text-muted hover:text-foreground">Groups</Link>
                <Link href={`/u/${user.username}`} className="text-sm text-muted hover:text-foreground">Profile</Link>
                {/* On phones, Log out lives on your profile page to keep this bar on one line. */}
                <div className="ml-auto hidden items-center gap-3 sm:flex">
                  <span className="hidden text-sm text-muted md:inline">@{user.username}</span>
                  <form action={logout}>
                    <button className="btn-ghost whitespace-nowrap">Log out</button>
                  </form>
                </div>
              </>
            )}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-line py-4 text-center text-xs text-muted">
          Free to play. Tokens have no cash value and can’t be bought, sold or redeemed.
        </footer>
      </body>
    </html>
  );
}
