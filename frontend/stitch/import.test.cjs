const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");

const directory = join(__dirname, "designs");
const files = readdirSync(directory);
const client = readFileSync(join(__dirname, "app.js"), "utf8");

test("each of the 13 exported screens is present and linked", () => {
  assert.equal(files.length, 13);
  for (const file of files) {
    assert.match(file, /^[a-z0-9_]+\.html$/);
    assert.ok(client.includes(file.slice(0, -5)));
    assert.match(readFileSync(join(directory, file), "utf8"), /src="\.\.\/app\.js"/);
  }
});

test("exported forms and template event handlers are inactive", () => {
  for (const file of files) {
    const html = readFileSync(join(directory, file), "utf8");
    assert.doesNotMatch(html, /<form\b|\son\w+\s*=/i);
    const sources = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(([, src]) => src);
    assert.ok(sources.every(src => src === "../app.js" || src.startsWith("https://cdn.tailwindcss.com")));
  }
});
