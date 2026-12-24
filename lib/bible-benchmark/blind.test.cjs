const test = require("node:test");
const assert = require("node:assert/strict");
const { createBlindMap, withoutApiKeys } = require("./blind.js");

test("creates a unique anonymous label for every engine", () => {
  const ids = ["xai", "openai", "nvidia", "kimi", "qwen", "openrouter", "anthropic", "custom"];
  const map = createBlindMap(ids, () => 0.37);
  assert.deepEqual(Object.keys(map).sort(), ids.slice().sort());
  assert.equal(new Set(Object.values(map)).size, ids.length);
  assert.ok(Object.values(map).every((label) => /^Движок [A-H]$/.test(label)));
});

test("uses an injected random source for repeatable blind assignment", () => {
  const ids = ["one", "two", "three", "four"];
  const random = () => 0;
  assert.deepEqual(createBlindMap(ids, random), createBlindMap(ids, random));
});

test("rejects duplicate or empty engine identifiers", () => {
  assert.throws(() => createBlindMap([]), /non-empty/);
  assert.throws(() => createBlindMap(["x", "x"]), /unique/);
  assert.throws(() => createBlindMap([""]), /unique/);
});

test("removes API keys from the durable configuration copy", () => {
  const config = {
    xai: { enabled: true, key: "secret-1", model: "grok" },
    openai: { enabled: false, key: "secret-2", model: "gpt" },
  };
  const safe = withoutApiKeys(config);
  assert.equal(safe.xai.key, "");
  assert.equal(safe.openai.key, "");
  assert.equal(safe.xai.model, "grok");
  assert.equal(config.xai.key, "secret-1");
});
