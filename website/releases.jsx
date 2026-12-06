import React from 'react';
import { parseFragment, serialize } from 'parse5';
import rssIcon from '../content/images/symbols/rss.svg?raw';
import { cloudProviders } from './releases.mjs';
import { ContributorNote } from './contributor-note.jsx';
import { HeadingPermalink } from './heading-permalink.jsx';

const changeLabels = {
  security: 'Security', rfe: 'Enhancement', 'major rfe': 'Major enhancement',
  bug: 'Bug fix', 'major bug': 'Major bug fix',
};
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

function sourceHtml(html, hrefFor) {
  if (!/<a\b/i.test(html)) return html;
  const fragment = parseFragment(html);
  function rewrite(node) {
    if (node.tagName === 'a') {
      const href = node.attrs.find((attr) => attr.name === 'href');
      if (href) href.value = hrefFor(href.value);
    }
    for (const child of node.childNodes ?? []) rewrite(child);
  }
  rewrite(fragment);
  return serialize(fragment);
}

function References({ change, hrefFor }) {
  const refs = (change.references ?? [change]).flatMap(({ issue, gh_issue: ghIssue, pull, url, title }) => {
    if (issue) return [[`https://issue-redirect.jenkins.io/issue/${issue}`, `JENKINS-${issue}`]];
    if (ghIssue) return [[`https://github.com/jenkinsci/jenkins/issues/${ghIssue}`, `#${ghIssue}`]];
    if (pull) return [[`https://github.com/jenkinsci/jenkins/pull/${pull}`, `#${pull}`]];
    return url ? [[url, title || url]] : [];
  });
  return refs.length > 0 && <span className="app-releases__references">
    {' '}{refs.map(([url, title], index) => <React.Fragment key={`${index}:${url}`}>
      {index > 0 && ', '}<a href={hrefFor(url)}>{title}</a>
    </React.Fragment>)}
  </span>;
}

function Changes({ changes = [], hrefFor }) {
  if (!changes.length) return <p><em>No notable changes in this release.</em></p>;
  const byType = new Map();
  for (const change of changes) {
    if (!byType.has(change.type)) byType.set(change.type, []);
    byType.get(change.type).push(change);
  }
  return [...byType].map(([type, entries]) => {
    const key = type.replace(/\s/g, '');
    return <React.Fragment key={type}>
      <div className={`app-releases__tag app-releases__tag--${key}`}>{changeLabels[type] ?? type}</div>
      <ul className={`app-releases__list app-releases__list--${key}`}>
        {entries.map((change, index) => <li key={index}>
          {/* Change messages contain HTML from checked-in changelog YAML. */}
          <div className="app-changelog__message" dangerouslySetInnerHTML={{ __html: sourceHtml(change.message, hrefFor) }} />
          <References change={change} hrefFor={hrefFor} />
        </li>)}
      </ul>
    </React.Fragment>;
  });
}

function TestedConfigurations({ platforms, jdks }) {
  if (!platforms.length && !jdks.length) return null;
  return <div className="app-releases__tested-configs">
    <div className="app-releases__tested-configs__left">
      <span className="app-releases__tested-configs__label">Tested Configurations:</span>
      {platforms.length > 0 && <span>Platforms: {platforms.join(', ')}</span>}
    </div>
    {jdks.length > 0 && <div className="app-releases__tested-configs__right">JDKs: {jdks.join(', ')}</div>}
  </div>;
}

function Release({ release, lts, entry, preview, showRatings, hrefFor }) {
  const { version, date, banner, changes, configurations,
    lts_baseline: baseline, lts_changes: notable, lts_predecessor: predecessor } = release;
  const root = lts ? '/changelog-stable/' : '/changelog/';
  const headingId = `v${version}`;
  const Heading = entry ? 'h1' : 'h2';
  return <section aria-labelledby={headingId}>
    <div className="app-releases__list__header">
      <div>
        <Heading className="app-releases__item__title" id={headingId}>
          {entry ? `Changelog for ${version}` : preview ? version : <a href={hrefFor(`${root}${version}/`)}>{version}</a>}
        </Heading>
        {date && <div className="app-releases__item__date"><time dateTime={date}>{dateLabel.format(new Date(`${date}T00:00:00Z`))}</time></div>}
      </div>
      {showRatings && <div className="app-status-container" data-release-rating={version} hidden />}
    </div>
    {banner && <div className="app-banner" dangerouslySetInnerHTML={{ __html: sourceHtml(banner, hrefFor) }} />}
    {entry && lts && <a className="app-button app-button--primary app-releases__upgrade-guide"
      href={hrefFor(`/doc/upgrade-guide/${version.slice(0, version.lastIndexOf('.'))}/#upgrading-to-jenkins-lts-${version.replaceAll('.', '-')}`)}>
      <ion-icon name="arrow-up-circle-outline" aria-hidden="true" />
      <span>Looking to upgrade?</span>
      <span className="app-releases__upgrade-guide__description">Check the Upgrade Guide for assistance</span>
    </a>}
    {(entry || lts) && <TestedConfigurations {...configurations} />}
    {notable && baseline && <h3 className="app-releases__notable-changes">Changes since {baseline}</h3>}
    {(changes || !notable) && <div className="app-releases__list__items"><Changes changes={changes} hrefFor={hrefFor} /></div>}
    {notable && <>
      <h3 className="app-releases__notable-changes">{predecessor ? `Notable changes since ${predecessor}` : 'Notable changes'}</h3>
      <div className="app-releases__list__items"><Changes changes={notable} hrefFor={hrefFor} /></div>
    </>}
  </section>;
}

