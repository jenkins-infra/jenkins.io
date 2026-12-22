import generateSite from '@antora/site-generator'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse, stringify } from 'yaml'
import { compile } from 'sass'
import { stageLine, escapeHtml, legacyDocKeys } from './stage.mjs'
import { asciidocIconAssets } from '../scripts/asciidoc-icon-assets.mjs'
import { buildTimer } from '../scripts/build-timing.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = realpathSync(resolve(here, '..'))
const changelog = 'content/_data/changelogs/lts.yml'
const notesPath = 'content/_data/upgrades'
const workRoot = join(here, '.work')
const marker = '.jenkins-antora-output'
const usage = 'Usage: node antora/build.mjs [--output-dir <directory>] [--check-pins] [--indexable] [--export-snapshots DIR | --cache-snapshots DIR | --snapshots DIR]'

function filesUnder(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
}

function antoraKey(manifest, legacyKeys, indexable) {
  const hash = createHash('sha256')
  hash.update(JSON.stringify([manifest, legacyKeys, !!indexable, process.version, process.platform,
    process.arch, process.env.SHOW_ASCIIDOCTOR_WARNINGS === '1']))
  const inputs = [
    'antora/build.mjs', 'antora/stage.mjs', 'antora/publish-ui.cjs', 'package-lock.json', 'package.json',
    'scripts/site-shell.mjs', 'scripts/asciidoctor-warnings.mjs', 'scripts/asciidoc-icon-assets.mjs',
    'scripts/code-copy.mjs', 'scripts/code-copy.css', 'website/legacy-redirect-client.mjs',
    ...asciidocIconAssets.map((path) => join('content', path)),
  ].map((path) => join(repo, path))
  inputs.push(...filesUnder(join(here, 'ui')), ...['content/stylesheets', 'content/doc/book', 'content/doc/tutorials', 'content/images']
    .flatMap((path) => filesUnder(join(repo, path))))
  for (const input of inputs) {
    hash.update(input.slice(repo.length))
    hash.update('\0')
    hash.update(createHash('sha256').update(readFileSync(input)).digest())
  }
  return hash.digest('hex')
}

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

function exportSnapshots(directory, manifestText, manifest, releaseData) {
  const output = resolve(directory)
  if (readdirSync(output).length) throw new Error(`Snapshot export directory must be empty: ${output}`)
  const archive = (file, commit, ...paths) =>
    execFileSync('git', ['archive', `--output=${join(output, file)}`, commit, ...paths], { cwd: repo })
  write(join(output, 'releases.yml'), releaseData)
  archive('notes.tar.gz', manifest.releaseSource, notesPath)
  archive('release-images.tar.gz', manifest.releaseSource, 'content/images')
  for (const { line, commit } of manifest.lines) {
    archive(`${line}.tar.gz`, commit, 'content/doc/book', 'content/doc/tutorials',
      `${notesPath}/${line.replace('.', '-')}-1.adoc`, 'content/images')
  }
  write(join(output, 'lts.yml'), manifestText)
}

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

function checkDestination(path, buildRoot) {
  // Resolve existing ancestors as well, so a symlink cannot point at a source or production tree.
  let ancestor = path
  while (!existsSync(ancestor)) ancestor = dirname(ancestor)
  if (realpathSync(ancestor) !== ancestor) throw new Error(`Output traverses a symlink: ${ancestor}`)
  if (path === repo || repo.startsWith(`${path}${sep}`) ||
      (path.startsWith(`${repo}${sep}`) &&
       !path.startsWith(`${buildRoot}${sep}`) &&
       !path.startsWith(`${workRoot}${sep}output-`))) {
    throw new Error('Use a dedicated output directory under the build root or outside the repository')
  }
  if (existsSync(path) && readdirSync(path).length &&
      (!existsSync(join(path, marker)) || readFileSync(join(path, marker), 'utf8') !== 'Jenkins Antora LTS\n')) {
    throw new Error(`Refusing to replace non-Antora output: ${path}`)
  }
}

