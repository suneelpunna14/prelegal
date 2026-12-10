/** The footer on every page: template attribution and the product's limits. */
export function SiteFooter() {
  return (
    <footer className="border-t border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>Prelegal. Prelegal is not a law firm and does not give legal advice.</p>
        <p>
          Agreements based on{" "}
          <a className="text-primary-dark underline-offset-2 hover:underline" href="https://commonpaper.com/standards/">
            Common Paper
          </a>{" "}
          standard templates (CC BY 4.0).
        </p>
      </div>
    </footer>
  );
}
