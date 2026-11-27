import { describe, expect, it } from "vitest";
import { getModelById, MODELS } from "./models";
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
