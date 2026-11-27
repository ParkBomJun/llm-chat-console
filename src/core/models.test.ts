import { describe, expect, it } from "vitest";
import { ALL_MODELS, getModelById } from "./models";

describe("모델 정의: 무료 등급 여부", () => {
  it("모든 모델이 무료 등급 여부를 밝힌다", () => {
    for (const model of ALL_MODELS) {
      expect(typeof model.hasFreeTier, model.id).toBe("boolean");
    }
  });

  it("무료 등급이 있는 모델은 Gemini 4 Hydrogen과 Gemini 3.5 Flash-Lite뿐이다", () => {
    expect(
      ALL_MODELS.filter((m) => m.hasFreeTier).map((m) => m.id)
    ).toEqual(["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
  });

  it("무료 등급이 있어도 단가는 유료 등급 값이다", () => {
    const { pricing } = getModelById("gemini-3.5-flash-lite");
    expect(pricing.inputPerMTok).toBeGreaterThan(0);
    expect(pricing.outputPerMTok).toBeGreaterThan(0);
  });
});
