// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANTHROPIC_MODELS, MOCK_MODELS, type ProviderErrorCode } from "@/core";
import type { TelemetryEntry } from "@/types/console";
import { ChatComposer } from "./ChatComposer";
import { ERROR_GUIDANCE_BY_CODE, ErrorNoticeCard } from "./ErrorNoticeCard";
import { SettingsPanel } from "./SettingsPanel";
import { SystemPromptBar } from "./SystemPromptBar";
import { TelemetryPanel } from "./TelemetryPanel";
import { ToolApprovalCard } from "./ToolApprovalCard";

afterEach(() => {
  cleanup();
});

describe("설정 패널 (API 키 메모리 전용 입력)", () => {
  it("기본 가림 표시, 보기 전환, 적용 후 입력창 초기화 및 비저장 원칙을 지킨다", () => {
    const onSetKey = vi.fn();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const fakeInputValue = "unit-test-ephemeral-token-value";

    const { container } = render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={[]}
        onSetProviderKey={onSetKey}
      />
    );

    expect(
      screen.getByText(/키는 이 탭의 메모리에만 있고 새로고침하면 사라집니다/)
    ).toBeTruthy();

    const input = screen.getByLabelText("Anthropic API 키 입력") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.autocomplete).toBe("off");

    fireEvent.change(input, { target: { value: fakeInputValue } });
    // DOM 속성(attribute), 툴팁(title), 스토리지, URL에 값이 노출되지 않아야 한다.
    expect(container.innerHTML).not.toContain(fakeInputValue);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain(fakeInputValue);
    expect(window.location.href).not.toContain(fakeInputValue);

    const toggleBtn = screen.getByRole("button", { name: "보기" });
    fireEvent.click(toggleBtn);
    expect(input.type).toBe("text");

    fireEvent.click(screen.getByRole("button", { name: "키 적용" }));
    expect(onSetKey).toHaveBeenCalledWith("anthropic", fakeInputValue);
    expect(input.value).toBe("");
    expect(input.type).toBe("password");
    expect(logSpy).not.toHaveBeenCalled();

    logSpy.mockRestore();
  });

  it("지우기 버튼을 누르면 null로 키 삭제를 요청한다", () => {
    const onSetKey = vi.fn();
    render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={["anthropic"]}
        onSetProviderKey={onSetKey}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "지우기" }));
    expect(onSetKey).toHaveBeenCalledWith("anthropic", null);
  });
});

describe("제공자별 모델 선택 및 단가 표시", () => {
  it("키가 없는 제공자 모델은 비활성으로 묶고 사유와 통화 단가를 함께 표시한다", () => {
    render(
      <ChatComposer
        draft=""
        onDraftChange={() => {}}
        onSubmit={() => {}}
        onStop={() => {}}
        isGenerating={false}
        selectedModelId="model-a"
        availableModels={MOCK_MODELS}
        providersWithKey={[]}
        onModelChange={() => {}}
        onOpenSettings={() => {}}
        simulationMode="auto"
        onSimulationModeChange={() => {}}
        composerRef={createRef()}
      />
    );

    const select = screen.getByLabelText("모델 선택");
    const groups = select.querySelectorAll("optgroup");
    expect(groups.length).toBe(2);
    expect(groups[0]?.getAttribute("label")).toContain("가상 제공자 (mock)");
    expect(groups[1]?.getAttribute("label")).toContain("비활성 (API 키 미입력)");

    const claudeOption = within(select).getByRole("option", {
      name: /Claude Opus 5\.5/,
    }) as HTMLOptionElement;
    expect(claudeOption.disabled).toBe(true);
    expect(claudeOption.textContent).toContain("$4/$20 USD/MTok");
    expect(claudeOption.textContent).toContain("키 미입력으로 비활성");
    expect(
      screen.getByText(/Anthropic 모델 비활성: API 키가 설정되지 않았습니다/)
    ).toBeTruthy();
  });

  it("키가 등록되어 availableModels에 포함되면 해당 제공자 모델이 활성화된다", () => {
    render(
      <ChatComposer
        draft=""
        onDraftChange={() => {}}
        onSubmit={() => {}}
        onStop={() => {}}
        isGenerating={false}
        selectedModelId={ANTHROPIC_MODELS[0].id}
        availableModels={[...MOCK_MODELS, ...ANTHROPIC_MODELS]}
        providersWithKey={["anthropic"]}
        onModelChange={() => {}}
        onOpenSettings={() => {}}
        simulationMode="auto"
        onSimulationModeChange={() => {}}
        composerRef={createRef()}
      />
    );

    const select = screen.getByLabelText("모델 선택");
    const claudeOption = within(select).getByRole("option", {
      name: /Claude Opus 5\.5/,
    }) as HTMLOptionElement;
    expect(claudeOption.disabled).toBe(false);
  });
});

