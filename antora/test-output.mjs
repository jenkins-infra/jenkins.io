import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const output = resolve(process.argv[2] ?? 'build/antora')
const read = (...parts) => readFileSync(join(output, ...parts), 'utf8')
const routes = JSON.parse(read('doc/lts/routes.json'))
const { redirects } = JSON.parse(read('doc/lts/redirects.json'))
assert.equal(routes.schema, 1)
assert.equal(routes.lines.length, 10)
assert.equal(routes.latest, routes.lines[0].line)
assert.equal(routes.retiredLines.length, new Set(routes.retiredLines).size)
assert.ok(routes.retiredLines.length > 0)
assert.ok(!routes.retiredLines.some((line) => !/^2\.\d+$/.test(line) || routes.lines.some((active) => active.line === line)))
assert.ok(!existsSync(join(output, 'doc/upgrade-guide')), 'Shared upgrade routes were published')

const html = (route) => read(route, 'index.html')
const resolveLink = (href, from) => new URL(href, `https://www.jenkins.io${from}`).pathname
const pagination = (page) => [...page.matchAll(/<nav class="page-pagination" aria-label="Page navigation \((top|bottom)\)">([\s\S]*?)<\/nav>/g)]
const pages = new Set()
const { weekly } = routes
assert.equal(weekly.home, '/doc/lts/weekly/')
for (const { label, line, home, patches, routes: listing } of [...routes.lines, weekly]) {
  assert.equal(label, line === 'weekly' ? 'Weekly' : `${line}.x`)
  assert.equal(listing[''], home)
  for (const page of Object.values(listing)) {
    assert.ok(!pages.has(page) && page.startsWith(home), page)
    pages.add(page)
    assert.ok(existsSync(join(output, page, 'index.html')), page)
  }
  const sidebar = html(home).match(/<details class="navigation" open>([\s\S]*?)<\/aside>/)?.[1]
  assert.ok(sidebar, `Missing sidebar for ${line}`)
  const ordered = [...sidebar.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => resolveLink(href, home))
  assert.deepEqual([...ordered].sort(), Object.values(listing).sort(), `Sidebar should include every page in ${line}`)
  for (const [i, route] of ordered.entries()) {
    const controls = pagination(html(route))
    assert.deepEqual(controls.map(([, position]) => position), ['top', 'bottom'], route)
    for (const [, , markup] of controls) {
      assert.match(markup, /aria-current="page"><span class="pagination-label">Current<\/span>.+<\/span>/)
      for (const [rel, target] of [['prev', ordered[i - 1]], ['next', ordered[i + 1]]]) {
        const href = markup.match(new RegExp(`rel="${rel}" href="([^"]+)"`))?.[1]
        assert.equal(href && resolveLink(href, route), target, `${route}: ${rel}`)
      }
    }
  }
  assert.equal('upgrade-guide/' in listing, line !== 'weekly')
  for (const patch of patches) assert.ok(html(listing['upgrade-guide/']).includes(`id="upgrading-to-jenkins-lts-${patch.replaceAll('.', '-')}"`))
  const properties = html(listing['book/managing/system-properties/'])
  for (const variable of ['ITEM_ROOTDIR', 'JENKINS_HOME', 'ITEM_FULL_NAME', 'ITEM_FULLNAME']) {
    assert.ok(properties.includes(`\${${variable}}`), `Missing literal ${variable} in ${line}`)
  }
  const syntaxRoute = listing['book/pipeline/syntax/']
  const syntax = html(syntaxRoute)
  assert.match(syntax, /<div id="toc" class="toc">/, `Missing Pipeline Syntax table of contents in ${line}`)
  const jenkinsfile = html(listing['book/pipeline/jenkinsfile/'])
  for (const fragment of ['agent', 'environment', 'declarative-pipeline', 'parameters']) {
    assert.ok(jenkinsfile.includes(`href="${syntaxRoute}#${fragment}"`), `Missing local link to ${fragment} in ${line}`)
    assert.ok(syntax.includes(`id="${fragment}"`), `Missing Pipeline Syntax anchor ${fragment} in ${line}`)
  }
}
const [latest, previous] = routes.lines
const docker = 'book/installing/docker/'
const dockerHtml = html(latest.routes[docker])
const blueOceanStart = html(latest.routes['book/blueocean/getting-started/'])
assert.match(blueOceanStart, /href="[^"]*\/css\/font-awesome\.min\.css"/)
assert.match(blueOceanStart, /class="fa icon-note"/)
assert.ok(read('doc/lts/_', 'fonts/fontawesome-webfont.woff2').length)
assert.match(dockerHtml, /<script type="module" src="[^"]*\/js\/site-shell\.mjs"><\/script>/)
assert.match(dockerHtml, /href="[^"]*\/css\/code-copy\.css"/)
assert.match(read('doc/lts/_', 'js/site-shell.mjs'), /from '\.\/code-copy\.mjs'/)
assert.match(dockerHtml, /<link rel="stylesheet" href="[^"]*\/css\/theme\.css">/)
assert.match(dockerHtml, /<jio-navbar [^>]*property="https:\/\/www\.jenkins\.io" theme="auto" showsearchbox>\s*<header/)
assert.match(dockerHtml, /<jio-footer [^>]*githubrepo="jenkins-infra\/jenkins\.io"[^>]*reportaproblemtemplate="4-bug\.yml">\s*<footer/)
assert.doesNotMatch(dockerHtml, /<jio-footer [^>]*sourcepath=/)
const selector = dockerHtml.match(/<aside class="sidebar">\s*<nav[^>]*>\s*<a class="lts-home"[^>]*>LTS documentation<\/a>\s*<details class="versions">([\s\S]*?)<\/details>\s*<details class="navigation"/)?.[1]
assert.ok(selector, 'Expected version selector below the LTS documentation link in the sidebar')
assert.ok(selector.includes(`<summary>LTS ${latest.label}</summary>`))
assert.ok(selector.includes(`<span aria-current="page">${latest.label}</span>`))
assert.equal([...selector.matchAll(/<li(?:\s|>)/g)].length, routes.lines.length + 2)
assert.match(selector, /<li class="versions-more"><a href="\/doc\/upgrade-guide\/"[^>]*>More\.\.\.<\/a><\/li>\s*<\/ul>\s*$/)
assert.ok(selector.includes(`${previous.routes[docker].slice('/doc'.length)}"`), 'No same-page version link')
assert.match(dockerHtml, /aria-current="page">Docker<\/a>/)
assert.ok(dockerHtml.includes(`jenkins\/jenkins:${latest.line}.1`), 'Missing pinned Docker image tag')
assert.match(dockerHtml, /<h2 id="installing-docker">/)
assert.match(dockerHtml, /<h3 id="on-macos-and-linux">/)
assert.doesNotMatch(html(latest.routes['book/installing/kubernetes/']), /Unresolved include directive/)
assert.match(html(latest.routes['tutorials/']), /<h1>Tutorials overview<\/h1>/)
const tutorial = html(latest.routes['tutorials/build-a-cpp-app-with-jenkins/'])
assert.match(tutorial, /<div id="toc" class="toc">/)
assert.match(tutorial, /<h2 id="prerequisites">/)
assert.match(tutorial, /<h2 id="fork-sample-repository">/)
assert.match(tutorial, /<h3 id="viewing-the-results">/)
const blueOcean = html(latest.routes['tutorials/create-a-pipeline-in-blue-ocean/'])
assert.match(blueOcean, /<h2 id="run-jenkins-in-docker">/)
assert.match(blueOcean, /<h3 id="on-macos-and-linux">/)