function Changelog({ page, hrefFor }) {
  const { lts, releases, feed, back, preview, historical, showRatings } = page;
  return <>
    <div className="app-app-bar">
      <div className="app-app-bar__content"><h1>{page.metadata.title}</h1></div>
      <div className="app-app-bar__controls">
        {lts && <a className="app-button app-button--primary" href={hrefFor(back ?? '/doc/upgrade-guide/')}>
          <ion-icon name={back ? 'arrow-back-circle-outline' : 'arrow-up-circle-outline'} aria-hidden="true" />
          {back ? 'Back to Recent LTS Changelog' : 'Upgrade Guide'}
        </a>}
        {feed && <a className="app-button app-button--tertiary" href={hrefFor(feed)} aria-label="RSS feed"
          dangerouslySetInnerHTML={{ __html: rssIcon }} />}
      </div>
    </div>
    {preview && <p><strong>This is a preview changelog for the upcoming weekly release.
      {' '}For published weekly releases, see the <a href={hrefFor(back)}>weekly release changelog</a>.
      {' '}For long term support releases, see the <a href={hrefFor('/changelog-stable/')}>LTS changelog</a>.</strong></p>}
    {back && !lts && !preview && <div className="app-banner app-changelog__archive-intro">
      This is the changelog archive. Recent changelogs can be found <a href={hrefFor(back)}>here</a>.
    </div>}
    {showRatings && releases.length > 0 && <p role="status" data-ratings-status />}
    <div className="ratings">
      {releases.map((release) => <Release key={release.version} release={release} lts={lts} preview={preview} showRatings={showRatings} hrefFor={hrefFor} />)}
    </div>
    {historical && <div className="doc-body" dangerouslySetInnerHTML={{ __html: sourceHtml(historical, hrefFor) }} />}
    {!back && <div className="app-banner">
      {lts ? 'The changelog' : 'Changelogs'} of historical releases can be found{' '}
      <a href={hrefFor(lts ? '/changelog-stable-old/' : '/changelog-old/')}>in the {lts ? 'LTS ' : ''}changelog archive.</a>
    </div>}
    {lts && back && <div className="app-banner">
      This is the changelog archive. The changelog for recent releases can be found{' '}
      <a href={hrefFor(back)}>in the main LTS changelog page.</a>
    </div>}
  </>;
}

function Symbol({ name }) {
  return <img src={`/images/symbols/${name}.svg`} alt="" width="24" height="24" />;
}

function DownloadHeading({ as: Heading = 'h2', id, className, children }) {
  return <Heading id={id} className={className}>
    {children}<HeadingPermalink className="download-permalink" id={id} label={children} />
  </Heading>;
}

