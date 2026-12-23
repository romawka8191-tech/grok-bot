import { NextRequest, NextResponse } from "next/server";
import { ENGINES, SYSTEM_PROMPT, type EngineId } from "@/lib/bible-benchmark/config";

export const runtime = "nodejs";
export const maxDuration = 120;

function endpoint(raw: string, id: EngineId) {
  let clean = raw.trim();
  while (clean.endsWith("/")) clean = clean.slice(0, -1);
  const u = new URL(clean);
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) {
    throw new Error("Base URL должен быть HTTPS без credentials, query и hash.");
  }
  // Reject IP literals and local hostnames. Custom providers also need an explicit
  // deployment-side hostname allowlist to avoid turning this endpoint into an SSRF proxy.
  const isIpLiteral = host.includes(":") || host.split(".").every((part) => part !== "" && /^[0-9]+$/.test(part));
  const localHost =
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "metadata.google.internal" ||
    host === "169.254.169.254" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.");
  const parts = host.split(".").map(Number);
  const private172 = parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31;
  if (isIpLiteral || localHost || private172) throw new Error("IP-адреса и локальные/private host запрещены.");
  if (id !== "custom") {
    const known = ENGINES.find((x) => x.id === id);
    if (!known || host !== new URL(known.baseUrl).hostname.toLowerCase()) {
      throw new Error("Base URL этого провайдера нельзя менять.");
    }
  } else {
    const allowed = (process.env.BIBLE_BENCH_CUSTOM_HOSTS || "")
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    if (!allowed.includes(host)) {
      throw new Error("Custom host не разрешён. Добавьте его в BIBLE_BENCH_CUSTOM_HOSTS в Vercel.");
    }
  }
  return clean;
}

function textOf(payload: any) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((part: any) => part?.text || "").join("").trim();
  }
  if (Array.isArray(payload?.content)) {
    return payload.content
      .map((part: any) => (part?.type === "text" ? part.text : ""))
      .join("\n")
      .trim();
  }
  return "";
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const body = await req.json();
    const id = String(body.engineId || "") as EngineId;
    const engine = ENGINES.find((entry) => entry.id === id);
    if (!engine) return NextResponse.json({ ok: false, error: "Неизвестный маршрут." }, { status: 400 });

    const key = String(body.apiKey || "").trim();
    const model = String(body.model || "").trim();
    const action = body.action === "probe" ? "probe" : "completion";
    const prompt = String(body.prompt || "");
    if (!key || key.length > 4096 || !model || model.length > 200) {
      return NextResponse.json({ ok: false, error: "Нужны API key и точный model ID." }, { status: 400 });
    }
    if (action === "completion" && (!prompt.trim() || prompt.length > 12000)) {
      return NextResponse.json({ ok: false, error: "Пустой или слишком длинный prompt." }, { status: 400 });
    }

    const base = endpoint(String(body.baseUrl || engine.baseUrl), id);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 100000);
    try {
      let response: Response;
      if (engine.protocol === "anthropic") {
        const url = base.endsWith("/v1") ? base + "/messages" : base + "/v1/messages";
        response = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: action === "probe" ? 24 : 1400,
            system: SYSTEM_PROMPT,
            messages: [{ role: "user", content: action === "probe" ? "Ответь одним словом: ГОТОВ." : prompt }],
          }),
        });
      } else {
        const headers: Record<string, string> = {
          "content-type": "application/json",
          authorization: "Bearer " + key,
        };
        if (id === "openrouter") {
          headers["HTTP-Referer"] = "https://grok-bot-six.vercel.app";
          headers["X-Title"] = "Bible Engine Benchmark";
        }
        response = await fetch(base + "/chat/completions", {
          method: "POST",
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: action === "probe" ? "Ответь одним словом: ГОТОВ." : prompt },
            ],
            max_tokens: action === "probe" ? 24 : 1400,
            stream: false,
            ...(id === "nvidia" ? { chat_template_kwargs: { enable_thinking: false } } : {}),
          }),
        });
      }

      const raw = await response.text();
      let payload: any = {};
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch {
        payload = { raw };
      }
      if (!response.ok) {
        let message = String(payload?.error?.message || payload?.message || payload?.detail || payload?.raw || response.statusText);
        if (key) message = message.split(key).join("[REDACTED_KEY]");
        return NextResponse.json({
          ok: false,
          engineId: id,
          model,
          httpStatus: response.status,
          error: message.slice(0, 1200),
          latencyMs: Date.now() - started,
          requestId: response.headers.get("x-request-id") || undefined,
        });
      }

      const answer = textOf(payload);
      if (!answer) {
        return NextResponse.json({
          ok: false,
          engineId: id,
          model,
          httpStatus: response.status,
          error: "Провайдер вернул пустой ответ.",
          latencyMs: Date.now() - started,
        });
      }
      return NextResponse.json({
        ok: true,
        engineId: id,
        model,
        answer: action === "probe" ? "PROBE_OK" : answer,
        httpStatus: response.status,
        latencyMs: Date.now() - started,
        requestId: payload?.id || response.headers.get("x-request-id") || undefined,
        usage: payload?.usage || null,
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return NextResponse.json({
      ok: false,
      error: aborted
        ? "Timeout 100s; automatic retry was not performed."
        : error instanceof Error
          ? error.message
          : "Request failed",
    });
  }
}
