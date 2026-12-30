import React from 'react';

function Outline({ entries }) {
  return <ul>{entries.map(({ id, title, children }) => <li key={id}>
    <a href={`#${encodeURIComponent(id)}`}>{title}</a>
    {children.length > 0 && <Outline entries={children} />}
  </li>)}</ul>;
}

export function ProjectSidebar({ sidebar, hrefFor }) {
  return <aside className="app-project-sidebar" aria-label="Page navigation and related posts">
    <div className="app-project-sidebar__inner">
      {sidebar.outline.length > 0 && <nav aria-labelledby="project-outline-title">
        <h2 id="project-outline-title">On this page</h2>
        <Outline entries={sidebar.outline} />
      </nav>}
      {sidebar.connections.length > 0 && <section aria-labelledby="project-connect-title">
        <h2 id="project-connect-title">Connect</h2>
        <ul>{sidebar.connections.map(({ label, href }) => <li key={label}><a href={hrefFor(href)}>{label}</a></li>)}</ul>
      </section>}
      {sidebar.recent.length > 0 && <section aria-labelledby="project-recent-posts-title">
        <h2 id="project-recent-posts-title">Recent Blog Posts</h2>
        <ul>{sidebar.recent.map(({ route, metadata }) => <li key={route}><a href={hrefFor(route)}>{metadata.title}</a></li>)}</ul>
      </section>}
    </div>
  </aside>;
}
