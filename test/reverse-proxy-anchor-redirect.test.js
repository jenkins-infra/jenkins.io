const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ADOC_PATH = path.resolve(
  __dirname,
  "..",
  "content",
  "doc",
  "book",
  "system-administration",
  "reverse-proxy-configuration-with-jenkins",
  "index.adoc",
);
const ADOC_SOURCE = fs.readFileSync(ADOC_PATH, "utf8");
const SCRIPT_MATCH = ADOC_SOURCE.match(/<script>\n([\s\S]*?)\n<\/script>/);
if (!SCRIPT_MATCH) {
  throw new Error("inline <script> block not found in reverse proxy page");
}
const INLINE_SCRIPT = SCRIPT_MATCH[1];

function runWithHash(hash) {
  const calls = [];
  const sandbox = {
    window: {
      location: {
        hash,
        replace(url) {
          calls.push(url);
        },
      },
    },
  };
  vm.runInNewContext(INLINE_SCRIPT, sandbox);
  return calls;
}

test("reverse proxy anchor redirect", async (t) => {
  await t.test("redirects a recognized legacy anchor", () => {
    assert.deepEqual(runWithHash("#running-jenkins-behind-nginx"), [
      "/doc/book/system-administration/reverse-proxy-configuration-with-jenkins/reverse-proxy-configuration-nginx/",
    ]);
  });

  await t.test("does not redirect to /undefined for an unknown hash", () => {
    assert.deepEqual(runWithHash("#configuration-examples"), []);
  });

  await t.test("does not redirect for prototype property names", () => {
    assert.deepEqual(runWithHash("#constructor"), []);
    assert.deepEqual(runWithHash("#__proto__"), []);
  });

  await t.test("does nothing without a hash", () => {
    assert.deepEqual(runWithHash(""), []);
  });
});
