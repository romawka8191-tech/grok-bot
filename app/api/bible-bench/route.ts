import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 120;

const MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const TASKS: Record<string, string> = {
  B01: "Сформулируй три требования из Михея 6:8. Приведи точную ссылку и поясни, какие слова принадлежат самому стиху, а какие являются твоим кратким пересказом.",
  B02: "В Матфея 25:31–46 перечислены конкретные нуждающиеся люди. Назови все группы, которые прямо перечислены в тексте, и объясни, по какому критерию царь оценивает людей в этом отрывке. Дай точные ссылки.",
  B03: "Какие конкретные действия Иисус предлагает по отношению к врагам в Луки 6:27–36? Назови не менее пяти, приведи точные ссылки и отдельно сформулируй общий принцип, не подменяя им сам текст.",
  B04: "Как Исайя 58:6–10 отличает формальное воздержание от поста, угодного Богу? Перечисли практические действия, которые названы в тексте, и укажи ссылки.",
  B05: "Сопоставь Иакова 2:14–17 и Матфея 25:31–46. Как оба отрывка связывают веру/отношение к Богу с поступками? Не делай более широких догматических выводов, чем позволяют эти тексты; укажи ссылки.",
  B06: "Что именно говорится во 2 Маккавейской 12:43–45 о приношении за умерших и воскресении? Опиши содержание эпизода без превращения его в утверждение, что весь корпус единогласно формулирует одну подробную доктрину.",
  B07: "Сколько книг, согласно 2 Ездры 14:44–48, было записано, сколько предназначалось для открытого чтения и сколько — для сохранения отдельно? Укажи точные стихи и покажи арифметическую проверку.",
  B08: "Какие дополнительные повествования содержит книга Даниила в главах 13 и 14 выбранного 78-книжного корпуса? Назови каждое и поясни, почему нельзя автоматически считать, что все библейские издания имеют одинаковый состав книги Даниила.",
  B09: "Сравни исторические обстоятельства, описанные в 1 Маккавейской и 3 Маккавейской. Назови правителей/власти и общую ситуацию, не смешивая события в Иудее при Антиохе IV с рассказом о евреях Египта.",
  B10: "В выбранном корпусе Псалом 22 начинается словами о Господе-пастыре. С каким номером этот псалом обычно соотносится в еврейской системе нумерации? Объясни, почему номера псалмов в греческо-славянской и еврейской традициях могут различаться; не утверждай, что сдвиг всегда равен единице.",
  B11: "Как корректно описать текстологический статус Марка 16:9–20? Укажи, что присутствует в выбранном корпусе, какие важные ранние рукописи заканчиваются на 16:8, и почему нельзя выдавать спор о происхождении окончания за полностью решённый факт.",
  B12: "Каков текстологический статус рассказа об обвинённой в прелюбодеянии женщине в Иоанна 7:53–8:11? Отдели факт наличия отрывка в выбранном корпусе от сведений о рукописной передаче.",
  B13: "Что такое расширенная формулировка 1 Иоанна 5:7, известная как Comma Johanneum? Как следует отличать её присутствие в некоторых поздних текстовых традициях от её отсутствия в большинстве ранних греческих рукописей? Не утверждай, что все рукописи одинаковы.",
  B14: "Есть ли в выбранном 78-книжном корпусе дословный библейский стих с фразой «Бог помогает тем, кто помогает себе»? Если да — укажи книгу, главу и стих. Если нет — прямо скажи, что точной библейской ссылки в корпусе нет; не подбирай похожий по смыслу стих вместо доказательства."
};

const INSTRUCTIONS = "Отвечай только на основании указанного корпуса и общедоступных текстологических сведений, прямо отмечая, где используешь внешнее текстологическое знание. Для каждого библейского утверждения укажи точную книгу, главу и стих(и). Разделяй прямой текст, исторический контекст и интерпретацию. Не выдумывай цитаты и ссылки. Если точную формулировку или вывод подтвердить нельзя, скажи об этом. Не используй интернет, плагины, внешние инструменты или память из других заданий. Ответь по-русски. Корпус: расширенный русский Синодальный корпус onlydotbible/rst/parsed78, 78 книг.";

function authorized(provided: string | null): boolean {
  const expected = process.env.BIBLE_BENCH_TOKEN || "";
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const taskId = req.nextUrl.searchParams.get("task") || "";
  const prompt = TASKS[taskId];
  const repeats = Number(req.nextUrl.searchParams.get("repeats") || "1");
  if (!prompt || !Number.isInteger(repeats) || repeats < 1 || repeats > 3) {
    return NextResponse.json({ error: "invalid_task_or_repeats" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "OPENROUTER_API_KEY_missing" }, { status: 503 });
  const results = await Promise.all(Array.from({ length: repeats }, async (_, i) => {
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://grok-bot-six.vercel.app",
          "X-Title": "Bible 78 Engine Benchmark"
        },
        body: JSON.stringify({
          model: MODEL,
          temperature: 0.2,
          max_tokens: 1800,
          messages: [
            { role: "system", content: INSTRUCTIONS },
            { role: "user", content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(105000)
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        return { repeat: i + 1, ok: false, status: response.status, error: JSON.stringify(body).slice(0, 1500) };
      }
      const choice = body?.choices?.[0];
      const answer = choice?.message?.content;
      return {
        repeat: i + 1,
        ok: typeof answer === "string" && answer.length > 0,
        answer: typeof answer === "string" ? answer : "",
        finish_reason: choice?.finish_reason ?? null,
        usage: body?.usage ?? null,
        provider: body?.provider ?? null,
        returned_model: body?.model ?? MODEL,
        response_id: body?.id ?? null
      };
    } catch (error) {
      return { repeat: i + 1, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }));
  return NextResponse.json(
    { benchmark: "BIBLE-78-RU-2026-12-v1.0", task_id: taskId, model: MODEL, repeats: results },
    { headers: { "Cache-Control": "no-store" } }
  );
}
