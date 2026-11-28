/**
 * 실제 Anthropic API로 어댑터를 확인하는 수동 점검.
 *
 *   ANTHROPIC_API_KEY=... npm run smoke:anthropic
 *
 * 요청 3건을 보낸다(기본 모델 claude-haiku-5-5, 몇 센트 미만).
 * 키는 환경 변수에서만 읽고 출력하지 않는다. `npm test`에는 포함되지 않는다.
 */
import { describe, expect, it } from "vitest";
import {
  computeCost,
  getModelById,
  TOOLS,
} from "../src/core";
import type { ProviderEvent, TokenUsage } from "../src/core";
import { createAnthropicAdapter } from "../src/core/providers/anthropic";
import { expectContractOrder } from "../src/core/providers/mock.testkit";

const apiKey = process.env.ANTHROPIC_API_KEY ?? "";
const model = process.env.SMOKE_MODEL ?? "claude-haiku-5-5";

// 캐시 최소 길이(이 모델들은 512토큰)를 넉넉히 넘기는 고정 시스템 프롬프트.
// 요청마다 글자 하나라도 달라지면 캐시가 깨지므로 시각이나 난수를 넣지 않는다.
const SYSTEM = [
  "You are the assistant inside an operations console for a message queue.",
  ...Array.from(
    { length: 120 },
    (_, i) =>
      `Rule ${i + 1}: when asked about worker group ${i + 1}, answer briefly, state the queue depth first, and never invent metrics that were not provided.`
  ),
].join("\n");

interface RunResult {
  events: ProviderEvent[];
  text: string;
  usage: TokenUsage | null;
}

async function run(prompt: string, withTools: boolean): Promise<RunResult> {
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY가 없어 요청을 보내지 않는다");
  const adapter = createAnthropicAdapter({ apiKey });
  const events: ProviderEvent[] = [];
  for await (const event of adapter.stream({
    model,
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
    tools: withTools ? TOOLS : [],
    maxOutputTokens: 4096,
    signal: new AbortController().signal,
  })) {
    events.push(event);
  }

  const text = events
    .map((e) => (e.type === "text_delta" ? e.text : ""))
    .join("");
  const usage = events.find((e) => e.type === "usage")?.usage ?? null;
  const last = events[events.length - 1];
  const first = events.find((e) => e.type === "first_token");

  console.log(`\n── ${prompt}`);
  console.log(`   이벤트: ${[...new Set(events.map((e) => e.type))].join(", ")}`);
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
      `   사용량: 입력 ${usage.inputTokens} / 출력 ${usage.outputTokens} / 캐시 읽기 ${usage.cacheReadTokens} / 캐시 쓰기 ${usage.cacheWriteTokens}`
    );
    console.log(`   비용: $${cost.toFixed(6)}`);
  }
  if (last.type === "error") {
    console.log(
      `   오류: ${last.error.code} (${last.error.providerCode ?? "-"}) ${last.error.detail ?? ""}`
    );
  } else if (last.type === "done") {
    console.log(`   종료: ${last.stopReason}`);
  }

  expectContractOrder(events);
  expect(last.type, "오류 없이 끝나야 한다").toBe("done");
  return { events, text, usage };
}

// 키가 없으면 요청을 보내는 항목은 건너뛴다.
const live = apiKey ? it : it.skip;

describe(`Anthropic 실제 호출 (${model})`, () => {
  it("ANTHROPIC_API_KEY가 설정돼 있다", () => {
    expect(apiKey, "ANTHROPIC_API_KEY 환경 변수를 넣고 실행하세요").not.toBe("");
  });

  live("1. 글자 스트림을 받고, 시스템 프롬프트를 캐시에 쓰거나 읽는다", async () => {
    const { text, usage } = await run("Reply with a five-word greeting.", false);

    expect(text.length).toBeGreaterThan(0);
    expect(
      (usage?.cacheWriteTokens ?? 0) + (usage?.cacheReadTokens ?? 0)
    ).toBeGreaterThan(0);
  });

  live("2. 같은 시스템 프롬프트로 다시 보내면 캐시 읽기 토큰이 나온다", async () => {
    const { usage } = await run("Reply with a three-word farewell.", false);
    expect(usage?.cacheReadTokens ?? 0).toBeGreaterThan(0);
  });

  live("3. 도구를 주면 restart_service 호출을 요청한다", async () => {
    const { events } = await run(
      "Restart worker-relay-01 with a 10 second grace period because of heartbeat lag. Use the tool.",
      true
    );
    const calls = events.flatMap((e) => (e.type === "tool_call" ? [e.call] : []));

    expect(calls.map((c) => c.name)).toContain("restart_service");
  });
});
