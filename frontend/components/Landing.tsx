import Link from "next/link";
import type { DocumentTemplate } from "@/lib/documents";
import { LOGIN_PATH, SIGNUP_PATH } from "@/lib/routes";

const STEPS = [
  { title: "Describe the deal", text: "Tell the assistant what you need in plain English: who is involved, what it is for and the key terms." },
  { title: "Watch it take shape", text: "The assistant picks the right Common Paper agreement and fills it in live as you chat." },
  { title: "Download and pick up later", text: "Download a clean PDF when it is complete. Every draft is saved to your account." },
];

const primaryCta =
  "rounded-md bg-secondary px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-secondary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** The public home page: what Prelegal does, the documents it drafts, and the way in. */
export function Landing({ templates }: { templates: DocumentTemplate[] }) {
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-24">
          <div className="space-y-6">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent">AI-assisted legal drafting</p>
            <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              Draft standard agreements in minutes, not days.
            </h1>
            <p className="max-w-xl text-lg text-white/80">
              Chat with Prelegal&apos;s assistant to prepare NDAs, cloud service agreements, DPAs and more from trusted Common
              Paper templates.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href={SIGNUP_PATH} className={primaryCta}>
                Create a free account
              </Link>
              <Link
                href={LOGIN_PATH}
                className="rounded-md border border-white/60 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Sign in
              </Link>
            </div>
          </div>
          {/* A sketch of the drafting screen. Decorative. */}
          <div aria-hidden="true" className="hidden rounded-xl bg-white/5 p-4 ring-1 ring-white/10 lg:block">
            <div className="space-y-3 rounded-lg bg-white p-5 text-navy shadow-xl">
              <p className="ml-auto w-fit max-w-[80%] rounded-lg rounded-br-sm bg-primary-dark px-3 py-2 text-sm text-white">
                We need a mutual NDA with Globex to explore a partnership.
              </p>
              <p className="w-fit max-w-[80%] rounded-lg rounded-bl-sm bg-gray-100 px-3 py-2 text-sm">
                Great, I&apos;ve started a Mutual NDA. Who signs for each company?
              </p>
              <div className="space-y-2 rounded-md border border-gray-200 border-t-4 border-t-primary p-4">
                <p className="text-center font-serif font-bold">Mutual Non-Disclosure Agreement</p>
                <div className="h-2 w-full rounded bg-gray-200" />
                <div className="h-2 w-5/6 rounded bg-gray-200" />
                <div className="h-2 w-2/3 rounded bg-gray-200" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="how-heading" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6">
        <h2 id="how-heading" className="text-2xl font-bold text-navy">
          How it works
        </h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent font-bold text-navy">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-navy">{step.title}</h3>
              <p className="mt-2 text-sm text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="documents-heading" className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 id="documents-heading" className="text-2xl font-bold text-navy">
            {templates.length} agreements, ready to draft
          </h2>
          <p className="mt-2 max-w-2xl text-muted">
            Every document starts from a Common Paper standard, used by thousands of companies.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map(({ definition }) => (
              <li key={definition.id} className="rounded-lg border border-gray-200 p-5 transition hover:border-primary hover:shadow-sm">
                <h3 className="font-semibold text-navy">{definition.name}</h3>
                <p className="mt-1 text-sm text-muted">{definition.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col items-start gap-4 rounded-xl bg-navy p-8 text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">Ready to draft your first agreement?</h2>
            <p className="mt-1 text-sm text-white/80">Drafts are a starting point: have a lawyer review them before you sign.</p>
          </div>
          <Link href={SIGNUP_PATH} className="rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-navy hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            Get started
          </Link>
        </div>
      </section>
    </>
  );
}
