export function legacyDestination(links, language, current) {
  const locale = language?.toLowerCase();
  const match = links.find(({ hreflang }) => hreflang && (locale === hreflang || locale?.startsWith(`${hreflang}-`)));
  const destination = new URL((match ?? links[0]).href, current);
  if (destination.origin === current.origin) {
    destination.search ||= current.search;
    destination.hash ||= current.hash;
  }
  return destination;
}

if (typeof document !== 'undefined') {
  const links = [...document.querySelectorAll('main a[href]')];
  window.location.replace(legacyDestination(links, navigator.language, new URL(window.location.href)));
}
