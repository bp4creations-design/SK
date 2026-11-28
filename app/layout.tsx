import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { logout } from "./actions";
import { getUser } from "@/lib/auth";
import { BottomNav, TopNav } from "@/components/NavLinks";
import { Bell } from "@/components/Bell";
import { Avatar } from "@/components/PostCard";
import { unreadCount } from "@/lib/notify";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Sports Kings: post wins, rule your rivals",
  description: "Share your sports betting wins, join teams, and play free-to-play Team Rivalry token leagues with friends.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-background/85 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-5xl items-center gap-5 px-4">
            <Link href="/" className="whitespace-nowrap text-lg font-black tracking-tight">
              <span aria-hidden>👑 </span>Sports <span className="text-gold">Kings</span>
            </Link>
            {user && (
              <>
                <TopNav username={user.username} />
                <div className="ml-auto flex items-center gap-3">
                  <Bell initialCount={await unreadCount(user.id)} />
                  {/* On phones, Log out lives on your profile page. */}
                  <Link href={`/u/${user.username}`} className="hidden items-center gap-2 text-sm text-muted hover:text-foreground md:flex">
                    <Avatar name={user.display_name} src={user.avatar} size="size-7" />
                    @{user.username}
                  </Link>
                  <form action={logout} className="hidden sm:block">
                    <button className="btn-ghost whitespace-nowrap">Log out</button>
                  </form>
                </div>
              </>
            )}
          </nav>
        </header>
        <main className={`mx-auto w-full max-w-5xl flex-1 px-4 py-6 ${user ? "pb-24 sm:pb-6" : ""}`}>{children}</main>
        <footer className={`border-t border-line py-4 text-center text-xs text-muted ${user ? "mb-16 sm:mb-0" : ""}`}>
          Free to play. Tokens have no cash value and can’t be bought, sold or redeemed.
        </footer>
        {user && <BottomNav username={user.username} />}
      </body>
    </html>
  );
}
