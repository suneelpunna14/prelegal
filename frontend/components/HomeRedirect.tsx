"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DRAFT_PATH, LOGIN_PATH } from "@/lib/routes";
import { useSession } from "@/lib/session";
import { LoadingNotice } from "./LoadingNotice";

/** Sends the visitor into the app if signed in, otherwise to the sign-in page. */
export function HomeRedirect() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedIn") router.replace(DRAFT_PATH);
    else if (status === "signedOut") router.replace(LOGIN_PATH);
  }, [status, router]);

  return (
    <LoadingNotice>
      <noscript>
        <a className="text-primary-dark underline" href={LOGIN_PATH}>
          Continue to sign in
        </a>
      </noscript>
    </LoadingNotice>
  );
}
