import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { posix as path } from 'node:path'
import { parse, stringify } from 'yaml'

const upstream = 'https://www.jenkins.io'
const book = 'book/'
const tutorials = 'tutorials/'
const upgrade = 'upgrade-guide/'
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const titleOf = (body) => body.match(/^= (.+)$/m)?.[1]
const keyOf = (file) => file.replace(/(?:^|\/)index\.(?:adoc|html\.haml)$/, '/')
  .replace(/\.(?:adoc|html\.haml)$/, '/')
const normalizeKey = (url) => url.replace(/^\/doc\//, '').replace(/(?:\/index)?\.html$/, '').replace(/\/?$/, '/')

// These historical pages start their top-level sections one level below the Antora page title.
const promoteSections = new Set([
  'book/installing/docker/',
  'book/using/pluggable-storage/',
  'book/using/searchbox/',
  'tutorials/build-a-cpp-app-with-jenkins/',
  'tutorials/build-a-dotnet-web-app-with-jenkins/',
  'tutorials/build-a-java-app-with-maven/',
  'tutorials/build-a-labview-app/',
  'tutorials/build-a-multibranch-pipeline-project/',
  'tutorials/build-a-node-js-and-react-app-with-npm/',
  'tutorials/build-a-python-app-with-pyinstaller/',
  'tutorials/using-jenkinsfile-runner-github-action-to-build-jenkins-pipeline/',
])
const promoteIncludes = new Set([
  'tutorials/_new_prerequisites.adoc',
  'tutorials/_prerequisites.adoc',
  'book/installing/_run-jenkins-in-docker.adoc',
])

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

function write(file, body) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, body)
}

function* walk(root, dir = '') {
  for (const item of readdirSync(path.join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const name = path.join(dir, item.name)
    if (item.isDirectory()) yield* walk(root, name)
    else if (item.isFile()) yield name
  }
}

export function* legacyDocKeys(source) {
  for (const area of ['book', 'tutorials']) {
    for (const relative of walk(path.join(source, area))) {
      if (!relative.startsWith('resources/') && !path.basename(relative).startsWith('_') &&
          /\.(adoc|html\.haml)$/.test(relative)) yield keyOf(`${area}/${relative}`)
    }
  }
}

function frontMatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  return match ? [parse(match[1]), text.slice(match[0].length)] : [{}, text]
}

const xref = (file, label) => `xref:ROOT:${file}[${label.replaceAll(']', '\\]')}]`

