import Link from "next/link";
import { HOME_PATH, LOGIN_PATH, SIGNUP_PATH } from "@/lib/routes";
import { Brand } from "./Brand";

/** Header for pages visitors see before signing in. */
export function PublicHeader() {
  return (
    <header className="h-(--header-h) border-b-4 border-accent bg-navy">
      <div className="mx-auto flex h-full max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link href={HOME_PATH} className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <Brand />
          <span className="sr-only"> home</span>
        </Link>
        <nav aria-label="Account" className="ml-auto flex items-center gap-2 text-sm font-medium">
          <Link
            href={LOGIN_PATH}
            className="rounded-md px-3 py-1.5 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Sign in
          </Link>
          <Link
            href={SIGNUP_PATH}
            className="rounded-md bg-accent px-3 py-1.5 font-semibold text-navy hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}