function redirectPage(to) {
  const url = escapeHtml(to)
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Page moved</title>
<meta name="robots" content="noindex"><link rel="canonical" href="${url}">
<noscript><meta http-equiv="refresh" content="0; url=${url}"></noscript>
<script type="module" src="/doc/lts/_/js/legacy-redirect-client.mjs"></script>
<main><p>Page moved to <a href="${url}">${url}</a>.</p></main></html>\n`
}

async function main() {
  const timing = buildTimer('Antora')
  const { values } = parseArgs({ options: {
    'output-dir': { type: 'string' },
    'build-dir': { type: 'string', default: 'build' },
    'check-pins': { type: 'boolean' },
    'export-snapshots': { type: 'string' },
    'cache-snapshots': { type: 'string' },
    snapshots: { type: 'string' },
    indexable: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) return console.log(usage)
  const manifestText = readFileSync(join(here, 'lts.yml'), 'utf8')
  const manifest = parse(manifestText)
  const snapshots = values.snapshots && resolve(values.snapshots)
  const exporting = values['export-snapshots'] || values['cache-snapshots']
  if (snapshots && (values['check-pins'] || exporting)) throw new Error('Pin verification requires a Git checkout')
  if (values['export-snapshots'] && values['cache-snapshots']) throw new Error('Choose a single snapshot export mode')
  if (snapshots && readFileSync(join(snapshots, 'lts.yml'), 'utf8') !== manifestText) {
    throw new Error('LTS snapshots do not match antora/lts.yml; regenerate them from the source checkout')
  }
  if (!snapshots && git('rev-parse', '--is-shallow-repository').toString().trim() === 'true') {
    throw new Error('LTS pins require full first-parent history; run git fetch --unshallow before building')
  }
  const releaseData = snapshots ? readFileSync(join(snapshots, 'releases.yml')) : readGit(manifest.releaseSource, changelog)
  const releases = parse(releaseData.toString())
  if (!snapshots) checkPins(manifest, releases)
  if (exporting) {
    checkPins(manifest, releasesAt('HEAD'))
    if (values['export-snapshots']) {
      exportSnapshots(values['export-snapshots'], manifestText, manifest, releaseData)
    } else {
      const cacheRoot = resolve(values['cache-snapshots'])
      const key = createHash('sha256').update(manifestText).update(readFileSync(fileURLToPath(import.meta.url))).digest('hex')
      const output = join(cacheRoot, key)
      const expected = ['lts.yml', 'releases.yml', 'notes.tar.gz', 'release-images.tar.gz',
        ...manifest.lines.map(({ line }) => `${line}.tar.gz`)]
      const complete = () => expected.every((file) => existsSync(join(output, file))) &&
        readFileSync(join(output, 'lts.yml'), 'utf8') === manifestText
      if (!complete()) {
        mkdirSync(cacheRoot, { recursive: true })
        const work = mkdtempSync(join(cacheRoot, '.export-'))
        const next = join(work, 'next')
        try {
          mkdirSync(next)
          exportSnapshots(next, manifestText, manifest, releaseData)
          if (!complete()) {
            try {
              if (existsSync(output)) renameSync(output, join(work, 'incomplete'))
              renameSync(next, output)
            } catch (error) {
              if (!complete()) throw error
            }
          }
        } finally {
          rmSync(work, { recursive: true, force: true })
        }
        timing('export pinned snapshots')
      } else timing('reuse pinned snapshots')
      console.log(output)
    }
    return
  }
  if (values['check-pins']) {
    checkPins(manifest, releasesAt('HEAD'))
    return console.log('All ten LTS pins match the tracked changelog and first-parent history.')
  }
  const buildRoot = resolve(values['build-dir'])
  if (buildRoot === repo || buildRoot.startsWith(`${repo}${sep}`) &&
      !/^(?!content$|website$|antora$|scripts$|node_modules$|\.).+/.test(buildRoot.slice(repo.length + 1).split(sep)[0])) {
    throw new Error('Choose a build directory separate from project sources')
  }
  const output = resolve(values['output-dir'] ?? join(buildRoot, 'antora'))
  checkDestination(output, buildRoot)
  const checkoutDocKeys = [...new Set(legacyDocKeys(join(repo, 'content/doc')))].sort()
  const cache = `${output}.cache.json`
  const key = snapshots ? undefined : antoraKey(manifestText, checkoutDocKeys, values.indexable)
  const inventory = () => filesUnder(output).map((path) => path.slice(output.length + 1))
  if (key && existsSync(cache) && existsSync(join(output, marker))) {
    const previous = JSON.parse(readFileSync(cache, 'utf8'))
    if (previous?.key === key && JSON.stringify(previous.files) === JSON.stringify(inventory())) {
      timing('reused LTS output')
      return console.log(`Antora LTS output unchanged: ${output}`)
    }
  }
  timing('check LTS inputs')
  mkdirSync(workRoot, { recursive: true })
  const work = mkdtempSync(join(workRoot, 'build-'))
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
    const unpack = (file, directory) => {
      mkdirSync(directory, { recursive: true })
      execFileSync('tar', ['-xzf', join(snapshots, file), '-C', directory])
    }
    const releaseImages = join(work, 'release-images')
    if (snapshots) {
      unpack('notes.tar.gz', notes)
      unpack('release-images.tar.gz', releaseImages)
    } else extract(manifest.releaseSource, notes, notesPath)
    const ui = join(work, 'ui')
    cpSync(join(here, 'ui'), ui, { recursive: true })
    for (const path of asciidocIconAssets) write(join(ui, path), readFileSync(join(repo, 'content', path)))
    write(join(ui, 'css/theme.css'), compile(join(repo, 'content/stylesheets/abstracts/_theme.scss')).css)
    write(join(ui, 'js/site-shell.mjs'), readFileSync(join(repo, 'scripts/site-shell.mjs')))
    write(join(ui, 'js/code-copy.mjs'), readFileSync(join(repo, 'scripts/code-copy.mjs')))
    write(join(ui, 'js/legacy-redirect-client.mjs'), readFileSync(join(repo, 'website/legacy-redirect-client.mjs')))
    write(join(ui, 'css/code-copy.css'), readFileSync(join(repo, 'scripts/code-copy.css')))
    const logo = 'content/images/logos/jenkins/jenkins.svg'
    write(join(ui, 'img/jenkins.svg'), snapshots ? readFileSync(join(releaseImages, logo)) : readGit(manifest.releaseSource, logo))
    const lines = []
    const redirects = [{ from: base, to: `${base}${latest}/` }]
    for (const pin of manifest.lines) {
      const snapshot = join(work, 'snapshot')
      const stage = join(stages, pin.line)
      const patches = releases.map(({ version }) => String(version))
        .filter((version) => version.slice(0, version.lastIndexOf('.')) === pin.line)
        .sort((a, b) => Number(a.split('.').at(-1)) - Number(b.split('.').at(-1)))
      if (snapshots) {
        unpack(`${pin.line}.tar.gz`, snapshot)
      } else extract(pin.commit, snapshot, 'content/doc/book', 'content/doc/tutorials',
        `${notesPath}/${pin.line.replace('.', '-')}-1.adoc`)
      const { routes, aliases } = stageLine({
        pin, snapshot, stage, patches, base,
        note: (version) => readFileSync(join(notes, notesPath, `${version.replaceAll('.', '-')}.adoc`), 'utf8'),
        image: (source, fromReleaseSource) => {
          if (snapshots) {
            const file = join(fromReleaseSource ? releaseImages : snapshot, source)
            return existsSync(file) ? readFileSync(file) : null
          }
          const commit = fromReleaseSource ? manifest.releaseSource : pin.commit
          return git('ls-tree', '--name-only', commit, '--', source).length ? readGit(commit, source) : null
        },
      })
      rmSync(snapshot, { recursive: true })
      lines.push({ ...pin, label: `${pin.line}.x`, home: `${base}${pin.line}/`, patches, routes })
      redirects.push(...aliases)
    }

    const newest = lines[0]
    const { routes: weeklyRoutes, aliases: weeklyAliases } = stageLine({
      pin: { line: 'weekly', stable: newest.patches.at(-1), commit: 'the checkout' },
      snapshot: repo, stage: join(stages, 'weekly'), patches: [], base,
      image: (source) => existsSync(join(repo, source)) ? readFileSync(join(repo, source)) : null,
    })
    const weekly = { line: 'weekly', label: 'Weekly', home: `${base}weekly/`, patches: [], routes: weeklyRoutes }
    const weeklyTargets = new Map(weeklyAliases.map(({ from, to }) =>
      [from.slice(weekly.home.length), newest.routes[to.slice(weekly.home.length)] ?? to]))
    redirects.push(...weeklyAliases)
    const currentPages = new Set(Object.values(newest.routes))
    const latestAliases = new Map(redirects.filter(({ from, to }) =>
      from.startsWith(newest.home) && currentPages.has(to.split(/[?#]/, 1)[0]))
      .map(({ from, to }) => [from.slice(newest.home.length), to]))
    const versionedDoc = /^(book|tutorials)\//
    const legacyKeys = new Set([
      ...checkoutDocKeys,
      ...Object.keys(newest.routes).filter((key) => versionedDoc.test(key)),
      ...[...latestAliases.keys()].filter((key) => versionedDoc.test(key)),
    ])
    for (const key of [...legacyKeys].sort()) {
      redirects.push({ from: `/doc/${key}`, to: newest.routes[key] ?? latestAliases.get(key) ??
        weekly.routes[key] ?? weeklyTargets.get(key) ?? newest.home })
    }

    // Antora publishes lts/<version>/ into a doc/ subdirectory; generated relative UI URLs still work.
    const playbook = join(work, 'antora-playbook.yml')
    write(playbook, stringify({
      antora: { extensions: [join(here, 'publish-ui.cjs')] },
      site: { title: 'Jenkins LTS Documentation', keys: { noindex: !values.indexable } },
      content: { sources: [{ url: stages, branches: 'HEAD', start_paths: [...lines, weekly].map(({ line }) => line), edit_url: false }] },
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
    timing('stage and render LTS')

    for (const { routes } of [...lines, weekly]) {
      for (const url of Object.values(routes)) {
        if (!existsSync(join(site, url, 'index.html'))) throw new Error(`Antora did not emit ${url}`)
      }
    }
    for (const { from, to } of redirects) {
      const file = join(site, from, 'index.html')
      if (existsSync(file)) throw new Error(`Redirect would overwrite ${from}`)
      write(file, redirectPage(to))
    }
    write(join(site, base, 'routes.json'), `${JSON.stringify({ schema: 1, base, latest, retiredLines, weekly, lines }, null, 2)}\n`)
    write(join(site, base, 'redirects.json'), `${JSON.stringify({ schema: 1, redirects }, null, 2)}\n`)
    write(join(site, marker), 'Jenkins Antora LTS\n')
    checkDestination(output, buildRoot)
    mkdirSync(dirname(output), { recursive: true })
    const previous = join(work, 'previous')
    rmSync(cache, { force: true })
    if (existsSync(output)) renameSync(output, previous)
    try {
      renameSync(site, output)
    } catch (error) {
      if (existsSync(previous)) renameSync(previous, output)
      throw error
    }
    if (key) {
      const nextCache = join(work, 'cache.json')
      writeFileSync(nextCache, JSON.stringify({ key, files: inventory() }))
      renameSync(nextCache, cache)
    }
    timing('publish LTS output')
    console.log(`Built ${lines.length} LTS lines and weekly in ${output} (${[...lines, weekly].reduce((n, line) => n + Object.keys(line.routes).length, 0)} pages).`)
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 3 })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
