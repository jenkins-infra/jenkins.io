import React from 'react';

export function ReferenceContent({ page, hrefFor }) {
  if (page.kind === 'extension-reference') {
    return <div className="doc-body" dangerouslySetInnerHTML={{ __html: page.html }} />;
  }
  const index = page.kind === 'pipeline-reference-index';
  return <div className="doc-body">
    <p>{index
      ? 'The following plugins offer Pipeline-compatible steps. Each plugin link offers more information about the parameters for each step.'
      : 'The following plugin provides functionality available through Pipeline-compatible steps.'}</p>
    <p>
      Read more about how to integrate steps into your Pipeline in the{' '}
      <a href={hrefFor('/doc/book/pipeline/syntax/#declarative-steps')}>Steps</a> section of the{' '}
      <a href={hrefFor('/doc/book/pipeline/syntax/')}>Pipeline Syntax</a> page.
    </p>
    {index ? <>
      <div id="pipeline-step-search" hidden>
        <label htmlFor="pipeline-step-filter">Filter Steps</label>{' '}
        <input id="pipeline-step-filter" type="search" className="form-control" aria-controls="pipeline-step-list" />
      </div>
      <ul id="pipeline-step-list">
        {page.plugins.map(({ route, title, steps }) => <li key={route}>
          <a href={hrefFor(route)}>{title}</a>
          {steps.length > 0 && <ul>{steps.map(({ id, label }) => <li key={id}>
            <a href={hrefFor(`${route}#${id}`)}>{label}</a>
          </li>)}</ul>}
        </li>)}
      </ul>
    </> : <>
      <p>For a list of other such plugins, see the <a href={hrefFor('/doc/pipeline/steps/')}>Pipeline Steps Reference</a> page.</p>
      <div dangerouslySetInnerHTML={{ __html: page.html }} />
    </>}
  </div>;
}

export function DeveloperReferenceSidebar({ route, hrefFor, chapters = [] }) {
  const groups = [
    ['Developer Documentation', [
      ['/doc/developer/', 'Developer Documentation Home'],
      ['/doc/developer/tutorial/', 'Plugin Tutorial', 'plugin-tutorial'],
      ['/doc/developer/guides/', 'How-To Guides', 'how-to-guides'],
      ['/doc/developer/book/', 'Reference Topics', 'reference-topics'],
    ]],
    ['Resources', [
      ['/doc/developer/extensions/', 'Extensions Index'],
      ['/doc/developer/javadoc/', 'Javadoc', 'javadoc'],
      ['/doc/developer/development-environment/taglibs/', 'Taglibs', 'taglibs'],
      ['https://jenkinsci.github.io/maven-hpi-plugin/', 'Maven HPI Plugin'],
    ]],
  ];
  return <aside className="docs-sidebar">
    <nav className="docs-nav" aria-label="Developer documentation">
      {groups.map(([label, links]) => <section key={label}>
        <h2 id={label === 'Developer Documentation' ? 'dev-docs' : undefined}>{label}</h2>
        <ul>{links.map(([href, title, id]) => <li key={href}>
          <a id={id} href={hrefFor(href)} aria-current={route === href ? 'page' : undefined}>{title}</a>
        </li>)}</ul>
      </section>)}
      <section><h2>Reference Topics</h2><ul>{chapters.map((chapter) => <li key={chapter.route}>
        <a href={hrefFor(chapter.route)} aria-current={route === chapter.route ? 'page' : undefined}>{chapter.title}</a>
        {route.startsWith(chapter.route) && <ul>{[...chapter.sections, ...chapter.guides].map((page) =>
          <li key={page.route}><a href={hrefFor(page.route)} aria-current={route === page.route ? 'page' : undefined}>{page.title}</a></li>)}</ul>}
      </li>)}</ul></section>
    </nav>
  </aside>;
}