describe("시스템 프롬프트 입력란", () => {
  it("512토큰 안내를 표시하고 캐시 시연용 긴 예시 버튼으로 512토큰 이상 문구를 채운다", () => {
    let current = "";
    const onChange = vi.fn((next: string) => {
      current = next;
    });

    const { rerender } = render(
      <SystemPromptBar system={current} onSystemChange={onChange} />
    );

    expect(
      screen.getByText(/512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다/)
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "캐시 시연용 긴 예시 채우기" })
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(current.length).toBeGreaterThan(1200);

    rerender(<SystemPromptBar system={current} onSystemChange={onChange} />);
    expect(screen.getByText(/캐시 길이 충족/)).toBeTruthy();
  });
});

describe("측정 패널 및 오류·도구 카드", () => {
  it("입력·출력·캐시 읽기·캐시 쓰기와 CU·USD 합계를 각각 분리해 표시한다", () => {
    const entries: TelemetryEntry[] = [
      {
        id: "t-1",
        conversationId: "c-1",
        sequence: 1,
        timestamp: "12:00:01",
        modelId: "model-b",
        inputTokens: 840,
        outputTokens: 300,
        cacheReadTokens: 400,
        cacheWriteTokens: 0,
        cacheReused: true,
        costCu: 4.5,
        currency: "CU",
        ttftMs: 300,
        outcome: "ok",
      },
      {
        id: "t-2",
        conversationId: "c-1",
        sequence: 2,
        timestamp: "12:00:09",
        modelId: "claude-opus-5-5",
        inputTokens: 5128,
        outputTokens: 4,
        cacheReadTokens: 0,
        cacheWriteTokens: 5120,
        cacheReused: false,
        costCu: 0.025712,
        currency: "USD",
        ttftMs: 620,
        outcome: "ok",
      },
    ];

    render(
      <TelemetryPanel
        entries={entries}
        activeConversationId="c-1"
        auditLogs={[]}
        mobileOpen={false}
        onCloseMobile={() => {}}
      />
    );

    const summary = screen.getByLabelText("측정 합계 요약");
    expect(within(summary).getByText("4.50 CU")).toBeTruthy();
    expect(within(summary).getByText("$0.025712 USD")).toBeTruthy();
    expect(within(summary).getByText("5,968")).toBeTruthy();
    expect(within(summary).getByText("304")).toBeTruthy();
    expect(within(summary).getByText("400")).toBeTruthy();
    expect(within(summary).getByText("5,120")).toBeTruthy();
  });

  it("오류 카드가 6종 code마다 서로 다른 안내를 보여 주고 providerCode 배지를 렌더링한다", () => {
    const codes: Array<{
      code: ProviderErrorCode;
      providerCode: string;
      title: string;
    }> = [
      { code: "auth", providerCode: "authentication_error", title: "API 키 인증에 실패했습니다" },
      { code: "rate_limit", providerCode: "rate_limit_error", title: "요청 한도를 초과했습니다" },
      { code: "overloaded", providerCode: "overloaded_error", title: "제공자가 과부하 상태입니다" },
      { code: "network", providerCode: "connection_error", title: "제공자와의 연결이 끊겼습니다" },
      { code: "invalid_request", providerCode: "invalid_request_error", title: "요청이 거부되었습니다" },
      { code: "unknown", providerCode: "http_502", title: "알 수 없는 오류가 발생했습니다" },
    ];

    const seenGuidances = new Set<string>();
    for (const item of codes) {
      const { unmount } = render(
        <ErrorNoticeCard
          error={{
            code: item.providerCode,
            title: item.title,
            detail: "",
            retryPrompt: "다시",
          }}
          onRetry={() => {}}
        />
      );
      const expectedGuidance = ERROR_GUIDANCE_BY_CODE[item.code];
      seenGuidances.add(expectedGuidance);
      expect(screen.getByText(expectedGuidance)).toBeTruthy();
      expect(screen.getByLabelText("제공자 오류 코드").textContent).toBe(
        item.providerCode
      );
      unmount();
    }
    expect(seenGuidances.size).toBe(6);
  });

  it("ToolApprovalCard가 누락된 입력 필드에 undefined 문자열을 노출하지 않는다", () => {
    const { container } = render(
      <ToolApprovalCard
        data={{
          id: "tool-x",
          toolName: "restart_service",
          input: { customTarget: "node-alpha" },
          decision: "pending",
        }}
        onDecide={() => {}}
      />
    );
    expect(container.textContent).not.toContain("undefined");
    expect(screen.getByText("node-alpha")).toBeTruthy();
  });
});
