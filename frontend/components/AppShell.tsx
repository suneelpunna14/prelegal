"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LOGIN_PATH } from "@/lib/routes";
import { clearSession, useSession } from "@/lib/session";
import { Brand } from "./Brand";
import { LoadingNotice } from "./LoadingNotice";

/**
 * Frame for every signed-in page: header with the user and Sign out.
 * Signed-out visitors are sent to the sign-in page; the page content is
 * rendered only once a session is confirmed.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { status, session } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedOut") router.replace(LOGIN_PATH);
  }, [status, router]);

  if (status !== "signedIn") return <LoadingNotice />;

  function signOut() {
    clearSession();
    router.replace(LOGIN_PATH);
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 h-(--header-h) border-b-4 border-accent bg-navy text-white">
        <div className="mx-auto flex h-full max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Brand className="text-accent" />
          <span className="ml-auto max-w-[10rem] truncate text-sm sm:max-w-xs" title={session.email}>
            {session.name}
          </span>
          <button
            type="button"
            onClick={signOut}
            className="rounded-md border border-white/60 px-3 py-1.5 text-sm font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
