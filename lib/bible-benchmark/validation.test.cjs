const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEndpoint, validateRequestInput, extractText } = require("./validation.cjs");

const xai = "https://api.x.ai/v1";

test("accepts provider endpoint with its configured HTTPS host", () => {
  assert.equal(validateEndpoint(xai, "xai", xai), xai);
});
test("normalizes trailing slash without changing a base path", () => {
  assert.equal(validateEndpoint("https://api.x.ai/v1///", "xai", xai), xai);
});
test("rejects a provider endpoint swapped to an unrelated host", () => {
  assert.throws(() => validateEndpoint("https://attacker.example/v1", "xai", xai), /нельзя менять/);
});
test("requires explicit host allowlist for custom providers", () => {
  assert.throws(() => validateEndpoint("https://custom.example/v1", "custom", "", []), /не разрешён/);
  assert.equal(
    validateEndpoint("https://custom.example/v1", "custom", "", ["custom.example"]),
    "https://custom.example/v1"
  );
});
test("rejects plain HTTP, credentials, query strings and fragments", () => {
  for (const value of [
    "http://api.x.ai/v1",
    "https://user:pass@api.x.ai/v1",
    "https://api.x.ai/v1?token=bad",
    "https://api.x.ai/v1#fragment"
  ]) assert.throws(() => validateEndpoint(value, "xai", xai));
});
test("rejects loopback, link-local, private IPs and local hostnames", () => {
  for (const host of [
    "127.0.0.1", "10.2.3.4", "192.168.1.2", "172.16.0.1", "172.31.4.5",
    "169.254.169.254", "[::1]", "localhost", "service.local", "metadata.google.internal"
  ]) assert.throws(() => validateEndpoint("https://" + host + "/v1", "custom", "", [host]));
});
test("validates provider keys, model identifiers and prompt limits", () => {
  assert.deepEqual(
    validateRequestInput({key:"secret",model:"model-v1",action:"probe",prompt:""}),
    {key:"secret",model:"model-v1",action:"probe",prompt:""}
  );
  assert.throws(() => validateRequestInput({key:"",model:"model-v1",prompt:"x"}));
  assert.throws(() => validateRequestInput({key:"secret",model:"",prompt:"x"}));
  assert.throws(() => validateRequestInput({key:"secret",model:"model-v1",prompt:"  "}));
  assert.equal(validateRequestInput({key:"secret",model:"model-v1",prompt:"x".repeat(28000)}).prompt.length,28000);
  assert.throws(() => validateRequestInput({key:"secret",model:"model-v1",prompt:"x".repeat(28001)}));
});
test("extracts OpenAI chat string and multipart text", () => {
  assert.equal(extractText({choices:[{message:{content:" answer "}}]}),"answer");
  assert.equal(extractText({choices:[{message:{content:[{text:"one "},{text:"two"}]}}]}),"one two");
});
test("extracts Anthropic Messages and OpenAI Responses text", () => {
  assert.equal(extractText({content:[{type:"text",text:"claude"}]}),"claude");
  assert.equal(extractText({output_text:"response api"}),"response api");
  assert.equal(extractText({output:[{content:[{type:"output_text",text:"first"}]},{content:[{type:"output_text",text:"second"}]}]}),"first\nsecond");
});
test("does not treat reasoning-only or empty payloads as final answers", () => {
  assert.equal(extractText({choices:[{message:{reasoning_content:"internal only",content:null}}]}),"");
  assert.equal(extractText({}),"");
});
