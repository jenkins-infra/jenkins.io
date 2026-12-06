// Preserve the relative URLs in the legacy Font Awesome stylesheet.
export const asciidocIconAssets = [
  'css/font-awesome.min.css',
  ...['eot', 'woff2', 'woff', 'ttf', 'svg'].map((extension) => `fonts/fontawesome-webfont.${extension}`),
];
