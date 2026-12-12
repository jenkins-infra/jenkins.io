import assert from 'node:assert/strict';
import test from 'node:test';
import { createLtsAliasResolver, nginxLtsAliases } from './lts-aliases.mjs';

const line = (version, keys) => {
  const home = `/doc/lts/${version}/`;
  return { line: version, home, patches: [`${version}.1`],
    routes: Object.fromEntries(['', ...keys].map((key) => [key, home + key])) };
};

test('LTS aliases follow the selected line and continue to resolve after retirement', () => {
  const newest = line('2.580', ['book/installing/']);
  const oldest = line('2.565', ['book/installing/', 'book/removed/']);
  const inventory = { latest: newest.line, lines: [newest, oldest], retiredLines: ['2.452'] };
  const resolve = createLtsAliasResolver(inventory);
  assert.equal(resolve('/doc/lts/2.452/book/installing/index.html'), newest.routes['book/installing/']);
  assert.equal(resolve('/doc/lts/2.565.1/book/installing'), oldest.routes['book/installing/']);
  assert.equal(resolve('/doc/lts/2.565.x/unknown/'), oldest.home);
  assert.equal(resolve('/doc/lts/2.565.999/'), undefined);
  assert.equal(resolve('/doc/lts/2.565/book/installing/'), undefined);

  const promoted = { ...inventory, lines: [newest], retiredLines: ['2.565', ...inventory.retiredLines] };
  const resolvePromoted = createLtsAliasResolver(promoted);
  assert.equal(resolvePromoted('/doc/lts/2.565.1/book/installing'), newest.routes['book/installing/']);
  assert.equal(resolvePromoted('/doc/lts/2.565/book/removed/'), newest.home);
  const { http, server } = nginxLtsAliases(promoted);
  assert.ok(http.includes('(?:2\\.565|2\\.452)'));
  assert.match(http, /map \$uri \$jenkins_lts_unknown_version \{[^}]*\bvolatile;/);
  assert.ok(server.indexOf('return 302') < server.indexOf('return 404'));
});
