import { NextRequest, NextResponse } from "next/server";
import { ENGINES, SYSTEM_PROMPT, type EngineId } from "@/lib/bible-benchmark/config";

const {
  validateEndpoint,
  validateRequestInput,
  extractText,
} = require("@/lib/bible-benchmark/validation.cjs") as {
  validateEndpoint: (raw: string, engineId: EngineId, knownBaseUrl: string, allowedCustomHosts?: string[]) => string;
  validateRequestInput: (input: { key: unknown; model: unknown; action: unknown; prompt: unknown }) => {
    key: string; model: string; action: "probe" | "completion"; prompt: string;
  };
  extractText: (payload: unknown) => string;
};

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > 65536) {
      return NextResponse.json({ ok: false, error: "Слишком большой запрос." }, { status: 413 });
    }
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: "Ожидался JSON-объект." }, { status: 400 });
    }

    const id = String(body.engineId || "") as EngineId;
    const engine = ENGINES.find((entry) => entry.id === id);
    if (!engine) {
      return NextResponse.json({ ok: false, error: "Неизвестный маршрут." }, { status: 400 });
    }

    const input = validateRequestInput({
      key: body.apiKey,
      model: body.model,
      action: body.action,
      prompt: body.prompt,
    });
    const allowedCustomHosts = (process.env.BIBLE_BENCH_CUSTOM_HOSTS || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    const base = validateEndpoint(
      String(body.baseUrl || engine.baseUrl),
      id,
      engine.baseUrl,
      allowedCustomHosts
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 100000);
    try {
      let response: Response;
      const userPrompt = input.action === "probe" ? "Ответь одним словом: ГОТОВ." : input.prompt;
      if (engine.protocol === "anthropic") {
        const url = base.endsWith("/v1") ? base + "/messages" : base + "/v1/messages";
        response = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            "x-api-key": input.key,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: input.model,
            max_tokens: input.action === "probe" ? 128 : 1400,
            system: SYSTEM_PROMPT,
            messages: [{ role: "user", content: userPrompt }],
          }),
        });
      } else if (engine.protocol === "responses") {
        response = await fetch(base + "/responses", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            authorization: "Bearer " + input.key,
          },
          body: JSON.stringify({
            model: input.model,
            input: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userPrompt },
            ],
            max_output_tokens: input.action === "probe" ? 128 : 1400,
            store: false,
          }),
        });
      } else {
        const headers: Record<string, string> = {
          "content-type": "application/json",
          authorization: "Bearer " + input.key,
        };
        if (id === "openrouter") {
          headers["HTTP-Referer"] = "https://grok-bot-six.vercel.app";
          headers["X-Title"] = "Bible Engine Benchmark";
        }
        const tokenLimit = input.action === "probe" ? 128 : 1400;
        response = await fetch(base + "/chat/completions", {
          method: "POST",
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            model: input.model,
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userPrompt },
            ],
            max_tokens: tokenLimit,
            stream: false,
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
        let message = String(
          payload?.error?.message ||
          payload?.message ||
          payload?.detail ||
          payload?.raw ||
          response.statusText
        );
        if (input.key) message = message.split(input.key).join("[REDACTED_KEY]");
        return NextResponse.json({
          ok: false,
          engineId: id,
          model: input.model,
          httpStatus: response.status,
          error: message.slice(0, 1200),
          latencyMs: Date.now() - started,
          requestId: response.headers.get("x-request-id") || undefined,
        }, { status: 502 });
      }

      const answer = extractText(payload);
      if (!answer) {
        return NextResponse.json({
          ok: false,
          engineId: id,
          model: input.model,
          httpStatus: response.status,
          error: "Провайдер вернул пустой ответ.",
          latencyMs: Date.now() - started,
        }, { status: 502 });
      }
      return NextResponse.json({
        ok: true,
        engineId: id,
        model: input.model,
        answer: input.action === "probe" ? "PROBE_OK" : answer,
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
    const message = aborted
      ? "Timeout 100s; automatic retry was not performed."
      : error instanceof Error
        ? error.message
        : "Request failed";
    return NextResponse.json(
      { ok: false, error: message },
      { status: aborted ? 504 : 400 }
    );
  }
}
