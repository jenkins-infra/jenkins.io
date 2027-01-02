const spellings = ['AI', 'JAM', 'JCasC', 'JenkinsWorld', 'Jenkinsistheway', 'LLM',
  'Pipeline-Authoring', 'RAG', 'SIG', 'VSCode'];

export const blogTagAliases = new Map(spellings.map((tag) =>
  [`/blog/tags/${tag}/`, `/blog/tags/${tag.toLowerCase()}/`]));

export function resolveBlogTagAlias(pathname) {
  return blogTagAliases.get(pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/'));
}

export function nginxBlogTagAliases() {
  const rules = [...blogTagAliases].map(([source, target]) =>
    `rewrite ^${source.slice(0, -1)}(?:/index\\.html|/)?$ ${target} permanent;`);
  return `# Generated case-sensitive redirects for legacy blog tags.\n${rules.join('\n')}\n`;
}
