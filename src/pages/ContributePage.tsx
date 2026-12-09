import { PageShell } from "./Pages";

export function ContributePage() {
  return (
    <PageShell
      title="Contribute to KARTHIK.MOVIES"
      subtitle="Help keep the theatre directory accurate and useful for moviegoers across India."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="font-semibold text-white">Suggest a theatre update</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Let us know about a missing theatre, an incorrect address, or outdated cinema details. Listings are reviewed before they appear in the verified directory.
          </p>
          <a
            href="mailto:support@karthik.movies?subject=Theatre%20directory%20suggestion"
            className="mt-4 inline-flex rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
          >
            Email a suggestion
          </a>
        </section>
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="font-semibold text-white">Improve map data</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Theatre location data uses OpenStreetMap. You can help improve the underlying map by contributing directly to the OpenStreetMap project.
          </p>
          <a
            href="https://www.openstreetmap.org/"
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-white hover:border-amber-500"
          >
            Visit OpenStreetMap
          </a>
        </section>
      </div>
      <p className="text-xs text-zinc-500">
        Suggestions are not published automatically; theatre listings and seating layouts require verification.
      </p>
    </PageShell>
  );
}
