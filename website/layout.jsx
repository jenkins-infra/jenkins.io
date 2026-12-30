import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeContent } from './home.jsx';
import { BlogContent } from './blog.jsx';
import { ReleaseContent } from './releases.jsx';
import { SecurityContent, SecuritySidebar } from './security.jsx';
import { ProjectContent } from './projects.jsx';
import { UpgradeGuideContent } from './upgrade-guide.jsx';
import { DeveloperReferenceSidebar, ReferenceContent } from './references.jsx';
import { DeveloperContent } from './authored-pages.jsx';
import { CommunityContent, communityKinds } from './community.jsx';
import { CompatibilityContent, compatibilityKinds } from './compatibility-pages.jsx';
import { ProjectSidebar } from './project-sidebar.jsx';
import { HeadingPermalink } from './heading-permalink.jsx';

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

function Document({ page, canonical, nav, hrefFor, stylePath, indexable }) {
  const { title, description = page.metadata.overview ?? defaultDescription } = page.metadata;
  const template = ['plugin-template', 'download-template'].includes(page.kind);
  const pluginFrame = ['plugin-frame', 'plugin-template'].includes(page.kind);
  const socialImage = template ? page.metadata.opengraph.image
    : new URL(page.metadata.opengraph?.image || '/images/logo-title-opengraph.png', canonical).href;
  const blog = page.route.startsWith('/blog/');
  const docs = page.route.startsWith('/doc/') && page.kind !== 'pipeline-examples';
  const home = page.kind === 'home';
  const events = page.kind === 'events-index';
  const solution = page.kind === 'solution';
  const artwork = page.kind === 'artwork';
  const download = page.kind === 'release-download';
  const titleId = page.kind === 'project-roadmap' ? 'jenkins-roadmap'
    : artwork ? 'artwork' : download ? 'download-and-deploy' : undefined;
  const security = page.kind?.startsWith('security-');
  const release = page.kind?.startsWith('release-');
  const changelog = page.kind === 'release-changelog' || page.kind === 'release-entry';
  const releaseActions = download || page.kind === 'release-windows' || page.showRatings;
  const projects = /^\/projects?\//.test(page.route);
  const extensionReference = page.kind === 'extension-reference';
  const reference = extensionReference || page.kind?.startsWith('pipeline-reference');
  const developer = page.route.startsWith('/doc/developer/');
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
        {(!indexable || page.kind === 'not-found') && <meta name="robots" content="noindex" />}
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonical} />
        <meta property="og:image" content={socialImage} />
        <meta name="twitter:card" content="summary_large_image" />
        {template && <>
          <meta name="twitter:title" content={title} />
          <meta name="twitter:description" content={description} />
          <meta name="twitter:image" content={socialImage} />
        </>}
        <link rel="icon" href="/favicon.ico" />
        {blog && <link rel="alternate" type="application/atom+xml" title="Jenkins Blog" href="/rss.xml" />}
        <link rel="stylesheet" href="/_react-preview/css/font-awesome.min.css" />
        <link rel="stylesheet" href={`/${stylePath}`} />
        <link rel="stylesheet" href="/_react-preview/styles.css" />
        <link rel="stylesheet" href="/_react-preview/code-copy.css" />
        {page.kind === 'project-roadmap' && <>
          <link rel="stylesheet" href="/css/roadmap.css" />
          <script defer src="/assets/bower/anchor-js/anchor.min.js" />
          <script defer src="/assets/bower/bootstrap/js/bootstrap.bundle.min.js" />
          <script defer src="/js/roadmap.js" />
        </>}
        <script type="module" src="/_react-preview/site-shell.mjs" />
        {home && <script type="module" src="/_react-preview/home-carousel.mjs" />}
        {(page.kind === 'blog-archive' || (blog && page.metadata.links?.discourse)) &&
          <script type="module" src="/_react-preview/blog-controls.mjs" />}
        {releaseActions && <script type="module" src="/_react-preview/release-actions.mjs" />}
        {page.kind === 'pipeline-reference-index' && <script type="module" src="/_react-preview/reference-filter.mjs" />}
        {['events-index', 'feedback-form', 'feedback-thanks'].includes(page.kind) &&
          <script type="module" src="/_react-preview/community-controls.mjs" />}
        {page.kind === 'issue-chooser' && <script type="module" src="/_react-preview/issue-chooser.mjs" />}
      </head>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteHeader page={page} hrefFor={hrefFor} />
        {pluginFrame ? <CompatibilityContent page={page} hrefFor={hrefFor} /> :
        <div className={docs || security ? 'app-container doc-grid'
          : home ? 'home-layout' : solution ? undefined : page.kind === 'blog-authors' ? 'container author-directory'
            : blog ? `app-container ${page.kind === 'post' ? 'blog-post-layout' : 'app-blog-page'}`
            : changelog ? 'app-container app-container--compact app-changelog' : events ? 'container pt-5'
              : artwork ? 'app-container app-container--compact app-artwork'
                : page.projectSidebar ? 'app-container app-project-grid' : 'app-container'}>
          <main id="main-content" tabIndex={-1}>
            {!home && !blog && !changelog && !events && !solution && !template && page.kind !== 'not-found' &&
              <h1 id={titleId}>
                {title}{(artwork || download) && <HeadingPermalink
                  className={artwork ? 'artwork-permalink' : 'download-permalink'} id={titleId} label={title} />}
              </h1>}
            {home ? <HomeContent page={page} hrefFor={hrefFor} />
              : blog ? <BlogContent page={page} canonical={canonical} />
              : security ? <SecurityContent page={page} hrefFor={hrefFor} />
              : release ? <ReleaseContent page={page} hrefFor={hrefFor} />
              : projects ? <ProjectContent page={page} hrefFor={hrefFor} />
              : page.kind?.startsWith('upgrade-guide-') ? <UpgradeGuideContent page={page} hrefFor={hrefFor} />
              : reference ? <ReferenceContent page={page} hrefFor={hrefFor} />
              : communityKinds.has(page.kind) ? <CommunityContent page={page} hrefFor={hrefFor} />
              : compatibilityKinds.has(page.kind) ? <CompatibilityContent page={page} hrefFor={hrefFor} />
              : developer ? <DeveloperContent page={page} nav={nav} hrefFor={hrefFor} />
              : page.kind === 'not-found' ? <div className="text-center py-5">
                <img src="/images/fire-jenkins.svg" alt="" width="120" />
                <h1>The page you requested could not be found.</h1>
                <p><a href={hrefFor('/')}>Back to homepage</a></p>
                <p>Use the site search to find related pages.</p>
              </div>
              : <div className="doc-body" dangerouslySetInnerHTML={{ __html: page.html }} />}
            {page.hasFeedback && (
              <section className="doc-feedback" aria-label="Page feedback">
                <p>Was this page helpful? <a href={hrefFor('/doc/feedback-form/')}>Give feedback</a>.</p>
              </section>
            )}
          </main>
          {developer ? <DeveloperReferenceSidebar route={page.route} hrefFor={hrefFor} chapters={nav.developer} />
            : docs && <Sidebar route={page.route} nav={nav} hrefFor={hrefFor} />}
          {security && <SecuritySidebar route={page.route} hrefFor={hrefFor} />}
          {page.projectSidebar && <ProjectSidebar sidebar={page.projectSidebar} hrefFor={hrefFor} />}
        </div>}
        <SiteFooter page={page} hrefFor={hrefFor} />
      </body>
    </html>
  );
}

