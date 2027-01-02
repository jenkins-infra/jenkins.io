const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

test("link checker ignores external links and handles hostile robots.txt paths", { timeout: 15000 }, async () => {
  const longPath = `/${"a".repeat(120)}.css`;
  const server = http.createServer((request, response) => {
    response.setHeader("Content-Type", request.url === "/robots.txt" ? "text/plain" : "text/html");
    if (request.url === "/robots.txt") {
      response.end("User-agent: *\nDisallow: /************.js$\n");
    } else if (request.url === "/") {
      response.end('<a href="/nested/">nested</a><a href="http://example.invalid/external">external</a>');
    } else if (request.url === "/nested/") {
      response.end(`<a href="${longPath}">long path</a><a href="/missing">missing</a>`);
    } else if (request.url === longPath) {
      response.end("ok");
    } else {
      response.writeHead(404);
      response.end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const baseUrl = `http://localhost:${server.address().port}`;
    const output = await new Promise((resolve, reject) => {
      const checker = spawn(process.execPath, [
        path.resolve(__dirname, "../node_modules/linkinator/build/src/cli.js"),
        `${baseUrl}/`,
        "--recurse",
        "--skip",
        `^(?!${baseUrl}(?:/|$))`,
        "--concurrency",
        "4",
        "--verbosity",
        "warning",
      ]);
      let text = "";
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        checker.kill("SIGKILL");
      }, 8000);
      checker.stdout.on("data", (chunk) => (text += chunk));
      checker.stderr.on("data", (chunk) => (text += chunk));
      checker.once("error", reject);
      checker.once("close", (code) => {
        clearTimeout(timeout);
        resolve({ code, signal: checker.signalCode, text, timedOut });
      });
    });

    assert.equal(output.timedOut, false, "the crawler should finish before the watchdog kills it");
    assert.notEqual(output.code, null, "the crawler should exit normally, not be killed by a signal");
    assert.notEqual(output.code, 0, "the deliberately broken internal link should fail the check");
    assert.match(output.text, /\/nested\//, "the crawler should follow same-origin links recursively");
    assert.match(output.text, /\/missing/, "the crawler should report a broken internal link");
    assert.doesNotMatch(output.text, /example\.invalid/, "external links should be skipped");
    assert.doesNotMatch(output.text, /timed out|timeout/i, "hostile robots.txt should not stall the crawler");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
