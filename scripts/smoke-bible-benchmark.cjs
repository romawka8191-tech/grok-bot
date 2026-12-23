const { spawn } = require("node:child_process");

const port = 3333;
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  stdio: "ignore",
  env: { ...process.env, PORT: String(port) },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestJson(path, body) {
  return fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function main() {
  let ready = false;
  for (let i = 0; i < 40; i += 1) {
    if (child.exitCode !== null) throw new Error("Next.js production server exited before becoming ready.");
    try {
      const response = await fetch(base + "/api/bible-benchmark");
      if (response.status === 405) {
        ready = true;
        break;
      }
    } catch {
      // The production server is still starting.
    }
    await sleep(500);
  }
  if (!ready) throw new Error("Production server did not become ready within 20 seconds.");

  const unknown = await requestJson("/api/bible-benchmark", { engineId: "unknown" });
  if (unknown.status !== 400) throw new Error(`Unknown provider should return 400; got ${unknown.status}.`);
  const unknownBody = await unknown.json();
  if (unknownBody.ok !== false || !String(unknownBody.error).includes("Неизвестный маршрут")) {
    throw new Error("Unknown provider did not return the expected safe error.");
  }

  const missingKey = await requestJson("/api/bible-benchmark", {
    engineId: "xai", model: "grok-4.6", apiKey: "", action: "completion", prompt: "test"
  });
  if (missingKey.status !== 400) throw new Error(`Missing API key should return 400; got ${missingKey.status}.`);

  const blockedHost = await requestJson("/api/bible-benchmark", {
    engineId: "xai", model: "grok-4.6", apiKey: "dummy-not-real", action: "completion",
    prompt: "test", baseUrl: "https://untrusted.example/v1"
  });
  if (blockedHost.status !== 400) throw new Error(`Untrusted provider host should return 400; got ${blockedHost.status}.`);
  const blockedBody = await blockedHost.json();
  if (!String(blockedBody.error).includes("нельзя менять")) {
    throw new Error("Untrusted provider host was not rejected by the endpoint allowlist.");
  }

  const customHost = await requestJson("/api/bible-benchmark", {
    engineId: "custom", model: "model-v1", apiKey: "dummy-not-real", action: "completion",
    prompt: "test", baseUrl: "https://custom.example/v1"
  });
  if (customHost.status !== 400) throw new Error(`Unlisted custom host should return 400; got ${customHost.status}.`);

  console.log("Production smoke tests passed: GET method guard, unknown provider, missing key, provider host allowlist, custom host allowlist.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    child.kill("SIGTERM");
    await sleep(250);
    if (child.exitCode === null) child.kill("SIGKILL");
  });