export function renderPage(props) {
  if (props.page.kind === 'legacy-redirect') {
    const { redirect, localized } = props.page;
    return '<!DOCTYPE html>\n' + renderToStaticMarkup(<html lang="en"><head>
      <meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>Page moved</title><meta name="robots" content="noindex" />
      <noscript><meta httpEquiv="refresh" content={`0; url=${redirect}`} /></noscript>
      <script type="module" src="/_react-preview/legacy-redirect-client.mjs" />
    </head><body><main><h1>Page moved</h1><a href={redirect}>Continue to the new page</a>
      {localized.length > 0 && <ul>{localized.map(([language, href]) => <li key={language}>
        <a href={href} hrefLang={language}>{language}</a>
      </li>)}</ul>}
    </main></body></html>) + '\n';
  }
  if (props.page.redirect) {
    const { redirect } = props.page;
    return '<!DOCTYPE html>\n' + renderToStaticMarkup(<html lang="en"><head>
      <meta charSet="utf-8" /><title>Page moved</title><meta name="robots" content="noindex" />
      <meta httpEquiv="refresh" content={`0; url=${redirect}`} />
    </head><body><main><h1>Page moved</h1><a href={redirect}>Continue to the new page</a></main></body></html>) + '\n';
  }
  return '<!DOCTYPE html>\n' + renderToStaticMarkup(<Document {...props} />) + '\n';
}
