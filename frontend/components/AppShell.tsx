"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DOCUMENTS_PATH, DRAFT_PATH, LOGIN_PATH } from "@/lib/routes";
import { signOut, useSession } from "@/lib/session";
import { Brand } from "./Brand";
import { LoadingNotice } from "./LoadingNotice";
import { SiteFooter } from "./SiteFooter";
import { UserMenu } from "./UserMenu";

const NAV = [
  { href: DRAFT_PATH, label: "New document" },
  { href: DOCUMENTS_PATH, label: "My documents" },
];

/** Paths compare without the trailing slash: the dev server reports "/draft", the export "/draft/". */
const samePath = (a: string, b: string) => a.replace(/\/$/, "") === b.replace(/\/$/, "");

/**
 * Frame for every signed-in page: header with navigation and the user's menu,
 * and the footer. Signed-out visitors are sent to the sign-in page; the page
 * content is rendered only once a session is confirmed.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { status, session } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "signedOut") router.replace(LOGIN_PATH);
  }, [status, router]);

  if (status !== "signedIn") return <LoadingNotice />;

  async function handleSignOut() {
    await signOut();
    router.replace(LOGIN_PATH);
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 h-(--header-h) border-b-4 border-accent bg-navy text-white">
        <div className="mx-auto flex h-full max-w-7xl items-center gap-2 px-4 sm:gap-6 sm:px-6">
          <Link
            href={DOCUMENTS_PATH}
            className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Brand className="[&>span]:hidden sm:[&>span]:inline" />
            <span className="sr-only"> home</span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-sm font-medium">
            {NAV.map(({ href, label }) => {
              const current = samePath(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3 ${
                    current ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto">
            <UserMenu session={session} onSignOut={handleSignOut} />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6">{children}</main>
      <SiteFooter />
    </div>
  );
}
