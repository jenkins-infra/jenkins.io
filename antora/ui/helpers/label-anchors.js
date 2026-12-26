module.exports = (html) => String(html).replace(/<h([1-6])[^>]*>(.*?)<a class="anchor"(?=[^>]*><\/a><\/h\1>)/g,
  (heading, level, title) => `${heading} aria-label="Permalink to ${title.replace(/<[^>]*>/g, '').replaceAll('"', '&quot;')}"`)
