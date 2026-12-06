import React from 'react';

const formatDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const archivePath = (root, index) => index ? `${root}page/${index + 1}.html` : root;

function Avatar({ author, profile = false }) {
  return <span className={`app-avatar${profile && author.avatar ? ' app-avatar-image' : ''}`} aria-hidden="true">
    {author.avatar && <img className="app-avatar__image" src={`/${author.avatar}`} loading="lazy" alt="" />}
  </span>;
}

function AuthorLinks({ authors, compact = false }) {
  return authors.map((author) => <a key={author.id} className="app-author-link" href={author.route}
    aria-label={compact ? author.name : undefined} data-user-name={compact ? author.name : undefined}>
    <Avatar author={author} />{!compact && <span>{author.name}</span>}
  </a>);
}

function PostByline({ post }) {
  const compact = post.authors.length > 1;
  return <div className={`app-card__details__authors${compact ? ' app-card__details__authors--compact' : ''}`}>
    <AuthorLinks authors={post.authors} compact={compact} />
    <time dateTime={post.published}>{formatDate.format(new Date(post.published))}</time>
  </div>;
}

export function BlogCards({ posts }) {
  return <ul className="app-cards">
    {posts.map((post) => (
      <li key={post.route} className="app-card">
        <a href={post.route}>
          <div className="app-card__preview">
            {post.previewImage && <img src={post.previewImage} loading="lazy" alt="" />}
          </div>
          <h2 className="app-card__title">{post.metadata.title}</h2>
          <p className="app-card__teaser">{post.teaser}</p>
        </a>
        <div className="app-card__details">
          <PostByline post={post} />
        </div>
      </li>
    ))}
  </ul>;
}

function IconLink({ icon, title, href, share }) {
  return <a href={href} className="app-button app-button--tertiary" aria-label={title}
    data-tooltip={title} rel={share ? 'noreferrer nofollow' : undefined}>
    <img src={`/images/symbols/${icon}.svg`} alt="" width="18" height="18" />
  </a>;
}

function AuthorProfile({ author, archive }) {
  return <div className="app-author">
    <Avatar author={author} profile />
    <div className="app-author__content">
      {archive ? <h1 className="app-author__name">{author.name}</h1>
        : <p className="app-author__name"><a href={author.route}>{author.name}</a></p>}
      {author.html ? <div dangerouslySetInnerHTML={{ __html: author.html }} /> : <p>This author has no biography defined.</p>}
    </div>
  </div>;
}

