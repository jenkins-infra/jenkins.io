import React from 'react';

const navGroups = [
  ['For Administrators', [
    ['for-administrators', 'Overview'], ['terminology', 'Terminology'],
    ['vulnerabilities', 'Vulnerabilities and Scoring'], ['advisories', 'Security Advisories'],
    ['issues', 'Security Issues'], ['scheduling', 'Advisory Schedule'],
    ['plugins', 'Vulnerabilities in Plugins'], ['fixing', 'How We Fix Security Issues'],
  ]],
  ['For Reporters', [['reporting', 'Reporting Vulnerabilities'], ['cna', 'Jenkins CNA']]],
  ['For Maintainers', [['for-maintainers', 'Overview'], ['plugins', 'Vulnerabilities in Plugins']]],
  ['Jenkins Security Team', [['team', 'About'], ['improvements', 'Contributions']]],
];

export function SecuritySidebar({ route, hrefFor = (href) => href }) {
  const link = (path, label) => (
    <a href={hrefFor(path)} aria-current={route === path ? 'page' : undefined}>{label}</a>
  );
  return <aside><nav aria-label="Jenkins Security">
    <p>{link('/security/', 'Jenkins Security Home')}</p>
    {navGroups.map(([label, links]) => <React.Fragment key={label}>
      <strong>{label}</strong>
      <ul>{links.map(([slug, title]) => <li key={slug}>{link(`/security/${slug}/`, title)}</li>)}</ul>
    </React.Fragment>)}
  </nav></aside>;
}

function Html({ html }) {
  return html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

function PluginName({ plugin, suffix = '' }) {
  const name = `${plugin.title}${suffix}`;
  return plugin.url ? <a href={plugin.url}>{name}</a> : name;
}

function Severity({ cvss }) {
  if (!cvss) return 'Unspecified';
  const version = cvss.vector?.match(/^CVSS:(3\.[01])\//)?.[1];
  return version ? <a href={`https://www.first.org/cvss/calculator/${version}#${cvss.vector}`}>{cvss.severity}</a> : cvss.severity;
}

function Advisory({ page }) {
  const core = [['Jenkins weekly', page.core?.weekly], ['Jenkins LTS', page.core?.lts]]
    .filter(([, versions]) => versions).map(([title, versions]) => ({ ...versions, title }));
  const plugins = page.plugins.map((plugin) => ({ ...plugin, title: `${plugin.title} Plugin` }));
  const products = [...core, ...plugins, ...page.components];
  const withFix = products.filter(({ fixed }) => fixed);
  const withoutFix = plugins.filter(({ fixed }) => !fixed);
  const affected = [...core.filter(({ previous }) => previous), ...plugins, ...page.components];
  return <>
    <p>This advisory announces vulnerabilities in the following Jenkins deliverables:</p>
    <ul>
      {page.core && <li>Jenkins (core)</li>}
      {page.plugins.map((plugin, i) => <li key={i}><PluginName plugin={plugin} suffix=" Plugin" /></li>)}
      {page.components.map(({ title }, i) => <li key={i}>{title}</li>)}
    </ul>
    {page.descriptions.length ? <>
      <h2 id="descriptions">Descriptions</h2>
      {page.descriptions.map(({ id, title, cve, cvss, plugins, html }) => <section key={id}>
        <h3 id={id}>{title}</h3>
        <p>
          <strong>{id}{cve && ` / ${cve}`}</strong>
          {cvss && <><br /><strong>Severity (CVSS):</strong> <Severity cvss={cvss} /></>}
          {plugins.length > 0 && <><br /><strong>{plugins.length > 1 ? 'Affected plugins:' : 'Affected plugin:'}</strong>
            {' '}{plugins.map((name, i) => <React.Fragment key={name}>
              {i > 0 && ', '}<a href={`https://plugins.jenkins.io/${name}`}><code>{name}</code></a>
            </React.Fragment>)}
          </>}
          <br /><strong>Description:</strong>
        </p>
        <Html html={html} />
      </section>)}
    </> : <Html html={page.html} />}
    <h2 id="severity">Severity</h2>
    <ul>{page.severity.map(({ id, cvss, anchor }) => <li key={id} id={anchor}>{id}: <Severity cvss={cvss} /></li>)}</ul>
    <h2 id="affected-versions">Affected Versions</h2>
    <ul>{affected.map(({ title, previous }, i) => <li key={i}>
      <strong>{title}</strong> {previous ? `up to and including ${previous}` : '(all versions)'}
    </li>)}</ul>
    <h2 id="fix">Fix</h2>
    {withFix.length > 0 && <>
      <ul>{withFix.map(({ title, fixed }, i) => <li key={i}>
        <strong>{title}</strong> should be updated to version {fixed}
      </li>)}</ul>
      <p>These versions include fixes to the vulnerabilities described above. All prior versions are considered to be affected by these vulnerabilities unless otherwise indicated.</p>
    </>}
    {withoutFix.length > 0 && <>
      <p>As of publication of this advisory, no fixes are available for the following plugins:</p>
      <ul>{withoutFix.map(({ title }, i) => <li key={i}><strong>{title}</strong></li>)}</ul>
      <p><a href="/security/plugins/#unresolved">Learn why we announce these issues.</a></p>
    </>}
    {page.credits.length > 0 && <>
      <h2 id="credit">Credit</h2>
      <p>The Jenkins project would like to thank the reporters for discovering and <a href="/security/#reporting-vulnerabilities">reporting</a> these vulnerabilities:</p>
      <ul>{page.credits.map(([reporter, ids]) => <li key={reporter}><strong>{reporter}</strong> for {[...ids].join(', ')}</li>)}</ul>
    </>}
    {page.resources.length > 0 && <>
      <h2 id="other-resources">Other Resources</h2>
      <ul>{page.resources.map(({ title, url }, i) => <li key={i}><a href={url}>{title}</a></li>)}</ul>
    </>}
  </>;
}

function Advisories({ page }) {
  const years = Map.groupBy(page.advisories, ({ date }) => date.slice(0, 4));
  return <>
    <p>This page lists all security advisories that have been published so far.</p>
    <p>This index is also available as an <a href={page.feedPath}>RSS feed</a>.</p>
    {[...years].map(([year, entries]) => <section key={year}>
      <h2 id={year}>{year}</h2>
      <ul>{entries.map(({ route, title, type, indexDetails, showAffected, core, plugins, components }) => <li key={route}>
        <a href={route}>{title}{year < '2018' && type && ` (${type})`}</a>
        {indexDetails ? <Html html={indexDetails} /> : showAffected && <>
          <ul>
            {core && <li>Affects Jenkins Core</li>}
            {plugins.length > 0 && <li>Affects Plugins: {plugins.map((plugin, i) => <React.Fragment key={i}>
              {i > 0 && ', '}<PluginName plugin={plugin} />
            </React.Fragment>)}</li>}
            {components.map(({ title }, i) => <li key={i}>Affects {title}</li>)}
          </ul>
        </>}
      </li>)}</ul>
    </section>)}
  </>;
}

export function SecurityContent({ page }) {
  if (page.kind === 'security-advisory') return <div className="doc-body"><Advisory page={page} /></div>;
  if (page.kind === 'security-advisories') return <Advisories page={page} />;
  if (page.kind === 'security-issues') return <>
    <p>This page lists all security issues that have been published in security advisories since ca. 2018.</p>
    <ul>{page.issues.map(({ id, route }) => <li key={id}><a href={route}>{id}</a></li>)}</ul>
  </>;
  return <div className="doc-body" dangerouslySetInnerHTML={{ __html: page.html }} />;
}
