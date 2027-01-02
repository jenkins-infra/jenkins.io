const http = require("node:http");

const url = process.argv[2];
const timeoutMs = 5000;
const retryDelayMs = 100;
const requestTimeoutMs = 500;
const deadline = Date.now() + timeoutMs;

function waitForServer() {
  const request = http.get(url, (response) => {
    response.resume();
  });

  request.once("response", () => process.exit(0));
  request.setTimeout(requestTimeoutMs, () => request.destroy(new Error("request timed out")));
  request.once("error", (error) => {
    if (Date.now() >= deadline) {
      console.error(`Server at ${url} did not become ready within ${timeoutMs} ms: ${error.message}`);
      process.exit(1);
    }
    setTimeout(waitForServer, retryDelayMs);
  });
}

if (!url) {
  console.error("Usage: node scripts/wait-for-http.js URL");
  process.exit(1);
}

waitForServer();
