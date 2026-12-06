import React from 'react';

function PageLinks({ links, hrefFor }) {
  return <ul>{links.map(({ route, title, summary, description, wip }) => <li key={route}>
    <a href={hrefFor(route)}>{title}</a>{wip && <span title="Work in progress"> <i className="fa fa-warning" aria-label="Work in progress" /></span>}
    {(summary || description) && <>: {summary || description}</>}
  </li>)}</ul>;
}

export function DeveloperContent({ page, nav, hrefFor }) {
  if (page.kind === 'developer-home') return <div className="doc-body">
    <p>Learn how to extend Jenkins with new features. For help using Jenkins and its plugins, see the <a href={hrefFor('/doc/')}>User Documentation</a>.</p>
    <h2>Avoid some common mistakes</h2>
    <p>Use the pull request template, read the contributing guide, and keep pull requests small and focused. Respond constructively to reviews and avoid unrelated formatting changes.</p>
    <PageLinks hrefFor={hrefFor} links={[
      { route: '/doc/developer/tutorial/', title: 'Create a Plugin - Tutorial' },
      { route: '/doc/developer/tutorial-improve/', title: 'Improve a Plugin - Tutorial' },
      { route: '/doc/developer/guides/', title: 'How-To Guides' },
      { route: '/doc/developer/book/', title: 'Reference Documentation' },
      { route: '/doc/developer/extensions/', title: 'Extensions Index' },
    ]} />
  </div>;
  if (page.kind === 'developer-book') return <div className="doc-body">
    <p>The Jenkins Developer Reference collects topics related to Jenkins development.</p>
    <PageLinks links={nav.developer} hrefFor={hrefFor} />
  </div>;
  if (page.kind === 'developer-guides') return <div className="doc-body">
    <PageLinks links={nav.developer.flatMap(({ title, guides }) =>
      guides.map((guide) => ({ ...guide, title: `${title}: ${guide.title}` })))} hrefFor={hrefFor} />
  </div>;
  if (page.kind === 'developer-javadoc') return <div className="doc-body">
    <h2 id="jenkins-core">Jenkins Core</h2>
    <p>See <a href={hrefFor('/doc/developer/plugin-development/choosing-jenkins-baseline/')}>choosing a Jenkins baseline</a> for guidance on the minimum Jenkins core version for a plugin.</p>
    <h3 id="weekly">Weekly</h3>
    <ul><li><a href="https://javadoc.jenkins.io/index-core.html">Latest Core Javadoc</a></li></ul>
    <h3 id="lts">LTS</h3>
    <ul>{nav.javadocVersions.map((version) => <li key={version}><a href={`https://javadoc.jenkins.io/archive/jenkins-${version}`}>Jenkins Core {version} Javadoc</a></li>)}</ul>
    {['Stapler', 'Components', 'Plugins'].map((name, index) => <React.Fragment key={name}>
      <h2 id={`${name.toLowerCase()}-javadoc`}>{name} Javadoc</h2>
      <p><a href={`https://javadoc.jenkins.io/${['component/stapler/', 'component/', 'plugin/'][index]}`}>{name} Javadoc</a></p>
    </React.Fragment>)}
  </div>;
  return <div className="doc-body">
    <div dangerouslySetInnerHTML={{ __html: page.html }} />
    {page.chapter && [['Sections', page.chapter.sections], ['How-To Guides', page.chapter.guides]].map(([title, links]) =>
      links.length > 0 && <section key={title}><h2>{title}</h2><PageLinks links={links} hrefFor={hrefFor} /></section>)}
    {page.metadata.references?.length > 0 && <section><h2>References</h2>
      <PageLinks hrefFor={hrefFor} links={page.metadata.references.map(({ url, ...ref }) => ({ route: url, ...ref }))} />
    </section>}
  </div>;
}
