import React from 'react';
import { issueLinks } from './issue-chooser.mjs';
import { HeadingPermalink } from './heading-permalink.jsx';

const contributionCards = [
  ['Connect', 'blue', '/participate/connect/', 'Join our communication channels and help spread the word.'],
  ['Meet', 'green', '/participate/meet/', 'Meet other users by organizing or attending events and meetups.'],
  ['Code', 'yellow', '/participate/code/', 'Contribute to Jenkins plugins and components.'],
  ['Help', 'orange', '/participate/help/', 'Help others get the most out of Jenkins.'],
  ['Translate', 'purple', '/doc/developer/internationalization/', 'Improve support for languages other than English.'],
  ['Test', 'pink', '/participate/test/', 'Prevent regressions by contributing automated tests.'],
  ['Document', 'cyan', '/participate/document/', 'Improve the documentation so others can get started.'],
  ['Design', 'indigo', '/participate/design/', 'Help improve the Jenkins user experience.'],
  ['Review', 'brown', '/participate/review-changes/', 'Review changes to code or documentation.'],
  ['Donate', 'yellow', '/donate/', 'Support the project financially.'],
];

export const compatibilityKinds = new Set([
  'artwork', 'awards', 'books', 'mailing-lists', 'participate', 'issue-chooser',
  'plugin-frame', 'plugin-template', 'download-template',
]);

const titleId = (name) => name.toLowerCase().trim().replace(/\s+/g, '-').replace(/^-|-$/g, '');
const image = (path) => `/images/${path}`;
const article = (html) => <div className="doc-body" dangerouslySetInnerHTML={{ __html: html }} />;

function ArtworkHeading({ as: Heading = 'h2', children }) {
  const id = titleId(children);
  return <Heading id={id}>{children}<HeadingPermalink className="artwork-permalink" id={id} label={children} /></Heading>;
}

