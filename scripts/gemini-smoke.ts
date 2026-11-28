/**
 * 실제 Gemini API로 어댑터를 확인하는 수동 점검.
 *
 *   GEMINI_API_KEY=... npm run smoke:gemini
 *
 * 요청 4건을 보낸다(기본 모델 gemini-3.5-flash-lite, 1센트 미만).
 * 키는 환경 변수에서만 읽고 출력하지 않는다. `npm test`에는 포함되지 않는다.
 */
import { describe, expect, it } from "vitest";
import {
  computeCost,
  createToolTurn,
  executeFakeTool,
  getModelById,
  TOOLS,
} from "../src/core";
import type { ProviderEvent, TokenUsage } from "../src/core";
import { createGeminiAdapter } from "../src/core/providers/gemini";
import { expectContractOrder } from "../src/core/providers/mock.testkit";

const apiKey = process.env.GEMINI_API_KEY ?? "";
const model = process.env.SMOKE_MODEL ?? "gemini-3.5-flash-lite";

// 자동 캐시의 최소 길이(모델에 따라 2,048~4,096토큰)를 넘기는 고정 시스템 프롬프트.
// 요청마다 글자 하나라도 달라지면 캐시가 깨지므로 시각이나 난수를 넣지 않는다.
const SYSTEM = [
  "You are the assistant inside an operations console for a message queue.",
  ...Array.from(
    { length: 260 },
    (_, i) =>
      `Rule ${i + 1}: when asked about worker group ${i + 1}, answer briefly, state the queue depth first, and never invent metrics that were not provided.`
  ),
].join("\n");

function report(label: string, events: ProviderEvent[]) {
  const text = events
    .map((e) => (e.type === "text_delta" ? e.text : ""))
    .join("");
  const usage: TokenUsage | null =
    events.find((e) => e.type === "usage")?.usage ?? null;
  const first = events.find((e) => e.type === "first_token");
  const last = events[events.length - 1];

  console.log(`\n── ${label}`);
  if (first) console.log(`   첫 글자: ${first.ttftMs}ms`);
  if (text) console.log(`   본문: ${text.slice(0, 120).replace(/\s+/g, " ")}`);
  for (const e of events) {
    if (e.type === "tool_call") {
      console.log(`   도구 호출: ${e.call.name} ${JSON.stringify(e.call.input)}`);
    }
  }
  if (usage) {
    const cost = computeCost(getModelById(model).pricing, usage);
    console.log(
      `   사용량: 새 입력 ${usage.inputTokens} / 출력(생각 포함) ${usage.outputTokens} / 캐시 읽기 ${usage.cacheReadTokens} / 캐시 쓰기 ${usage.cacheWriteTokens}`
    );
    console.log(`   비용(유료 등급 기준): $${cost.toFixed(6)}`);
  }
  if (last?.type === "error") {
    console.log(
      `   오류: ${last.error.code} (${last.error.providerCode ?? "-"}) ${last.error.detail ?? ""}`
    );
  } else if (last?.type === "done") {
    console.log(`   종료: ${last.stopReason}`);
  }
  return { text, usage, last };
}

async function ask(prompt: string) {
  if (!apiKey) throw new Error("GEMINI_API_KEY가 없어 요청을 보내지 않는다");
  const adapter = createGeminiAdapter({ apiKey });
  const events: ProviderEvent[] = [];
  for await (const event of adapter.stream({
    model,
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
    tools: [],
    maxOutputTokens: 4096,
    signal: new AbortController().signal,
  })) {
    events.push(event);
  }
  const result = report(prompt, events);
  expectContractOrder(events);
  expect(result.last?.type, "오류 없이 끝나야 한다").toBe("done");
  return result;
}

// 키가 없으면 요청을 보내는 항목은 건너뛴다.
const live = apiKey ? it : it.skip;

describe(`Gemini 실제 호출 (${model})`, () => {
  it("GEMINI_API_KEY가 설정돼 있다", () => {
    expect(apiKey, "GEMINI_API_KEY 환경 변수를 넣고 실행하세요").not.toBe("");
  });

  live("1. 글자 스트림과 사용량을 받는다", async () => {
    const { text, usage } = await ask("Reply with a five-word greeting.");

    expect(text.length).toBeGreaterThan(0);
    expect(
      (usage?.inputTokens ?? 0) + (usage?.cacheReadTokens ?? 0)
    ).toBeGreaterThan(0);
  });

  live("2. 같은 시스템 프롬프트로 다시 보낸다 (캐시 읽기는 안 나올 수도 있다)", async () => {
    // 자동 캐시는 적중을 보장하지 않는다. 값만 출력하고 판정하지 않는다.
    const { usage } = await ask("Reply with a three-word farewell.");
    expect(usage).not.toBeNull();
  });

  live("3. 함수 호출을 받고 결과를 돌려보내 답을 받는다 (요청 2건)", async () => {
    if (!apiKey) throw new Error("GEMINI_API_KEY가 없어 요청을 보내지 않는다");
    const turn = createToolTurn({
      adapter: createGeminiAdapter({ apiKey }),
      request: {
        model,
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content:
              "Use the get_worker_status tool for worker-relay-01, then tell me its state.",
          },
        ],
        tools: TOOLS,
        maxOutputTokens: 4096,
      },
      executeTool: executeFakeTool,
    });

    const byRequest = new Map<number, ProviderEvent[]>();
    const outline: string[] = [];
    for await (const event of turn.run(new AbortController().signal)) {
      if (event.type === "provider") {
        byRequest.set(event.index, [
          ...(byRequest.get(event.index) ?? []),
          event.event,
        ]);
      } else if (event.type === "tool_result") {
        outline.push(`${event.resolution} ${event.call.name}`);
      } else if (event.type === "end") {
        outline.push(`end ${event.reason}`);
      }
    }
    for (const [index, events] of byRequest) {
      report(`도구 왕복 요청 ${index}`, events);
    }
    console.log(`   흐름: ${outline.join(" → ")}`);

    // 둘째 요청이 400이면 생각 스텝 회신에 문제가 있는 것이다.
    expect(outline).toEqual(["auto get_worker_status", "end completed"]);
    expect(turn.requestCount).toBe(2);
  });
});
