import Link from 'next/link';

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 font-sans text-zinc-900 dark:bg-black dark:text-zinc-100">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-12">
          <div className="flex flex-col gap-6">
            <div className="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Bli, Your bali locals friend
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
              Get clear answers about Bali rules, customs, and festivals
            </h1>
            <p className="max-w-2xl text-base leading-7 text-zinc-600 dark:text-zinc-300 sm:text-lg">
              Ask anything, or switch to “Am I allowed to…” for a clear risk level. Pick a Bali festival context (like
              Nyepi) to get advice that matches what’s happening on the island.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/chat"
                className="inline-flex h-12 items-center justify-center rounded-2xl bg-zinc-900 px-6 text-sm font-semibold text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Open Chat
              </Link>
              <div className="text-sm text-zinc-500 dark:text-zinc-400">
                Tip: Select “Nyepi” to see strict do’s and don’ts.
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-sm font-semibold">Ask naturally</div>
            <div className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
              Use “Ask anything” for quick questions, or “What is…” to learn about a local custom.
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-sm font-semibold">Festival context</div>
            <div className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
              Choose a Bali festival and Bli will answer with that event’s rules, traffic, closures, and etiquette.
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-sm font-semibold">Watch & learn</div>
            <div className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
              When helpful, Bli suggests videos and embeds them under the chat so you can learn visually.
            </div>
          </div>
        </div>

        <div className="mt-10 text-sm text-zinc-500 dark:text-zinc-400">
          Always double-check official sources for the latest regulations.
        </div>
      </main>
    </div>
  );
}
