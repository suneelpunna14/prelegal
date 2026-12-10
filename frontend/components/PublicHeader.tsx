import Link from "next/link";
import { HOME_PATH, LOGIN_PATH, SIGNUP_PATH } from "@/lib/routes";
import { Brand } from "./Brand";
import { accentButtonClass, focusRingOnDarkClass } from "./FormField";

/** Header for pages visitors see before signing in. */
export function PublicHeader() {
  return (
    <header className="h-(--header-h) border-b-4 border-accent bg-navy">
      <div className="mx-auto flex h-full max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link href={HOME_PATH} className={`rounded-md ${focusRingOnDarkClass}`}>
          <Brand />
          <span className="sr-only"> home</span>
        </Link>
        <nav aria-label="Account" className="ml-auto flex items-center gap-2 text-sm font-medium">
          <Link
            href={LOGIN_PATH}
            className={`rounded-md px-3 py-1.5 text-white hover:bg-white/10 ${focusRingOnDarkClass}`}
          >
            Sign in
          </Link>
          <Link
            href={SIGNUP_PATH}
            className={accentButtonClass}
          >
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}
