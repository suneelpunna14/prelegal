/** The Prelegal wordmark. Not a heading, so each page keeps a single h1. */
export function Brand({ className = "" }: { className?: string }) {
  return <span className={`text-lg font-bold tracking-tight ${className}`}>Prelegal</span>;
}
