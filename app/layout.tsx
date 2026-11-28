import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { logout } from "./actions";
import { getUser } from "@/lib/auth";
import { BottomNav, TopNav } from "@/components/NavLinks";
import { Bell } from "@/components/Bell";
import { Avatar } from "@/components/PostCard";
import { unreadCount } from "@/lib/notify";
import { LogoLockup } from "@/components/Logo";
import { SearchIcon } from "@/components/SearchBox";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const SITE = process.env.APP_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const DESCRIPTION = "Post the picks that hit and beat your friends for the crown. Free-to-play sports rivalries on live lines. No real money.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "NXTPIXS: post your wins, beat your friends",
  description: DESCRIPTION,
  // The card people see when a NXTPIXS link is shared in a text or group chat.
  openGraph: {
    title: "NXTPIXS: Sports & Fantasy",
    description: DESCRIPTION,
    siteName: "NXTPIXS",
    images: [{ url: "/brand/nxtpixs-share.jpg", width: 2000, height: 1125, alt: "NXTPIXS Sports & Fantasy" }],
  },
  twitter: { card: "summary_large_image", images: ["/brand/nxtpixs-share.jpg"] },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-background/85 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-5xl items-center gap-5 px-4">
            <Link href="/" aria-label="NXTPIXS home" className="whitespace-nowrap">
              <LogoLockup size="sm" id="header" />
            </Link>
            {user && (
              <>
                <TopNav username={user.username} />
                <div className="ml-auto flex items-center gap-3">
                  <Link
                    href="/search"
                    aria-label="Search people and teams"
                    className="flex items-center gap-2 rounded-full p-2 text-muted hover:text-foreground lg:border lg:border-line lg:bg-card-2 lg:py-1.5 lg:pl-3 lg:pr-5 lg:text-sm"
                  >
                    <SearchIcon />
                    <span className="hidden lg:inline">Search</span>
                  </Link>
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
        {/* Vercel Web Analytics: page views and visitors, no cookies. Only reports from Vercel deployments. */}
        <Analytics />
      </body>
    </html>
  );
}
