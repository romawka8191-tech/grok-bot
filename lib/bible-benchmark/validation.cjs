const net = require("node:net");

function validateEndpoint(raw, engineId, knownBaseUrl, allowedCustomHosts = []) {
  if (typeof raw !== "string" || raw.trim().length < 8 || raw.length > 500) {
    throw new Error("Некорректный Base URL.");
  }
  let clean = raw.trim();
  while (clean.endsWith("/")) clean = clean.slice(0, -1);
  let url;
  try {
    url = new URL(clean);
  } catch {
    throw new Error("Base URL не является корректным URL.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const ipHost = host.replace(/^\[/, "").replace(/\]$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Base URL должен быть HTTPS без credentials, query и hash.");
  }
  if (net.isIP(ipHost)) {
    throw new Error("IP-адреса и локальные/private host запрещены.");
  }
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost") ||
    host === "metadata.google.internal" ||
    host === "metadata.google" ||
    host.endsWith(".internal")
  ) {
    throw new Error("IP-адреса и локальные/private host запрещены.");
  }

  if (engineId !== "custom") {
    let expected;
    try {
      expected = new URL(knownBaseUrl).hostname.toLowerCase().replace(/\.$/, "");
    } catch {
      throw new Error("Для провайдера не задан проверенный Base URL.");
    }
    if (host !== expected) {
      throw new Error("Base URL этого провайдера нельзя менять.");
    }
  } else {
    const allowed = allowedCustomHosts
      .map((value) => String(value).trim().toLowerCase().replace(/\.$/, ""))
      .filter(Boolean);
    if (!allowed.includes(host)) {
      throw new Error("Custom host не разрешён. Добавьте его в BIBLE_BENCH_CUSTOM_HOSTS в Vercel.");
    }
  }
  return clean;
}

function validateRequestInput(input) {
  const key = typeof input.key === "string" ? input.key.trim() : "";
  const model = typeof input.model === "string" ? input.model.trim() : "";
  const action = input.action === "probe" ? "probe" : "completion";
  const prompt = typeof input.prompt === "string" ? input.prompt : "";
  if (!key || key.length > 4096 || !model || model.length > 200) {
    throw new Error("Нужны API key и точный model ID.");
  }
  if (action === "completion" && (!prompt.trim() || prompt.length > 28000)) {
    throw new Error("Пустой или слишком длинный prompt.");
  }
  return { key, model, action, prompt };
}

function extractText(payload) {
  const chatContent = payload && payload.choices && payload.choices[0] &&
    payload.choices[0].message && payload.choices[0].message.content;
  if (typeof chatContent === "string") return chatContent.trim();
  if (Array.isArray(chatContent)) {
    return chatContent.map((part) => part && part.text || "").join("").trim();
  }
  if (Array.isArray(payload && payload.content)) {
    return payload.content
      .map((part) => part && part.type === "text" ? part.text : "")
      .join("\n")
      .trim();
  }
  if (typeof (payload && payload.output_text) === "string") return payload.output_text.trim();
  if (Array.isArray(payload && payload.output)) {
    return payload.output
      .flatMap((item) => Array.isArray(item && item.content) ? item.content : [])
      .map((part) => part && part.text || "")
      .join("\n")
      .trim();
  }
  return "";
}

module.exports = { validateEndpoint, validateRequestInput, extractText };
