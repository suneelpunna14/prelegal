import { NdaCreator } from "@/components/NdaCreator";
import { loadMutualNdaTemplates } from "@/lib/templates";

export default async function Home() {
  const { coverPage, standardTerms } = await loadMutualNdaTemplates();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-baseline gap-3 px-6 py-4">
          <span className="text-lg font-bold tracking-tight text-indigo-700">Prelegal</span>
          <h1 className="text-lg font-semibold text-zinc-900">Mutual NDA Creator</h1>
          <p className="hidden text-sm text-zinc-500 md:block">
            Fill in the key terms, review the agreement and download it as a PDF.
          </p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-6 py-6">
        <NdaCreator coverPageTemplate={coverPage} standardTerms={standardTerms} />
      </main>
    </div>
  );
}
