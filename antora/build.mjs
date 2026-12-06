import generateSite from '@antora/site-generator'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse, stringify } from 'yaml'
import { compile } from 'sass'
import { stageLine, escapeHtml } from './stage.mjs'
import { asciidocIconAssets } from '../scripts/asciidoc-icon-assets.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = realpathSync(resolve(here, '..'))
const changelog = 'content/_data/changelogs/lts.yml'
const notesPath = 'content/_data/upgrades'
const workRoot = join(here, '.work')
const marker = '.jenkins-antora-output'
const usage = 'Usage: node antora/build.mjs [--output-dir <directory>] [--check-pins]'

function git(...args) {
  return execFileSync('git', args, { cwd: repo, maxBuffer: 64 * 1024 * 1024 })
}

function readGit(commit, path) {
  return git('show', `${commit}:${path}`)
}

function extract(commit, directory, ...paths) {
  mkdirSync(directory, { recursive: true })
  execFileSync('tar', ['-xf', '-', '-C', directory], { input: git('archive', commit, ...paths) })
}

function releasesAt(commit) {
  return parse(readGit(commit, changelog).toString())
}

function selectLines(releases) {
  return releases.filter(({ version }) => /^2\.\d+\.1$/.test(version))
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.version.split('.')[1]) - Number(a.version.split('.')[1]))
    .slice(0, 10)
    .map(({ version, date }) => ({ line: version.slice(0, -2), date }))
}

function checkPins({ releaseSource, lines }, releases) {
  if (!/^[a-f0-9]{40}$/.test(releaseSource) || lines.length !== 10 ||
      JSON.stringify(lines.map(({ line, date }) => ({ line, date }))) !== JSON.stringify(selectLines(releases))) {
    throw new Error('LTS manifest does not match the newest ten .1 releases in the tracked changelog')
  }
  for (const { line, date, commit } of lines) {
    const candidate = git('rev-list', '--first-parent', '-1', `--before=${date}T23:59:59Z`, releaseSource).toString().trim()
    if (!candidate || candidate !== commit) throw new Error(`Update pin for ${line}: expected ${candidate || 'a full Git history'}`)
  }
}

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

function checkDestination(path) {
  // Resolve existing ancestors as well, so a symlink cannot point at a source or production tree.
  let ancestor = path
  while (!existsSync(ancestor)) ancestor = dirname(ancestor)
  if (realpathSync(ancestor) !== ancestor) throw new Error(`Output traverses a symlink: ${ancestor}`)
  if (path === repo || repo.startsWith(`${path}${sep}`) ||
      (path.startsWith(`${repo}${sep}`) &&
       !path.startsWith(`${repo}${sep}build${sep}`) &&
       !path.startsWith(`${workRoot}${sep}output-`))) {
    throw new Error('Use a dedicated output directory under build/ or outside the repository')
  }
  if (existsSync(path) && readdirSync(path).length &&
      (!existsSync(join(path, marker)) || readFileSync(join(path, marker), 'utf8') !== 'Jenkins Antora LTS\n')) {
    throw new Error(`Refusing to replace non-Antora output: ${path}`)
  }
}

