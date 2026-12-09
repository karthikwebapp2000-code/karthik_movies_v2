import { PageShell } from "./Pages";

export function ContributePage() {
  return (
    <PageShell
      title="Contribute"
      subtitle="Help improve KARTHIK.MOVIES with verified theatre and cinema information."
    >
      <div className="max-w-3xl space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
        <p className="text-sm text-zinc-300">
          Contributions should include an accurate theatre name, location, screen count, and supporting source.
          Cinema operators can submit corrections or verification requests through the contact page.
        </p>
        <a
          href="mailto:support@karthik.movies?subject=Theatre%20contribution"
          className="inline-block rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
        >
          Submit a Contribution
        </a>
      </div>
    </PageShell>
  );
}
