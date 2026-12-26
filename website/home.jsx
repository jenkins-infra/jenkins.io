import React from 'react';
import { BlogCards } from './blog.jsx';
import { ContributorNote } from './contributor-note.jsx';

const features = [
  ['cicd', 'git-pull-request-outline', 'Continuous Integration and Continuous Delivery', 'As an extensible automation server, Jenkins can be used as a simple CI server or turned into the continuous delivery hub for any project.'],
  ['install', 'download-outline', 'Easy installation', 'Jenkins is a self-contained Java-based program, ready to run out-of-the-box, with packages for Windows, Linux, macOS and other Unix-like operating systems.'],
  ['settings', 'options-outline', 'Easy configuration', 'Jenkins can be easily set up and configured via its web interface, which includes on-the-fly error checks and built-in help.'],
  ['ecosystem', 'apps-outline', 'Plugins', 'With 2300+ community contributed plugins, Jenkins integrates with practically every tool in the continuous integration and delivery toolchain.'],
  ['extend', 'extension-puzzle-outline', 'Extensible', 'Jenkins can be extended via its plugin architecture, providing nearly infinite possibilities for what Jenkins can do.'],
  ['distributed', 'git-network-outline', 'Distributed', 'Jenkins can easily distribute work across multiple machines, helping drive builds, tests and deployments across multiple platforms faster.'],
];

function ProjectCarousel({ slides, hrefFor }) {
  return (
    <section id="highlights" className="home-carousel" aria-label="Project highlights" aria-roledescription="carousel"
      style={{ backgroundImage: 'url(/images/cdf/cdf-background-wide.jpg)' }} data-home-carousel="">
      <div className="container">
        {slides.map(({ title, text, href, image, height, cta, ctaHref }, index) => (
          <article key={title} className="home-slide" data-slide="" aria-label={`${index + 1} of ${slides.length}: ${title}`}>
            <div>
              <a href={hrefFor(href)}><h2>{title}</h2><p>{text}</p></a>
              {cta && ctaHref && <a className="app-button" href={hrefFor(ctaHref)}>{cta}</a>}
            </div>
            {image && <a href={hrefFor(href)} aria-label={`Read more: ${title}`}>
              <img src={`/${image}`} style={{ height }} alt="" loading={index === 0 ? undefined : 'lazy'} />
            </a>}
          </article>
        ))}
      </div>
      <div data-carousel-controls="" hidden>
        <button className="home-carousel-icon home-carousel-prev" type="button" data-step="-1" aria-label="Previous slide">
          <span aria-hidden="true">&#8249;</span>
        </button>
        <button className="home-carousel-icon home-carousel-next" type="button" data-step="1" aria-label="Next slide">
          <span aria-hidden="true">&#8250;</span>
        </button>
        <div className="home-carousel-indicators">
          {slides.map(({ title }, index) => <button key={title} type="button" data-slide-to={index} aria-label={`Go to slide ${index + 1}: ${title}`} />)}
          <button className="home-carousel-icon" type="button" data-carousel-pause="" aria-label="Pause slideshow">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path className="home-carousel-play-icon" d="M8 5v14l11-7z" />
              <path className="home-carousel-pause-icon" d="M7 5h4v14H7zm6 0h4v14h-4z" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}

export function HomeContent({ page, hrefFor }) {
  return (
    <>
      <section className="banner-container">
        <div className="skew" />
        <div className="container py-4">
          <div className="row align-items-center justify-content-center">
            <div className="col-md-5 col-lg-4">
              <img className="home-logo" src="/images/logos/jenkins/jenkins.svg" alt="Jenkins logo" width="256" />
            </div>
            <div className="col-md-5 col-lg-4">
              <h1 className="page-title">Jenkins</h1>
              <p><strong>Build great things at any scale</strong></p>
              <p>The leading open source automation server, Jenkins provides hundreds of plugins to support building, deploying and automating any project.</p>
              <div className="site-actions"><a className="app-button app-button--primary" href={hrefFor('/download/')}>Download</a><a className="app-button" href={hrefFor('/doc/')}>Documentation</a></div>
            </div>
          </div>
        </div>
      </section>
      <ProjectCarousel slides={page.highlights} hrefFor={hrefFor} />
      <section id="feature-list-segment" className="segment" aria-labelledby="features">
        <h2 id="features" className="visually-hidden">What you can do with Jenkins</h2>
        <div className="container">
          <div className="row chunks features uniform-height">
            {features.map(([kind, icon, title, text]) => <div className="col-md-6 col-lg-4" key={kind}>
              <article className={`box ${kind}`}><ion-icon name={icon} aria-hidden="true" /><h3 className="h5">{title}</h3><p>{text}</p></article>
            </div>)}
          </div>
        </div>
      </section>
      <section className="container my-5" aria-label="Introduction to Jenkins">
        <iframe className="home-video" src="https://www.youtube-nocookie.com/embed/_MXtbjwsz3A" title="Jenkins introduction video" loading="lazy" allowFullScreen />
      </section>
      <section className="container my-5" aria-labelledby="recent-posts">
        <h2 id="recent-posts" className="app-events__heading">Recent posts</h2>
        <BlogCards posts={page.posts} />
        <a href="/blog/">All blog posts</a>
      </section>
      <section className="sponsorblock-wrapper" aria-labelledby="supporters">
        <div id="sponsorsblock" className="container">
          <h2 id="supporters" className="visually-hidden">Supporters</h2>
          <div className="sponsors"><p>We thank the following organizations for their major commitments to support the Jenkins project.</p>
            <ul>{page.supporters.filter(({ logo }) => logo).map(({ name, url, logo }) => <li key={name}>
              <a href={url}><img alt={name} src={`/images/sponsors/${logo}`} loading="lazy" /></a>
            </li>)}</ul>
          </div>
          <div className="supporters"><p>We thank the following organizations for their support of the Jenkins project through free and/or open source licensing programs.</p>
            <ul>{page.supporters.filter(({ logo }) => !logo).map(({ name, url }) => <li key={name}><a href={url}>{name}</a></li>)}</ul>
          </div>
        </div>
      </section>
      <ContributorNote contributors={page.contributors} />
    </>
  );
}