function redirectPage(to) {
  const url = escapeHtml(to)
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Page moved</title>
<meta http-equiv="refresh" content="0; url=${url}"><link rel="canonical" href="${url}">
<p>Page moved to <a href="${url}">${url}</a>.</p></html>\n`
}

async function main() {
  const { values } = parseArgs({ options: {
    'output-dir': { type: 'string' },
    'check-pins': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) return console.log(usage)
  const manifest = parse(readFileSync(join(here, 'lts.yml'), 'utf8'))
  const releases = releasesAt(manifest.releaseSource)
  checkPins(manifest, releases)
  if (values['check-pins']) {
    checkPins(manifest, releasesAt('HEAD'))
    return console.log('All ten LTS pins match the tracked changelog and first-parent history.')
  }
  const output = resolve(values['output-dir'] ?? join(repo, 'build/antora'))
  checkDestination(output)
  const work = join(workRoot, `build-${randomUUID()}`)
  const site = join(work, 'site')
  const doc = join(site, 'doc')
  const stages = join(work, 'stages')
  const notes = join(work, 'notes')
  const latest = manifest.lines[0].line
  const base = '/doc/lts/'
  const active = new Set(manifest.lines.map(({ line }) => line))
  const retiredLines = [...new Set(releases.map(({ version, lts_baseline }) =>
    String(lts_baseline ?? String(version).split('.').slice(0, 2).join('.'))))]
    .filter((line) => /^2\.\d+$/.test(line) && !active.has(line))
    .sort((a, b) => Number(b.split('.')[1]) - Number(a.split('.')[1]))
  try {
    extract(manifest.releaseSource, notes, notesPath)
    const ui = join(work, 'ui')
    cpSync(join(here, 'ui'), ui, { recursive: true })
    for (const path of asciidocIconAssets) write(join(ui, path), readFileSync(join(repo, 'content', path)))
    write(join(ui, 'css/theme.css'), compile(join(repo, 'content/stylesheets/abstracts/_theme.scss')).css)
    write(join(ui, 'js/site-shell.mjs'), readFileSync(join(repo, 'scripts/site-shell.mjs')))
    write(join(ui, 'js/code-copy.mjs'), readFileSync(join(repo, 'scripts/code-copy.mjs')))
    write(join(ui, 'css/code-copy.css'), readFileSync(join(repo, 'scripts/code-copy.css')))
    write(join(ui, 'img/jenkins.svg'), readGit(manifest.releaseSource, 'content/images/logos/jenkins/jenkins.svg'))
    const lines = []
    const redirects = [{ from: base, to: `${base}${latest}/` }]
    const legacyCandidates = []
    for (const pin of manifest.lines) {
      const snapshot = join(work, 'snapshot')
      const stage = join(stages, pin.line)
      const patches = releases.map(({ version }) => String(version))
        .filter((version) => version.slice(0, version.lastIndexOf('.')) === pin.line)
        .sort((a, b) => Number(a.split('.').at(-1)) - Number(b.split('.').at(-1)))
      extract(pin.commit, snapshot, 'content/doc/book', 'content/doc/tutorials',
        `${notesPath}/${pin.line.replace('.', '-')}-1.adoc`)
      const { routes, aliases } = stageLine({
        pin, snapshot, stage, patches, base,
        note: (version) => readFileSync(join(notes, notesPath, `${version.replaceAll('.', '-')}.adoc`), 'utf8'),
        image: (source, fromReleaseSource) => {
          const commit = fromReleaseSource ? manifest.releaseSource : pin.commit
          return git('ls-tree', '--name-only', commit, '--', source).length ? readGit(commit, source) : null
        },
      })
      rmSync(snapshot, { recursive: true })
      lines.push({ ...pin, label: `${pin.line}.x`, home: `${base}${pin.line}/`, patches, routes })
      redirects.push(...aliases)
      if (pin.line === latest) {
        for (const [key, to] of Object.entries(routes)) {
          if (/^(book|tutorials)\//.test(key)) legacyCandidates.push({ from: `/doc/${key}`, to })
        }
      }
      legacyCandidates.push({ from: `/doc/upgrade-guide/${pin.line}/`, to: routes['upgrade-guide/'] })
    }

    // Antora publishes lts/<version>/ into a doc/ subdirectory; generated relative UI URLs still work.
    const playbook = join(work, 'antora-playbook.yml')
    write(playbook, stringify({
      antora: { extensions: [join(here, 'publish-ui.cjs')] },
      site: { title: 'Jenkins LTS Documentation' },
      content: { sources: [{ url: stages, branches: 'HEAD', start_paths: manifest.lines.map(({ line }) => line), edit_url: false }] },
      ui: { bundle: { url: ui }, output_dir: 'lts/_' },
      urls: { html_extension_style: 'indexify' },
      output: { dir: doc },
      runtime: { log: { level: 'warn', failure_level: 'error' } },
      asciidoc: {
        extensions: process.env.SHOW_ASCIIDOCTOR_WARNINGS === '1' ? [] : [join(repo, 'scripts/asciidoctor-warnings.mjs')],
        attributes: { idprefix: '', idseparator: '-', sectanchors: '', linkattrs: '', icons: 'font@' },
      },
    }))
    const init = (...args) => execFileSync('git', ['-C', stages, ...args], { stdio: 'pipe' })
    init('init', '--quiet')
    init('add', '--force', '.')
    init('-c', 'user.name=Jenkins Antora', '-c', 'user.email=antora@jenkins.io', '-c', 'commit.gpgsign=false',
      'commit', '--quiet', '--no-verify', '-m', 'Stage pinned LTS documentation')
    await generateSite(['--playbook', playbook], process.env)

    for (const { routes } of lines) {
      for (const url of Object.values(routes)) {
        if (!existsSync(join(site, url, 'index.html'))) throw new Error(`Antora did not emit ${url}`)
      }
    }
    for (const { from, to } of redirects) {
      const file = join(site, from, 'index.html')
      if (existsSync(file)) throw new Error(`Redirect would overwrite ${from}`)
      write(file, redirectPage(to))
    }
    write(join(site, base, 'routes.json'), `${JSON.stringify({ schema: 1, base, latest, retiredLines, lines }, null, 2)}\n`)
    write(join(site, base, 'redirects.json'), `${JSON.stringify({ schema: 1, redirects, legacyCandidates }, null, 2)}\n`)
    write(join(site, marker), 'Jenkins Antora LTS\n')
    checkDestination(output)
    mkdirSync(dirname(output), { recursive: true })
    const previous = join(work, 'previous')
    if (existsSync(output)) renameSync(output, previous)
    try {
      renameSync(site, output)
    } catch (error) {
      if (existsSync(previous)) renameSync(previous, output)
      throw error
    }
    console.log(`Built ${lines.length} LTS lines in ${output} (${lines.reduce((n, line) => n + Object.keys(line.routes).length, 0)} pages).`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
