import React from 'react';

export function UpgradeGuideContent({ page, hrefFor }) {
  if (page.kind === 'upgrade-guide-index') {
    return <div className="doc-body">
      <p>
        This section highlights important changes for administrators upgrading <a href={hrefFor('/download/lts/')}>Jenkins LTS</a>.
        Each section covers the upgrade from the previous LTS release.
        Sections on versions x.y.1 cover the upgrade from the last release of the previous LTS line.
        If you are skipping LTS releases, read the sections for all releases in between.
      </p>
      <ul>
        {page.lines.map(({ line, route, notes }) => <li key={line}>
          <a href={hrefFor(route)}>Upgrading to Jenkins {line}.x</a>
          <ul>{notes.map(({ version, anchor }) => <li key={version}>
            <a href={hrefFor(`${route}#${anchor}`)}>Upgrading to Jenkins {version}</a>
          </li>)}</ul>
        </li>)}
      </ul>
    </div>;
  }
  return <div className="doc-body">
    <p>
      Each section covers the upgrade from the previous LTS release.
      The section on {page.notes.at(-1).version} covers the upgrade from {page.previous}.
    </p>
    {page.notes.map(({ version, anchor, html }) => <section key={version} aria-labelledby={anchor}>
      <h3 id={anchor}>Upgrading to Jenkins {version}</h3>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </section>)}
  </div>;
}