export function stageLine({ pin, snapshot, stage, patches, base, note, image }) {
  const source = path.join(snapshot, 'content/doc')
  const root = path.join(stage, 'modules/ROOT')
  const url = `${base}${pin.line}/`
  const weekly = pin.line === 'weekly'
  const displayVersion = weekly ? 'Weekly' : `${pin.line}.x`
  const pages = new Map()
  const aliasTargets = new Map()
  const assets = new Set()
  const partials = new Set()

  for (const area of ['book', 'tutorials']) {
    for (const relative of walk(path.join(source, area))) {
      const file = `${area}/${relative}`
      const original = path.join(source, file)
      if (file.startsWith('book/resources/')) {
        assets.add(file.slice('book/resources/'.length))
      } else if (/\.adoc$/.test(file) && path.basename(file).startsWith('_')) {
        partials.add(file)
      } else if (/\.(adoc|html\.haml)$/.test(file)) {
        const [meta, body] = frontMatter(read(original))
        const key = keyOf(file)
        if (pages.has(key) || aliasTargets.has(key)) throw new Error(`Duplicate ${pin.line} route: ${key}`)
        if (meta.layout === 'redirect') {
          aliasTargets.set(key, meta.redirect_url)
        } else if (file.endsWith('.adoc') || key === book) {
          pages.set(key, { file: file.replace(/\.html\.haml$/, '.adoc'), meta, body, title: meta.title || titleOf(body) })
        } else {
          throw new Error(`Unsupported Awestruct source: ${file}`)
        }
      } else if (/\.ya?ml$/.test(file) && !path.basename(file).startsWith('_')) {
        write(path.join(root, 'attachments', file), readFileSync(original))
      }
    }
  }
  for (const key of [book, tutorials]) if (!pages.has(key)) throw new Error(`Missing ${key} landing page in ${pin.commit}`)
  const homeTitle = `Jenkins ${displayVersion} documentation`
  const upgradeTitle = `Upgrading to Jenkins LTS ${pin.line}.x`
  pages.set('', { file: 'index.adoc', title: homeTitle })
  if (!weekly) pages.set(upgrade, { file: 'upgrade-guide/index.adoc', title: upgradeTitle })

  function linkTo(target, key) {
    if (target.startsWith('#') || /^(?!https?:)[a-z][a-z\d+.-]*:/i.test(target)) return target
    const from = new URL(`/doc/${key}`, upstream)
    const resolved = new URL(target, from)
    if (resolved.hostname !== 'www.jenkins.io' && resolved.hostname !== 'jenkins.io') return target
    const { pathname, search, hash } = resolved
    if (pathname.startsWith('/doc/')) {
      const destination = normalizeKey(pathname)
      if (pages.has(destination) || aliasTargets.has(destination)) return `${url}${destination}${search}${hash}`
      if (destination === `upgrade-guide/${pin.line}/`) return `${url}${upgrade}${search}${hash}`
      if (pathname.startsWith('/doc/tutorials/') && /\.ya?ml$/.test(pathname) &&
          existsSync(path.join(source, pathname.slice('/doc/'.length)))) {
        return `${url}_attachments/${pathname.slice('/doc/'.length)}${search}${hash}`
      }
      if (pathname.startsWith('/doc/book/resources/') && assets.has(pathname.slice('/doc/book/resources/'.length))) {
        return `${url}_images/${pathname.slice('/doc/book/resources/'.length)}${search}${hash}`
      }
    }
    return `${upstream}${pathname}${search}${hash}`
  }

  const copiedImages = new Map()
  function imageTo(target, key, imagesdir) {
    if (/^(?:[a-z]+:|\/\/)/i.test(target)) return target
    const pageKey = key.startsWith(upgrade) ? `upgrade-guide/${pin.line}/` : key
    const page = `${upstream}/doc/${pageKey}`
    const file = pages.get(key)?.file
    const base = imagesdir && !target.startsWith('/') ? new URL(imagesdir.replace(/\/?$/, '/'), page)
      : target.startsWith('../') && file ? `${upstream}/doc/${path.posix.dirname(file)}/` : page
    const pathname = new URL(target, base).pathname
    const name = decodeURIComponent(pathname.startsWith('/doc/book/resources/')
      ? pathname.slice('/doc/book/resources/'.length) : target.replace(/^\{imagesdir\}\/?/, ''))
    const local = [name, `${key.split('/')[1]}/${name}`].find((candidate) => assets.has(candidate))
    if (local) return local
    const global = target.startsWith('/') || target.startsWith('../') || imagesdir ? pathname : `/images/${target}`
    if (!copiedImages.has(global)) {
      const contents = global.startsWith('/images/') && image(`content${global}`, key.startsWith(upgrade))
      if (contents) write(path.join(root, 'images/site', global.slice('/images/'.length)), contents)
      copiedImages.set(global, contents ? `site/${global.slice('/images/'.length)}` : `${upstream}${global}`)
    }
    return copiedImages.get(global)
  }

  function transform(body, key) {
    let literal, imagesdir
    const lines = body.split('\n')
    return lines.map((line, index) => {
      if (line === null) return null
      const fence = line.trimEnd().match(/^(?:-{4,}|\.{4,}|\/{4,}|`{3}(?=\w|$))/)?.[0]
      const delimiter = fence && (fence === '```' || fence === line.trimEnd()) ? fence : null
      if (literal) {
        if (line.trimEnd() === literal) literal = null
        return line
      }
      if (delimiter) {
        literal = delimiter
        return line
      }
      if (/^\s*\/\/(?!\/)/.test(line)) return line
      if (/^(?:(?:ifn?def::[^[]+\[)?\s*:imagesdir:)/.test(line)) {
        imagesdir = line.match(/^(?:ifndef::[^[]+\[)?\s*:imagesdir:\s*([^\]\s]+)/)?.[1] ?? imagesdir
        return null
      }
      if (/^include::_partials\/_feedback-footer\.html\[/.test(line)) {
        return 'link:https://www.jenkins.io/doc/feedback-form/[Give feedback about this page]'
      }
      const include = line.match(/^include::doc\/([^\[]+)\[(.*)\]$/)
      if (include) {
        const [, file, options] = include
        if (!partials.has(file)) throw new Error(`${pin.line} ${key}: missing include ${file}`)
        const offset = promoteIncludes.has(file) && !/\bleveloffset=/.test(options) ? 'leveloffset=-1' : ''
        return `include::partial$${file}[${[options, offset].filter(Boolean).join(',')}]`
      }
      if (promoteSections.has(key)) line = line.replace(/^=(?=={2,} )/, '')
      // Historical xref labels can wrap onto the following source line.
      if (/(?<!\\)<<[\w./-]+#[\w.-]*,[^<>]*$/.test(line) &&
          /^[^<>\n]*>>/.test(lines[index + 1] ?? '')) {
        line += ` ${lines[index + 1].trimStart()}`
        lines[index + 1] = null
      }
      return line
        .replace(/(?<![\w\\-])link:([^\s\[]+)\[/g, (_, target) => `link:${linkTo(target, key)}[`)
        .replace(/(?<!\\)<<([^<>,#]+)#([^<>,]*)(?:,([^>]+))?>>/g, (original, target, fragment, text) => {
          const directory = path.dirname(pages.get(key)?.file ?? key.replace(/\/$/, ''))
          const name = target.replace(/\.adoc$/, '')
          const destination = path.normalize(path.join(directory, name))
          const sibling = `${destination.replace(/\/index$/, '')}/`
          const parent = `${path.normalize(path.join(directory, '..', name))}/`
          const candidate = [sibling, parent].find((entry) => pages.has(entry) || aliasTargets.has(entry))
          if (!candidate) return original
          const page = pages.get(candidate)
          const textLabel = text?.trim() || page?.title || name
          const hash = fragment ? `#${fragment.replace(/#$/, '')}` : ''
          return `link:${url}${candidate}${hash}[${textLabel}]`
        })
        .replace(/^(\S.*?::) \[\[([\w.-]+)\]\]$/, (_, term, id) => `[[${id}]]${term}`)
        .replace(/(?<![\w\\-])plugin:([\w.-]+)\[((?:\\.|[^\]])*)\]/g,
          (_, id, label) => `link:https://plugins.jenkins.io/${id}/[${label || id}]`)
        .replace(/(?<![\w\\-])(image::?)([^\s\[]+)\[/g, (_, macro, target) => `${macro}${imageTo(target, key, imagesdir)}[`)
        .replace(/\b(href|src)=(["'])(\/[^"']+)\2/g, (_, attr, quote, target) => {
          const resolved = attr === 'src' ? imageTo(target, key) : linkTo(target, key)
          return `${attr}=${quote}${attr === 'src' && !resolved.startsWith('https:') ? `${url}_images/${resolved}` : resolved}${quote}`
        })
    }).filter((line) => line !== null).join('\n')
  }

  const seenNav = new Set()
  const label = (key, text) => {
    const page = pages.get(key)
    if (!page) throw new Error(`${pin.line}: no navigation page for ${key}`)
    return xref(page.file, text || page.title)
  }
  const nav = []
  const addNav = (level, key, text) => {
    nav.push(`${'*'.repeat(level)} ${label(key, text)}`)
    seenNav.add(key)
  }
  const index = (heading, keys) =>
    `\n== ${heading}\n\n${keys.map((key) => `* ${label(key)}`).join('\n')}\n`
  const chapterIndex = []
  addNav(1, '', weekly ? 'Weekly overview' : 'LTS overview')
  addNav(1, book)
  const bookMeta = parse(read(path.join(source, 'book/_book.yml')))
  for (const chapter of bookMeta.chapters) {
    const dir = `book/${chapter}/`
    chapterIndex.push(dir)
    addNav(2, dir)
    const { sections, guides } = parse(read(path.join(source, dir, '_chapter.yml')))
    const children = [...new Set([...(sections ?? []), ...(guides ?? [])])].map((section) => `${dir}${section}/`)
    if (children.length) pages.get(dir).append = index('In this chapter', children)
    for (const key of children) {
      addNav(3, key)
      const meta = path.join(source, key, '_section.yml')
      if (existsSync(meta)) {
        const children = parse(read(meta)).subsections.map((child) => `${key}${child}/`)
        pages.get(key).append = index('In this section', children)
        for (const child of children) addNav(4, child)
      }
    }
  }
  const extras = [...pages.keys()].filter((key) => key.startsWith(book) && !seenNav.has(key))
  if (extras.length) {
    nav.push('** More handbook pages')
    for (const key of extras) addNav(3, key)
  }
  addNav(1, tutorials)
  for (const key of pages.keys()) if (key.startsWith(tutorials) && key !== tutorials) addNav(2, key)
  if (!weekly) addNav(1, upgrade)
  pages.get(book).body = index('Chapters', chapterIndex) + (extras.length ? index('More handbook pages', extras) : '')
  const summary = weekly
    ? 'Documentation for Jenkins weekly releases. The handbook and tutorials are the current versions, and can describe changes that are not in an LTS release yet.'
    : `Documentation for the Jenkins ${pin.line}.x LTS line. The handbook and tutorials are snapshots from ${pin.date}, the first release date for this line.`
  pages.get('').body = `${summary}

* ${label(book)}
* ${label(tutorials)}${weekly ? '' : `\n* ${label(upgrade)}`}

For the current unversioned docs, see link:${upstream}/doc/[Jenkins User Documentation].`

  const upgradeNotes = patches.map((version) => {
    const hyphenated = version.replaceAll('.', '-')
    const text = frontMatter(note(version))[1].trim()
    return `[[upgrading-to-jenkins-lts-${hyphenated}]]\n== Upgrading to Jenkins ${version}\n\n${text.replace(/^==== /gm, '=== ')}`
  })
  if (!weekly) pages.get(upgrade).body = `Each section describes upgrading from the preceding LTS release. The .1 section describes upgrading from the previous LTS line.

${upgradeNotes.join('\n\n')}`

  for (const file of assets) write(path.join(root, 'images', file), readFileSync(path.join(source, 'book/resources', file)))
  for (const file of partials) write(path.join(root, 'partials', file), transform(read(path.join(source, file)), keyOf(file)))
  for (const [key, { file, title, meta = {}, body, append = '' }] of pages) {
    if (!title) throw new Error(`${pin.line}: no title for ${file}`)
    const content = body.replace(/^= .+\n/m, '').replace(/^= (.+)$/gm, '== $1')
    const references = meta.references?.length
      ? '\n\n== References\n\n' + meta.references.map(({ url, title, description }) =>
        `* link:${url}[${title}]${description ? `: ${description}` : ''}`).join('\n')
      : ''
    const properties = meta.properties?.length
      ? '\n\n' + [...meta.properties].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en')).map((p) =>
        `[[${p.name.toLowerCase().replaceAll('.', '-')}]]\n\`${p.name}\`::\n+\n--\n${(p.tags || ['Uncategorized']).join(', ')}\n\n*Since:* ${p.since ?? '_Undocumented_'}\n\n*Default:* ${p.def ?? '_Undocumented_'}\n\n${p.description ?? '_Undocumented_'}\n--`)
        .join('\n\n').replace(/(?<=\$)\{(item_rootdir|jenkins_home|item_full_name|item_fullname)\}/gi, '\\{$1}')
      : ''
    const warning = meta.wip ? '\n\nNOTE: This page is a work in progress.\n' : ''
    const contents = transform(`${warning}${content}${append}${properties}${references}`, key).trimStart()
    const attrs = `:jenkins-stable: ${pin.stable ?? `${pin.line}.1`}\n` +
      (meta.summary ? `:description: ${String(meta.summary).replace(/\s+/g, ' ').trim()}\n` : '')
    write(path.join(root, 'pages', file), `= ${title}\n${attrs}${/^(?:ifdef::|:[\w-]+:)/.test(contents) ? '' : '\n'}${contents}\n`)
  }
  write(path.join(root, 'nav.adoc'), `${nav.join('\n')}\n`)
  write(path.join(stage, 'antora.yml'), stringify({
    name: 'lts', title: `Jenkins ${weekly ? 'Weekly' : 'LTS'} Documentation`, version: pin.line, display_version: displayVersion,
    ...(weekly && { prerelease: true }),
    start_page: 'index.adoc', nav: ['modules/ROOT/nav.adoc'],
  }))

  const aliases = [...aliasTargets].map(([key, target]) => {
    const seen = new Set([`${url}${key}`])
    let to = linkTo(target, key)
    while (to.startsWith(url) && aliasTargets.has(to.slice(url.length))) {
      if (seen.has(to)) throw new Error(`Redirect loop at ${to}`)
      seen.add(to)
      const next = to.slice(url.length)
      to = linkTo(aliasTargets.get(next), next)
    }
    return { from: `${url}${key}`, to }
  })
  return { routes: Object.fromEntries([...pages.keys()].sort().map((key) => [key, `${url}${key}`])), aliases }
}