const weeklyDocker = html(weekly.routes[docker])
assert.ok(selector.includes(`${weekly.routes[docker].slice('/doc'.length)}">Weekly</a>`), 'No same-page weekly link')
assert.match(weeklyDocker, /<summary>Weekly<\/summary>/)
assert.match(weeklyDocker, /<p class="version-label">Jenkins Weekly<\/p>/)
assert.match(weeklyDocker, /<title>[^<]* \| Jenkins Weekly Documentation<\/title>/)
assert.ok(weeklyDocker.includes(`jenkins/jenkins:${latest.patches.at(-1)}`), 'Weekly needs a real Docker image tag')
for (const route of Object.values(weekly.routes)) assert.doesNotMatch(html(route), /Unresolved include directive|include::doc\//, route)

const changedKey = Object.keys(latest.routes).find((key) => !routes.lines.at(-1).routes[key])
if (changedKey) assert.match(html(latest.routes[changedKey]), /<small>Overview<\/small>/)
const aliasSources = new Set()
const redirectMap = new Map(redirects.map(({ from, to }) => [from, to]))
for (const { from, to } of redirects) {
  assert.ok(!aliasSources.has(from) && !pages.has(from))
  aliasSources.add(from)
  assert.ok(html(from).includes('<noscript><meta http-equiv="refresh"'))
  assert.match(html(from), /<main><p>Page moved to <a href="/)
  assert.ok(pages.has(to.split(/[?#]/)[0]) || to.startsWith('https://www.jenkins.io/'), `${from} → ${to}`)
}
assert.equal(redirectMap.get(`/doc/${docker}`), latest.routes[docker])
assert.equal(redirectMap.get('/doc/book/'), latest.routes['book/'])
assert.equal(redirectMap.get('/doc/tutorials/'), latest.routes['tutorials/'])
assert.equal(redirectMap.get('/doc/book/getting-started/installing/'), latest.routes['book/installing/'])
assert.equal(redirectMap.get('/doc/book/operating/agents/'), latest.routes['book/managing/nodes/'])
for (const [key, route] of Object.entries(weekly.routes)) {
  if (/^(book|tutorials)\//.test(key) && !latest.routes[key] && !redirectMap.has(latest.home + key)) {
    assert.equal(redirectMap.get(`/doc/${key}`), route, 'Pages missing from the latest LTS should open in weekly')
  }
}
assert.ok(!redirectMap.has('/doc/tutorials/this-page-never-existed/'))
assert.match(html(`/doc/${docker}`), /src="\/doc\/lts\/_\/js\/legacy-redirect-client\.mjs"/)
for (const file of ['css/site.css', 'css/theme.css', 'css/code-copy.css', 'js/site.js', 'js/site-shell.mjs', 'js/code-copy.mjs', 'js/legacy-redirect-client.mjs', 'img/jenkins.svg']) {
  assert.ok(read('doc/lts/_', file).length)
}
console.log(`Verified ${pages.size} versioned pages, ${redirects.length} redirects, and the version selector.`)
