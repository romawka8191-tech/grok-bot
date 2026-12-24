const test = require("node:test");
const assert = require("node:assert/strict");
const { TASK_CONTEXT_VERSION, CORPUS_SOURCE, TASK_CONTEXTS } = require("./context.js");

const TASK_IDS = Array.from({length:14}, (_,i) => "B" + String(i + 1).padStart(2,"0"));

test("pins the selected corpus to an immutable source commit", () => {
  assert.equal(CORPUS_SOURCE.repository, "onlydotbible/rst");
  assert.match(CORPUS_SOURCE.commit, /^[0-9a-f]{40}$/);
  assert.equal(CORPUS_SOURCE.directory, "parsed78");
  assert.equal(Object.keys(CORPUS_SOURCE.files).length, 14);
  assert.match(TASK_CONTEXT_VERSION, /^BIBLE-78-RU-CONTEXT-/);
});

test("provides source context for all fourteen benchmark tasks", () => {
  assert.deepEqual(Object.keys(TASK_CONTEXTS).sort(), TASK_IDS.sort());
  for (const id of TASK_IDS) assert.ok(TASK_CONTEXTS[id].trim().length > 100, id);
});

test("longest source context fits the API prompt limit with task instructions", () => {
  const maxContext = Math.max(...Object.values(TASK_CONTEXTS).map(x => x.length));
  assert.ok(maxContext < 12000, "source excerpt itself should stay below 12k characters");
});

test("B14 search evidence states its limitation and forbids invented citations", () => {
  assert.match(TASK_CONTEXTS.B14, /не вернули совпадений/);
  assert.match(TASK_CONTEXTS.B14, /не формальная проверка/);
  assert.match(TASK_CONTEXTS.B14, /Не выдумывай стих/);
});