function Download({ page, hrefFor }) {
  return <>
    <p className="app-description">The Jenkins project produces two release lines: Stable (LTS) and weekly.
      Depending on your organization's needs, one may be preferred over the other.
      See the links below for more information and recommendations about the release lines.</p>
    <div className="app-download-page__release-lines">
      {page.lines.map(({ key, label, changelog, war }) => <React.Fragment key={key}>
        <DownloadHeading id={key === 'weekly' ? 'weekly-releases' : 'stable-lts'} className="h4">
          {key === 'weekly' ? 'Weekly releases' : label}
        </DownloadHeading>
        <p className="app-description">{key === 'lts'
          ? 'Long-Term Support (LTS) release baselines are chosen every 12 weeks from the stream of regular releases. Every 4 weeks we release stable releases which include bug and security fix backports.'
          : 'This release line delivers bug fixes and new features rapidly to users and plugin developers who need them. It is generally delivered on a weekly cadence.'}
        {' '}<a href={hrefFor(`/download/${key}/`)} aria-label={`Learn more about ${label}`}>Learn more…</a></p>
        <div className="details">
          <a className="app-button app-button--primary" href={hrefFor(changelog)}>Changelog</a>
          {key === 'lts' && <a className="app-button" href={hrefFor('/doc/upgrade-guide/')}>Upgrade Guide</a>}
          <a className="app-button" href={`https://get.jenkins.io/${war}/`}>Past Releases</a>
        </div>
      </React.Fragment>)}
    </div>
    <DownloadHeading id="downloading-jenkins">Downloading Jenkins</DownloadHeading>
    <p className="app-description">Jenkins is distributed as WAR files, native packages, installers, and Docker images.
      Follow these installation steps:</p>
    <ol className="app-description">
      <li>Before downloading, please take a moment to review the <a href={hrefFor('/doc/book/installing/#prerequisites')}>Hardware and Software requirements</a> section of the User Handbook.</li>
      <li>Select one of the packages below and follow the download instructions.</li>
      <li>Once a Jenkins package has been downloaded, proceed to the <a href={hrefFor('/doc/book/getting-started/installing/')}>Installing Jenkins</a> section of the User Handbook.</li>
      <li>You may also want to verify the package you downloaded. <a href={hrefFor('/download/verify/')}>Learn more about verifying Jenkins downloads.</a></li>
    </ol>
    <div className="app-download-page__downloads">
      {page.lines.map(({ key, version, war, platforms, checksum, checksumUrl }) => <section key={key}
        className="app-download-page__downloads__item" aria-labelledby={`downloads-${key}`}>
        <DownloadHeading as="h3" id={`downloads-${key}`} className="app-download-page__download-header">
          {`Download Jenkins ${version}${key === 'lts' ? ' LTS' : ''} for:`}
        </DownloadHeading>
        <div className="app-download-page__download-list">
          <div className="app-download-page__war">
            <a className="app-download-page__war-link" href={`https://get.jenkins.io/${war}/${version}/jenkins.war`}>
              <Symbol name="coffee" /> Generic Java package (.war)
            </a>
            <div className="app-download-page__sha256 release-checksum">
              <span><a href={checksumUrl}>SHA-256</a>: <code id={`checksum-${key}`}>{checksum}</code></span>
              <button className="app-button app-button--tertiary copy-button" type="button"
                data-copy-checksum={`checksum-${key}`} aria-label={`Copy SHA-256 checksum for ${version}`}
                data-tooltip="Click to copy" hidden>
                <ion-icon name="copy-outline" aria-hidden="true" /><span className="visually-hidden">Copy</span>
              </button>
              <span role="status" data-copy-status />
            </div>
          </div>
          {platforms.map(({ image, title, href, thirdParty }) => <a className="app-button" key={image} href={hrefFor(href)}>
            <Symbol name={image} />{title}{thirdParty && <span>Third party</span>}
          </a>)}
        </div>
      </section>)}
    </div>
    <p className="app-description">Packages marked third party may not be updated as frequently as packages supported by the Jenkins project directly and may lack the latest security fixes.</p>
    <DownloadHeading id="deploying-jenkins-in-public-cloud" className="app-download-page__cloud-heading">
      Deploying Jenkins in public cloud
    </DownloadHeading>
    <p className="app-description">Many public cloud vendors provide their own Jenkins installation guides and packages.
      The guides provide instructions to deploy, maintain, and upgrade on the specific public cloud.
      Such guides may be used to quickly deploy Jenkins and, in many cases,
      to get a controller preconfigured to be used within the public cloud
      (e.g. bundled plugins, integrations with public cloud services, etc.).</p>
    <div className="app-info-cards app-download-page__cloud-cards">
      {cloudProviders.map(([icon, title, href, color]) => <a className="app-info-cards__item" key={icon} href={hrefFor(href)}
        style={{ '--card-background': color }}>
        <div><Symbol name={icon} /></div><p>{title}</p>
        <span className="app-info-cards__learn-more">Learn more <ion-icon name="arrow-forward-outline" aria-hidden="true" /></span>
      </a>)}
    </div>
    <ContributorNote contributors={page.contributors} />
  </>;
}

