import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeContent } from './home.jsx';
import { BlogContent } from './blog.jsx';
import { ReleaseContent } from './releases.jsx';
import { SecurityContent, SecuritySidebar } from './security.jsx';
import { ProjectContent } from './projects.jsx';

const project = 'https://github.com/jenkins-infra/jenkins.io';
const defaultDescription = 'Jenkins – an open source automation server which enables developers around the world to reliably build, test, and deploy their software';

function SiteHeader({ page, hrefFor }) {
  const links = [
    ['/doc/', 'Documentation'], ['/download/', 'Download'],
    ['/blog/', 'Blog'], ['/participate/', 'Community'], ['/support/', 'Support'],
    ['/doc/lts/', 'LTS documentation'],
  ];
  return (
    <jio-navbar id="ji-toolbar" property="https://www.jenkins.io" theme="auto"
      showsearchbox={page.metadata.hideSearchBar ? undefined : ''}>
      <header className="site-header">
        <div className="preview-container site-header-inner">
          <a className="site-logo" href={hrefFor('/')} aria-label="Jenkins home">
            <picture>
              <source media="(prefers-color-scheme: dark)" srcSet="/images/jenkins-logo-title-dark.svg" />
              <img src="/images/jenkins-logo-title.svg" alt="Jenkins" width="120" height="40" />
            </picture>
          </a>
          <nav aria-label="Primary">
            <ul>
              {links.map(([href, label]) => (
                <li key={href}><a href={hrefFor(href)}>{label}</a></li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
    </jio-navbar>
  );
}

function Sidebar({ route, nav, hrefFor }) {
  const tutorials = [
    ['/doc/pipeline/tour/getting-started/', 'Guided Tour'],
    ['/doc/tutorials/#pipeline', 'Jenkins Pipeline'],
    ['/doc/tutorials/#tools', 'Using Build Tools'],
  ];
  const resources = [
    ['/doc/book/pipeline/syntax/', 'Pipeline Syntax reference'],
    ['/doc/pipeline/steps/', 'Pipeline Steps reference'],
    ['/doc/upgrade-guide/', 'LTS Upgrade guides'],
  ];
  const groups = [
    ['User Handbook', nav.handbook],
    ['Tutorials', tutorials],
    ...(route.startsWith('/doc/pipeline/tour/') ? [['Guided Tour', nav.tour]] : []),
    ['Resources', resources],
  ];
  return (
    <aside className="docs-sidebar">
      <nav className="docs-nav" aria-label="User documentation">
        <p><a aria-current={route === '/doc/' ? 'page' : undefined} href={hrefFor('/doc/')}>User Documentation Home</a></p>
        {groups.map(([title, links]) => (
          <section key={title}>
            <h2>{title}</h2>
            <ul>
              {links.map(([href, label]) => (
                <li key={href}>
                  <a href={hrefFor(href)} aria-current={href === route && title !== 'Tutorials' ? 'page' : undefined}>{label}</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </aside>
  );
}

function SiteFooter({ page, hrefFor }) {
  const sourcePath = page.source && !page.metadata.uneditable ? `content/${page.source}` : '';
  return (
    <jio-footer property="https://www.jenkins.io" githubrepo="jenkins-infra/jenkins.io"
      githubbranch="master" reportaproblemtemplate="4-bug.yml" sourcepath={sourcePath}>
      <footer className="site-footer">
        <div className="preview-container">
          <p>Jenkins is an open source project and part of the <a href="https://cd.foundation/">Continuous Delivery Foundation</a>.</p>
          <ul>
            {sourcePath && <li><a href={`${project}/blob/master/${sourcePath}`}>Page source</a></li>}
            <li><a href={`${project}/issues/new?template=4-bug.yml`}>Report a problem</a></li>
            <li><a href={hrefFor('/license/')}>License</a></li>
          </ul>
        </div>
      </footer>
    </jio-footer>
  );
}

function Document({ page, canonical, nav, hrefFor, stylePath }) {
  const { title, description = page.metadata.overview ?? defaultDescription } = page.metadata;
  const socialImage = new URL(page.metadata.opengraph?.image || '/images/logo-title-opengraph.png', canonical).href;
  const blog = page.route.startsWith('/blog/');
  const docs = page.route.startsWith('/doc/');
  const home = page.kind === 'home';
  const security = page.kind?.startsWith('security-');
  const release = page.kind?.startsWith('release-');
  const changelog = page.kind === 'release-changelog' || page.kind === 'release-entry';
  const releaseActions = page.kind === 'release-download' || page.kind === 'release-windows' || page.showRatings;
  const projects = /^\/projects?\//.test(page.route);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
        <meta name="robots" content="noindex" />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonical} />
        <meta property="og:image" content={socialImage} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" href="/favicon.ico" />
        {blog && <link rel="alternate" type="application/atom+xml" title="Jenkins Blog" href="/rss.xml" />}
        <link rel="stylesheet" href="/_react-preview/css/font-awesome.min.css" />
        <link rel="stylesheet" href={`/${stylePath}`} />
        <link rel="stylesheet" href="/_react-preview/styles.css" />
        <link rel="stylesheet" href="/_react-preview/code-copy.css" />
        <script type="module" src="/_react-preview/site-shell.mjs" />
        {home && <script type="module" src="/_react-preview/home-carousel.mjs" />}
        {(page.kind === 'blog-archive' || (blog && page.metadata.links?.discourse)) &&
          <script type="module" src="/_react-preview/blog-controls.mjs" />}
        {releaseActions && <script type="module" src="/_react-preview/release-actions.mjs" />}
      </head>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteHeader page={page} hrefFor={hrefFor} />
        <div className={docs || security ? 'app-container doc-grid'
          : home ? 'home-layout' : blog ? `app-container ${page.kind === 'post' ? 'blog-post-layout' : 'app-blog-page'}`
            : changelog ? 'app-container app-container--compact app-changelog' : 'app-container'}>
          <main id="main-content" tabIndex={-1}>
            {!home && !blog && !changelog && <h1>{title}</h1>}
            {home ? <HomeContent page={page} hrefFor={hrefFor} />
              : blog ? <BlogContent page={page} canonical={canonical} />
              : security ? <SecurityContent page={page} hrefFor={hrefFor} />
              : release ? <ReleaseContent page={page} hrefFor={hrefFor} />
              : projects ? <ProjectContent page={page} hrefFor={hrefFor} />
              : <div className="doc-body" dangerouslySetInnerHTML={{ __html: page.html }} />}
            {page.hasFeedback && (
              <section className="doc-feedback" aria-label="Page feedback">
                <p>Was this page helpful? <a href={hrefFor('/doc/feedback-form/')}>Give feedback</a>.</p>
              </section>
            )}
          </main>
          {docs && <Sidebar route={page.route} nav={nav} hrefFor={hrefFor} />}
          {security && <SecuritySidebar route={page.route} hrefFor={hrefFor} />}
        </div>
        <SiteFooter page={page} hrefFor={hrefFor} />
      </body>
    </html>
  );
}

export function renderPage(props) {
  if (props.page.redirect) {
    const { redirect } = props.page;
    return '<!DOCTYPE html>\n' + renderToStaticMarkup(<html lang="en"><head>
      <meta charSet="utf-8" /><title>Page moved</title>
      <meta httpEquiv="refresh" content={`0; url=${redirect}`} />
    </head><body><main><h1>Page moved</h1><a href={redirect}>Continue to the new page</a></main></body></html>) + '\n';
  }
  return '<!DOCTYPE html>\n' + renderToStaticMarkup(<Document {...props} />) + '\n';
}
