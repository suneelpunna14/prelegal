import Link from "next/link";
import type { ReactNode } from "react";

const POINTS = [
  "Common Paper standard agreements, from NDAs to DPAs",
  "An AI assistant that fills them in as you chat",
  "Drafts saved to your account, ready to pick up later",
];

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  /** The link to the other form, e.g. "New to Prelegal?" + "Create an account". */
  switchPrompt: string;
  switchLabel: string;
  switchHref: string;
}

/** The sign-in and sign-up screens: what Prelegal offers beside the form. */
export function AuthCard({ title, subtitle, children, switchPrompt, switchLabel, switchHref }: AuthCardProps) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-gray-200 md:grid-cols-2">
        <div className="hidden flex-col justify-between gap-8 bg-navy p-10 text-white md:flex">
          <div className="space-y-3">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent">Prelegal</p>
            <p className="text-2xl font-bold leading-snug">Legal agreements, drafted in a conversation.</p>
          </div>
          <ul className="space-y-3 text-sm text-white/85">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3">
                <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-6 p-6 sm:p-10">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-navy">{title}</h1>
            <p className="text-sm text-muted">{subtitle}</p>
          </div>
          {children}
          <p className="text-center text-sm text-muted">
            {switchPrompt}{" "}
            <Link href={switchHref} className="font-semibold text-primary-dark underline-offset-2 hover:underline">
              {switchLabel}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
