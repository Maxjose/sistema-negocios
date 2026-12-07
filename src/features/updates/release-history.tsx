import { APP_RELEASES, CURRENT_APP_VERSION } from "./releases";

const dateFormatter = new Intl.DateTimeFormat("es", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

export function ReleaseHistory() {
  return (
    <section aria-labelledby="release-history-title" className="mt-6 rounded-2xl border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold" id="release-history-title">Historial de versiones</h3>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-brand-strong">Versión actual {CURRENT_APP_VERSION}</span>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted">Nuevas funciones y reparaciones importantes de Monii, en un solo lugar.</p>
      <ol className="mt-6 space-y-6">
        {APP_RELEASES.map((release, index) => (
          <li className="border-l-2 border-brand/25 pl-4" key={release.version}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h4 className="font-bold">Versión {release.version}</h4>
              {index === 0 && <span className="text-xs font-semibold text-brand">Actual</span>}
              <time className="text-xs text-muted" dateTime={release.date}>{dateFormatter.format(new Date(`${release.date}T00:00:00Z`))}</time>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted">{release.summary}</p>
            <ul className="mt-4 space-y-4">
              {release.changes.map((change) => (
                <li key={change.title}>
                  <span className="text-xs font-semibold text-brand">{change.kind === "feature" ? "Nueva función" : "Reparación"}</span>
                  <p className="mt-1 text-sm font-semibold">{change.title}</p>
                  <p className="mt-1 text-sm leading-6 text-muted">{change.description}</p>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
