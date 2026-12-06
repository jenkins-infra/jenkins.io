import React from 'react';

export function HeadingPermalink({ id, label, className }) {
  return <a className={className} href={`#${id}`} aria-label={`Permalink to ${label}`}>
    <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 1 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 1 0 6 6l2-2" />
    </svg>
  </a>;
}