function PlatformInstaller({ page }) {
  const { lts, platform } = page;
  const mac = platform === 'macos';
  const formula = lts ? 'jenkins-lts' : 'jenkins';
  const port = lts ? 'stable' : 'devel';
  const commands = mac
    ? [`brew install ${formula}`, `brew services start ${formula}`, `brew services restart ${formula}`, `brew upgrade ${formula}`]
    : ['pkg_add jenkins', 'rcctl start jenkins', 'rcctl restart jenkins'];
  const tasks = [`Install the latest ${lts ? 'LTS' : 'weekly'} version`, 'Start the Jenkins service', 'Restart the Jenkins service', 'Update the Jenkins version'];
  return <>
    {mac ? <>
      <p><a href={`https://formulae.brew.sh/formula/${formula}`}><img alt="Homebrew formula version" src={`https://img.shields.io/homebrew/v/${formula}`} /></a></p>
      <p>Jenkins can be installed using <a href="https://brew.sh/">Homebrew</a>. Homebrew formula:
        {' '}<a href={`https://formulae.brew.sh/formula/${formula}`}>{formula}</a>.</p>
    </> : <p>Jenkins can be installed using <a href="https://man.openbsd.org/pkg_add">pkg_add</a>, the
      {' '}<a href="https://www.openbsd.org/faq/faq15.html#PkgInstall">OpenBSD package manager</a>. Package definition:
      {' '}<a href={`https://cvsweb.openbsd.org/ports/devel/jenkins/${port}`}>jenkins/{port}</a>.</p>}
    <p>This third-party package may be updated less frequently than packages supported directly by the Jenkins project.</p>
    <h2>Sample commands</h2>
    <ul>{commands.map((command, index) => <li key={command}>{tasks[index]}: <code>{command}</code></li>)}</ul>
    <p>After starting the Jenkins service, browse to <a href="http://localhost:8080/">http://localhost:8080/</a> and follow the instructions to complete the installation.</p>
    {mac && <p>For more on the installation process, see <a href="https://www.macminivault.com/installing-jenkins-on-macos/">this guide to installing Jenkins on macOS</a>.</p>}
  </>;
}

function WindowsInstaller({ page, hrefFor }) {
  return <>
    <p>Download hasn&apos;t started? <a id="startDownloadLink" data-start-download="" href={page.download}>Download the Jenkins Windows installer (.msi)</a></p>
    <h2>Microsoft Defender SmartScreen</h2>
    <p>Code signing for the Jenkins MSI installer changed with Jenkins weekly 2.562. The installer is now signed by “LF Open Source LLC” using the Microsoft Artifact Signing Service. Microsoft Defender SmartScreen may display a warning before the installer starts.</p>
    <img src="/images/windows/protected-your-pc-1.png" alt="SmartScreen warning: Windows protected your PC" />
    <p>Select <strong>More info</strong> to see the publisher. If the installer is the one you intended to download and the publisher is correct, select <strong>Run anyway</strong>.</p>
    <img src="/images/windows/protected-your-pc-2.png" alt="SmartScreen dialog showing the publisher and the Run anyway button" />
    <p>Follow the <a href={hrefFor('/doc/book/installing/windows/')}>Windows installation guide</a> to complete the installation.</p>
    <h2>Changing boot configuration</h2>
    <p>Jenkins runs at <a href="http://localhost:8080/">http://localhost:8080/</a> by default. Edit <code>jenkins.xml</code> in the installation directory to change the port or other boot parameters, such as JVM options and HTTPS configuration.</p>
    <h2>Starting and stopping the service</h2>
    <p>Jenkins is configured to start as a Windows service on boot. Use the Windows service manager or the <code>sc</code> command to start or stop it manually.</p>
    <h2>Inheriting your existing Jenkins installation</h2>
    <p>To use your existing Jenkins data, copy your old data directory into the new <code>JENKINS_HOME</code> directory.</p>
    <h2>See also</h2>
    <ul>{[['iis', 'Internet Information Services (IIS)'], ['nginx', 'nginx'], ['apache', 'Apache']].map(([proxy, label]) =>
      <li key={proxy}><a href={hrefFor(`/doc/book/system-administration/reverse-proxy-configuration-${proxy}/`)}>Running Jenkins behind {label}</a></li>)}</ul>
  </>;
}

export function ReleaseContent({ page, hrefFor }) {
  switch (page.kind) {
    case 'release-download':
      return <Download page={page} hrefFor={hrefFor} />;
    case 'release-changelog':
      return <Changelog page={page} hrefFor={hrefFor} />;
    case 'release-entry':
      return <>
        <div className="app-changelog__back"><a className="app-back-link" href={hrefFor(page.lts ? '/changelog-stable/' : '/changelog/')}>Back to changelog</a></div>
        {page.showRatings && <p role="status" data-ratings-status />}
        <Release release={page.release} lts={page.lts} entry showRatings={page.showRatings} hrefFor={hrefFor} />
      </>;
    case 'release-platform':
      return <PlatformInstaller page={page} />;
    case 'release-windows':
      return <WindowsInstaller page={page} hrefFor={hrefFor} />;
    case 'release-document':
      return <div className="doc-body" dangerouslySetInnerHTML={{ __html: sourceHtml(page.html, hrefFor) }} />;
    default:
      return null;
  }
}
