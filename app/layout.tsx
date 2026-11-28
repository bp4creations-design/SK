import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { logout } from "./actions";
import { getUser } from "@/lib/auth";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "BetBuddies: post wins, beat your friends",
  description: "Share your sports betting wins and run free-to-play token leagues with friends.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-background/85 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-5xl items-center gap-5 px-4">
            <Link href="/" className="text-lg font-black tracking-tight">
              Bet<span className="text-win">Buddies</span>
            </Link>
            {user && (
              <>
                <Link href="/" className="text-sm text-muted hover:text-foreground">Feed</Link>
                <Link href="/groups" className="text-sm text-muted hover:text-foreground">Groups</Link>
                <div className="ml-auto flex items-center gap-3">
                  <span className="hidden text-sm text-muted sm:inline">@{user.username}</span>
                  <form action={logout}>
                    <button className="btn-ghost">Log out</button>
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
