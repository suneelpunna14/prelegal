/** The Prelegal logo: a document mark and the wordmark. Not a heading, so each page keeps a single h1. */
export function Brand({ className = "", tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 shrink-0">
        <rect width="24" height="24" rx="6" className="fill-accent" />
        <path d="M8 6h6l3 3v9H8z" className="fill-navy" />
        <path d="M10 12h5M10 15h5" className="stroke-accent" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className={`text-lg font-bold tracking-tight ${tone === "light" ? "text-white" : "text-navy"}`}>Prelegal</span>
    </span>
  );
}
