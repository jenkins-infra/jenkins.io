const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function aliasPolicy({ latest, lines, retiredLines }) {
  const version = /^2\.\d+$/;
  const active = new Map(lines.map((line) => {
    if (!version.test(line.line) || line.home !== `/doc/lts/${line.line}/` ||
        !line.patches.every((patch) => patch.startsWith(`${line.line}.`) && /^2\.\d+\.\d+$/.test(patch)) ||
        !Object.entries(line.routes).every(([key, path]) => /^(?:[A-Za-z0-9._-]+\/)*$/.test(key) &&
          !key.split('/').some((part) => part === '.' || part === '..') && path === line.home + key)) {
      throw new Error(`Invalid LTS route manifest for ${line.line}`);
    }
    return [line.line, line];
  }));
  if (!active.has(latest) || active.size !== lines.length ||
      retiredLines.some((line) => !version.test(line) || active.has(line))) {
    throw new Error('Invalid active or retired LTS lines');
  }
  const aliases = new Map();
  for (const { line, patches } of lines) {
    for (const name of [`${line}.x`, ...patches]) aliases.set(name, line);
  }
  return { active, aliases, retired: new Set(retiredLines), latest };
}

export function createLtsAliasResolver(inventory) {
  const { active, aliases, retired, latest } = aliasPolicy(inventory);
  return (pathname) => {
    const normalized = pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
    const match = /^\/doc\/lts\/((2\.\d+)(?:\.(?:\d+|x))?)\/(.*)$/.exec(normalized);
    if (!match) return;
    const [, name, line, page] = match;
    const target = active.get(aliases.get(name) ?? (retired.has(line) ? latest : undefined));
    if (target) return target.routes[page] ?? target.home;
  };
}

export function nginxLtsAliases(inventory) {
  const { active, aliases, retired, latest } = aliasPolicy(inventory);
  const prefixes = [...aliases].map(([name, target]) => `  ~^/doc/lts/${escapeRegex(name)}(?:/|$) ${target};`);
  if (retired.size) {
    prefixes.push(`  ~^/doc/lts/(?:${[...retired].map(escapeRegex).join('|')})(?:\\.(?:\\d+|x))?(?:/|$) ${latest};`);
  }
  const pages = [...active].flatMap(([line, { routes }]) =>
    Object.entries(routes).filter(([key]) => key).map(([key, destination]) =>
      `  ~^${escapeRegex(line)}:${escapeRegex(key.slice(0, -1))}(?:/index\\.html|/)?$ ${destination};`));
  return {
    http: `# Generated from the Antora LTS route manifest.
map $uri $jenkins_lts_alias_line {
  default "";
${prefixes.join('\n')}
}

map $uri $jenkins_lts_alias_page {
  default "";
  ~^/doc/lts/[^/]+/(?<jenkins_lts_page>.*)$ $jenkins_lts_page;
}

map "$jenkins_lts_alias_line:$jenkins_lts_alias_page" $jenkins_lts_alias_destination {
  default "";
${pages.join('\n')}
${[...active].map(([line, { home }]) => `  ~^${escapeRegex(line)}: ${home};`).join('\n')}
}

map $uri $jenkins_lts_unknown_version {
  # Reevaluate $uri when nginx internally redirects to the custom error page.
  volatile;
  default 0;
  ~^/doc/lts/(?:${[...active.keys()].map(escapeRegex).join('|')})(?:/|$) 0;
  ~^/doc/lts/[0-9] 1;
}
`,
    server: `# Include at server scope before other rewrites.
absolute_redirect off;
if ($jenkins_lts_alias_destination != "") {
  return 302 $jenkins_lts_alias_destination$is_args$args;
}
if ($jenkins_lts_unknown_version) {
  return 404;
}
`,
  };
}