function BlogPost({ page, canonical }) {
  const url = encodeURIComponent(canonical);
  const title = encodeURIComponent(page.metadata.title);
  const message = encodeURIComponent(`${page.metadata.title} ${canonical}`);
  const topic = page.metadata.links?.discourse;
  const topicId = typeof topic === 'string' ? topic.match(/(?:^|\/)(\d+)\/?$/)?.[1] : null;
  return <article className="app-post-page">
    <div className="app-!-display-flex"><a className="app-back-link" href="/blog/">Back to blog</a></div>
    <h1>{page.metadata.title}</h1>
    <div className="post-attrs">
      <PostByline post={page} /><span>{page.readingTime} min read</span>
      <div className="app-social-media-buttons__container share-buttons__container">
        <span>Share</span>
        <ul className="app-social-media-buttons">
          {[
            ['x', 'X', `https://twitter.com/intent/tweet?text=${title}&url=${url}`],
            ['linkedin', 'LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${url}`],
            ['mastodon', 'Mastodon', `https://mastodon.social/share?text=${message}`],
            ['bluesky', 'Bluesky', `https://bsky.app/intent/compose?text=${message}`],
          ].map(([icon, label, href]) => <li key={icon}><IconLink icon={icon} title={`Share on ${label}`} href={href} share /></li>)}
        </ul>
      </div>
    </div>
    <div className="blog-content doc-body" dangerouslySetInnerHTML={{ __html: page.html }} />
    {page.tags.length > 0 && <ul className="app-tags" aria-label="Tags">
      {page.tags.map(({ name, route }) => <li key={route}><a className="app-tags__tag" href={route}>{name}</a></li>)}
    </ul>}
    {page.authors.length > 0 && <section aria-labelledby="about-the-author">
      <h2 id="about-the-author">About the {page.authors.length > 1 ? 'authors' : 'author'}</h2>
      {page.authors.map((author) => <AuthorProfile key={author.id} author={author} />)}
    </section>}
    {topic && <section aria-label="Discuss">
      <strong>Discuss</strong>{' '}
      <a href={topicId ? `https://community.jenkins.io/t/${topicId}` : 'https://community.jenkins.io/'}>Jenkins community forum</a>
      <div id="discourse-comments" data-discourse-topic={topicId ?? ''} data-discourse-url={canonical} />
    </section>}
  </article>;
}

function Pagination({ page }) {
  const pages = Array.from({ length: page.count }, (_, i) => archivePath(page.archiveRoot, i));
  const visible = pages.map((_, i) => i).filter((i) => i < 2 || i >= pages.length - 2 || Math.abs(i - page.index) <= 1);
  return <nav aria-label="Blog pagination">
    <ul className="app-pagination">
      {page.previous && <li><a className="app-button app-button--tertiary" rel="prev" href={page.previous} aria-label="Previous page">←</a></li>}
      {visible.map((i, index) => <React.Fragment key={i}>
        {index > 0 && i - visible[index - 1] > 1 && <li aria-hidden="true">…</li>}
        <li><a className={`app-button app-button--tertiary app-pagination__page-link${i === page.index ? ' app-pagination__page-link__current' : ''}`}
          href={pages[i]} aria-current={i === page.index ? 'page' : undefined}>{i + 1}</a></li>
      </React.Fragment>)}
      <li hidden><select aria-label="Jump to page" data-blog-navigation="" defaultValue={page.route}>
        {pages.map((href, i) => <option key={href} value={href}>Page {i + 1}</option>)}
      </select></li>
      {page.next && <li><a className="app-button app-button--tertiary" rel="next" href={page.next} aria-label="Next page">→</a></li>}
    </ul>
  </nav>;
}

export function BlogContent({ page, canonical }) {
  if (page.kind === 'post') return <BlogPost page={page} canonical={canonical} />;
  if (page.kind === 'blog-authors') return <>
    <h1>{page.metadata.title}</h1>
    <ul className="author-list">{page.authors.map((author) => <li key={author.route}><AuthorLinks authors={[author]} /></li>)}</ul>
  </>;
  return <>
    {page.profile ? <AuthorProfile author={page.profile} archive /> : <>
      {page.index > 0 && <p className="blog-date">Page {page.index + 1}</p>}
      <div className="app-app-bar">
        <div className="app-app-bar__content"><h1><a href="/blog/">The Jenkins Blog</a></h1></div>
        <div className="app-app-bar__controls">
          <label className="blog-tag-select" hidden><ion-icon name="pricetag-outline" aria-hidden="true" />
            <select aria-label="Filter by tag" id="tag-switcher" data-blog-navigation="" defaultValue={page.selectedTag?.route ?? '/blog/'}>
              <option value="/blog/">All</option>
              <optgroup label="Tags">{page.tags.map(({ name, route }) => <option key={route} value={route}>{name}</option>)}</optgroup>
            </select>
          </label>
          <IconLink icon="rss" title="Jenkins Blog RSS" href="/rss.xml" />
          <IconLink icon="x" title="Jenkins on X" href="https://twitter.com/jenkinsci" />
          <a className="app-button app-button--tertiary" href="/blog/authors/">Contributors</a>
        </div>
      </div>
      <noscript><details><summary>Browse tags</summary><ul className="app-tags">
        {page.tags.map(({ name, route }) => <li key={route}><a href={route}>{name}</a></li>)}
      </ul></details></noscript>
    </>}
    {page.entries.length ? <BlogCards posts={page.entries} /> : <p>There are no blog posts by this author yet.</p>}
    {page.count > 1 && <Pagination page={page} />}
    {page.events && <section className="app-events-container">
      <h2 className="app-events__heading">Upcoming events</h2>
      <ul className="app-events">{page.events.map(({ title, start, location, link, body }) =>
        <li className="app-event" key={link}><a href={link}>
          <h3 className="app-event__title">{title}</h3><p className="app-event__teaser">{body}</p>
          <div className="app-event__details"><time dateTime={new Date(start).toISOString()}>{formatDate.format(start)}</time><span>{location}</span></div>
        </a></li>)}</ul>
    </section>}
  </>;
}
