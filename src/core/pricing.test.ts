import { describe, expect, it } from "vitest";
import { messageText } from "./messages";
import {
  ANTHROPIC_MODELS,
  getAvailableModels,
  getModelById,
  MODELS,
} from "./models";
import { computeCost, totalInputTokens } from "./pricing";
import type { ModelPricing, TokenUsage } from "./types";

const PRICING: ModelPricing = {
  currency: "CU",
  inputPerMTok: 3000,
  outputPerMTok: 15000,
  cacheReadPerMTok: 300,
  cacheWritePerMTok: 3750,
};

const ZERO: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

describe("computeCost", () => {
  it("사용량이 0이면 비용도 0이다", () => {
    expect(computeCost(PRICING, ZERO)).toBe(0);
  });

  it("100만 토큰이면 단가 그대로다", () => {
    const million = 1_000_000;
    const cost = (usage: Partial<TokenUsage>) =>
      computeCost(PRICING, { ...ZERO, ...usage });
    expect(cost({ inputTokens: million })).toBeCloseTo(3000, 9);
    expect(cost({ outputTokens: million })).toBeCloseTo(15000, 9);
    expect(cost({ cacheReadTokens: million })).toBeCloseTo(300, 9);
    expect(cost({ cacheWriteTokens: million })).toBeCloseTo(3750, 9);
  });

  it("네 항목을 각자의 단가로 더한다", () => {
    const usage: TokenUsage = {
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadTokens: 2000,
      cacheWriteTokens: 400,
    };
    // 3 + 7.5 + 0.6 + 1.5
    expect(computeCost(PRICING, usage)).toBeCloseTo(12.6, 10);
  });

  it("반올림하지 않는다", () => {
    expect(computeCost(PRICING, { ...ZERO, inputTokens: 1 })).toBeCloseTo(
      0.003,
      12
    );
  });

  it("캐시 읽기는 새 입력보다 싸게 계산된다", () => {
    const fresh = computeCost(PRICING, { ...ZERO, inputTokens: 1420 });
    const cached = computeCost(PRICING, { ...ZERO, cacheReadTokens: 1420 });
    expect(cached).toBeLessThan(fresh);
  });

  it("기존 초기 측정 데이터의 비용과 맞는다", () => {
    const round2 = (value: number) => Math.round(value * 100) / 100;
    // model-b, 새 입력 840 / 출력 312
    expect(
      round2(
        computeCost(getModelById("model-b").pricing, {
          ...ZERO,
          inputTokens: 840,
          outputTokens: 312,
        })
      )
    ).toBe(4.97);
    // model-c, 캐시 읽기 1420 / 출력 218
    expect(
      round2(
        computeCost(getModelById("model-c").pricing, {
          ...ZERO,
          cacheReadTokens: 1420,
          outputTokens: 218,
        })
      )
    ).toBe(5.04);
  });
});

describe("totalInputTokens", () => {
  it("새 입력, 캐시 읽기, 캐시 쓰기를 더한다", () => {
    expect(
      totalInputTokens({
        inputTokens: 10,
        outputTokens: 99,
        cacheReadTokens: 20,
        cacheWriteTokens: 30,
      })
    ).toBe(60);
  });
});

describe("모델 목록", () => {
  it("모든 모델에 이름, 제공자, 단가가 있다", () => {
    expect(MODELS.length).toBeGreaterThan(0);
    for (const model of MODELS) {
      expect(model.name).not.toBe("");
      expect(model.provider).not.toBe("");
      expect(model.pricing.inputPerMTok).toBeGreaterThan(0);
      expect(model.pricing.outputPerMTok).toBeGreaterThan(0);
      expect(model.pricing.cacheReadPerMTok).toBeLessThan(
        model.pricing.inputPerMTok
      );
    }
  });

  it("모르는 id는 첫 모델로 대체한다", () => {
    expect(getModelById("no-such-model")).toBe(MODELS[0]);
  });
});

describe("긴 프롬프트 단가", () => {
  const haiku = getModelById("claude-haiku-5-5").pricing;

  it("전체 입력이 기준 이하면 기본 단가를 쓴다", () => {
    const usage: TokenUsage = { ...ZERO, inputTokens: 100_000, outputTokens: 1000 };
    // 100,000 × $0.10/M + 1,000 × $0.50/M
    expect(computeCost(haiku, usage)).toBeCloseTo(0.0105, 10);
  });

  it("전체 입력이 기준을 넘으면 네 항목 모두 높은 단가를 쓴다", () => {
    const usage: TokenUsage = {
      inputTokens: 1000,
      outputTokens: 1000,
      cacheReadTokens: 99_000,
      cacheWriteTokens: 1000,
    };
    // 캐시 읽기와 쓰기도 프롬프트 길이에 들어간다: 101,000 > 100,000
    // 1,000 × 0.5 + 99,000 × 0.05 + 1,000 × 0.625 + 1,000 × 2.5 (모두 /M)
    expect(computeCost(haiku, usage)).toBeCloseTo(0.008575, 10);
  });

  it("긴 프롬프트 단가가 없는 모델은 길이와 무관하다", () => {
    const opus = getModelById("claude-opus-5-5").pricing;
    const usage: TokenUsage = { ...ZERO, inputTokens: 500_000 };
    expect(computeCost(opus, usage)).toBeCloseTo(2, 10);
  });
});

describe("Anthropic 모델", () => {
  it("USD 단가를 갖고 캐시 읽기는 입력보다 싸고 캐시 쓰기는 비싸다", () => {
    expect(ANTHROPIC_MODELS.length).toBeGreaterThanOrEqual(2);
    for (const model of ANTHROPIC_MODELS) {
      expect(model.provider).toBe("anthropic");
      expect(model.pricing.currency).toBe("USD");
      expect(model.pricing.cacheReadPerMTok).toBeLessThan(
        model.pricing.inputPerMTok
      );
      expect(model.pricing.cacheWritePerMTok).toBeGreaterThan(
        model.pricing.inputPerMTok
      );
    }
  });

  it("키가 있는 제공자의 모델만 고를 수 있다", () => {
    const ids = (providers: string[]) =>
      getAvailableModels(providers).map((m) => m.id);

    expect(ids([])).toEqual(MODELS.map((m) => m.id));
    expect(ids(["anthropic"])).toEqual([
      ...MODELS.map((m) => m.id),
      ...ANTHROPIC_MODELS.map((m) => m.id),
    ]);
  });
});

describe("messageText", () => {
  it("글자 조각만 이어 붙인다", () => {
    expect(messageText({ role: "user", content: "안녕" })).toBe("안녕");
    expect(
      messageText({
        role: "assistant",
        content: [
          { type: "text", text: "확인" },
          { type: "tool_call", call: { id: "c1", name: "t", input: {} } },
          { type: "text", text: "했습니다" },
        ],
      })
    ).toBe("확인했습니다");
  });
});