function Artwork({ logos, hrefFor }) {
  const license = <a href="https://creativecommons.org/licenses/by-sa/3.0/">Creative Commons Attribution-ShareAlike 3.0 Unported License</a>;
  return <>
    <p>The original Jenkins logo was created by our friends at <a href="https://frontside.com">Frontside.</a> Special thanks to <a href="https://github.com/cowboyd">Charles Lowell</a> for his efforts championing the logo&apos;s original design. Usage guidelines for the original logo can be found on our <a href={hrefFor('/press/')}>Press</a> page. This page simply catalogues the many clever variations of Jenkins created by members of the Jenkins community.</p>
    <p>These images are also available in various sizes and SVG formats online, or as a zip file. These are licensed under the {license}. Under the terms of this license, you must include an attribution to the Jenkins project, with a link (<a href={hrefFor('/')}>https://jenkins.io/</a>), if you display these logos or derivatives thereof.</p>
    <hr />
    <div className="artwork-container"><div className="row">
      {logos.map((logo) => <div className="col-12 col-md-6 col-lg-4" key={logo.url}>
        <section className="logo-card">
          <ArtworkHeading as="h3">{logo.name}</ArtworkHeading>
          <a href={hrefFor(image(logo.url))}>
            <img className="logo-thumb" src={hrefFor(image(logo.url_256 || logo.vector || logo.url))} alt={logo.name} />
          </a>
          <p>
            {logo.credit && <>Created by {logo.credit_url ? <a href={logo.credit_url}>{logo.credit}</a> : logo.credit}</>}
            {logo.source && <><br />{logo.source_url ? <a href={logo.source_url}>{logo.source}</a> : logo.source}</>}
            {logo.vector && <><br /><small><a href={hrefFor(image(logo.vector))}>SVG format</a></small></>}
          </p>
        </section>
      </div>)}
    </div></div>
    <hr />
    <ArtworkHeading>3D model</ArtworkHeading>
    <p>3D version of Mr. Jenkins is available to print yourself, <a href="https://drive.google.com/file/d/1tdPch-TKVF6T7w3Et9aVYRnE-fRtm3cR/view?usp=sharing">the data is here.</a></p>
    <p>As per the license of the original artwork, the 3D data model is under the same {license}. The 3D logo design is by <a href="https://www.fast-d.com/search/engineers/2798">akiki.</a></p>
    <hr />
    <ArtworkHeading>HeroForge 3D model</ArtworkHeading>
    <p>The HeroForge 3D version of Mr.Jenkins is <a href="https://www.heroforge.com/load_config%3D13211607/">available here</a> for order. If you want to print your own, HeroForge provides STL for purchase.</p>
    <p>As per the license of the original artwork, the 3D data model is under the same {license}. The 3D logo design is by <a href="https://www.linkedin.com/in/w-douglas-west-0856094/">D. West.</a></p>
    <hr />
    <ArtworkHeading as="h3">Adding a Logo</ArtworkHeading>
    <p>In order to add a new logo, please refer to the <a href="https://github.com/jenkins-infra/jenkins.io/blob/master/CONTRIBUTING.adoc#adding-a-logo">CONTRIBUTING guidelines.</a></p>
  </>;
}

export function CompatibilityContent({ page, hrefFor }) {
  switch (page.kind) {
    case 'artwork': return <Artwork logos={page.logos} hrefFor={hrefFor} />;
    case 'awards': return <>
      <p className="app-description">Highlighting the milestones and achievements of Jenkins.</p>
      {page.awards.map(({ title, url, image: path, description, quote }, i) => <section className="award-item" key={i}>
        <div className="award-item__icon"><img width="96" src={image(path || 'logos/jenkins/jenkins.svg')} alt="" loading="lazy" /></div>
        <div className="award-item__content">
          <h2 className="award-title">{url ? <a className="text-decoration-none" href={url}>{title}</a> : title}</h2>
          {description && <p className="award-description">{description}</p>}
          {quote && <blockquote className="award-quote"><p className="mb-0">{quote}</p></blockquote>}
        </div>
      </section>)}
    </>;
    case 'books': return <>
      {article(page.intro)}
      {page.books.map(({ title, url, author, authors, publisher, publication_year, description, quote, image: path }) =>
        <section className="compatibility-book" key={title}>
          <div>
            <h2>{url ? <a href={url}>{title}</a> : title}</h2>
            {(authors || author) && <p><strong>Authored by {Array.isArray(authors) ? authors.join(', ') : authors || author}</strong></p>}
            {publisher && <p><strong>Published by {publisher}, {publication_year}</strong></p>}
            {description && <p>{description}</p>}
            {quote && <blockquote>{quote}</blockquote>}
          </div>
          {path && <img src={image(path)} alt={`Cover of ${title}`} loading="lazy" />}
        </section>)}
    </>;
    case 'mailing-lists': return <>
      {article(page.intro)}
      {page.groups.map(([title, groups]) => <section key={title}>
        <h2>{title}</h2>
        {groups.map(({ name, html }) => <section key={name}>
          <h3><a href={`mailto:${name}@googlegroups.com`}>{name}@googlegroups.com</a></h3>
          {article(html)}
          {name !== 'jenkinsci-board' && <p>
            <a href={`https://groups.google.com/group/${name}/topics`}>archive</a>{' | '}
            <a href={`mailto:${name}+subscribe@googlegroups.com`}>subscribe</a>{' | '}
            <a href={`mailto:${name}+unsubscribe@googlegroups.com`}>unsubscribe</a>
          </p>}
        </section>)}
      </section>)}
    </>;
    case 'participate': return <>
      <p className="app-description">{page.metadata.description}</p>
      <div className="app-info-cards app-info-cards--four-column app-info-cards--square">
        {contributionCards.map(([title, color, route, description]) => <a className="app-info-cards__item"
          href={hrefFor(route)} key={route} style={{ '--card-background': `var(--${color})` }}>
          <h2>{title}</h2><p>{description}</p><span className="app-info-cards__learn-more">Learn more &rarr;</span>
        </a>)}
      </div>
      <p><strong>Help and feedback.</strong> Contact the <a href="https://app.gitter.im/#/room/#jenkinsci_newcomer-contributors:gitter.im">Newcomer</a> or <a href="https://app.gitter.im/#/room/#jenkinsci_advocacy-and-outreach-sig:gitter.im">Advocacy and Outreach SIG</a> channel, or watch the <a href="https://www.youtube.com/playlist?list=PLN7ajX_VdyaMsvHNW5JGlGdgJzqJ7Q5Mr">Contributing to Jenkins playlist</a>.</p>
    </>;
    case 'issue-chooser': {
      const links = issueLinks();
      return <>
        <p>Choose the kind of issue you would like to report. Please read the <a href={hrefFor('/participate/report-issue/')}>issue reporting guidelines</a> first.</p>
        <div className="compatibility-grid">
          {[
            ['bug', 'red', 'Bug', 'Report that something is broken.'],
            ['rfe', 'indigo', 'Improvement', 'Request a new feature or improvement.'],
            ['security', 'orange', 'Security Issue', <>Report a security issue privately. <a href={hrefFor('/security/reporting/')}>Learn more</a>.</>],
          ].map(([kind, color, title, description]) => <section className="issue-option" key={kind} style={{ '--issue-color': `var(--${color})` }}>
            <h2>{title}</h2><p>{description}</p>
            <a id={`link-${kind}`} className="app-button" href={links[kind]} aria-label={`Continue: ${title}`}>Continue</a>
          </section>)}
        </div>
      </>;
    }
    case 'plugin-frame': return <div id="grid-box" />;
    case 'plugin-template': return <div id="grid-box">{'{{ content }}'}</div>;
    case 'download-template': return <div className="container">
      <h1 className="mt-3">{'{{ title }}'}</h1>
      <div className="subtitle mb-2">{'{{ subtitle }}'}</div>
      <ul className="artifact-list">{'{{ content }}'}</ul>
    </div>;
  }
}
