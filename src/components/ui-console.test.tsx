// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS, MOCK_MODELS } from "@/core";
import { ChatComposer } from "./ChatComposer";
import { SettingsPanel } from "./SettingsPanel";
import { SystemPromptBar } from "./SystemPromptBar";

afterEach(() => {
  cleanup();
});

describe("설정 패널 (Anthropic·Gemini 키 및 비밀번호 관리자 비감지 구조)", () => {
  it("form·password 조합 없이 가림 표시, 보기 전환, 키 적용·초기화를 수행한다", () => {
    const onSetKey = vi.fn();
    const fakeToken = "ephemeral-gemini-unit-token";

    const { container } = render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={[]}
        onSetProviderKey={onSetKey}
      />
    );

    expect(container.querySelectorAll("form").length).toBe(0);
    expect(container.querySelectorAll('input[type="password"]').length).toBe(0);
    expect(
      screen.getByText(/키는 이 탭의 메모리에만 있고 새로고침하면 사라집니다/)
    ).toBeTruthy();

    const geminiInput = screen.getByLabelText(
      "Google Gemini API 키 입력"
    ) as HTMLInputElement;
    expect(geminiInput.type).toBe("text");
    expect(geminiInput.className).toContain("masked-secret-input");

    const geminiGroup = screen.getByRole("group", {
      name: "Google Gemini 키 설정",
    });
    fireEvent.change(geminiInput, { target: { value: fakeToken } });
    expect(container.innerHTML).not.toContain(fakeToken);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    fireEvent.click(within(geminiGroup).getByRole("button", { name: "보기" }));
    expect(geminiInput.className).not.toContain("masked-secret-input");

    fireEvent.click(within(geminiGroup).getByRole("button", { name: "키 적용" }));
    expect(onSetKey).toHaveBeenCalledWith("gemini", fakeToken);
    expect(geminiInput.value).toBe("");
    expect(geminiInput.className).toContain("masked-secret-input");
  });

  it("지우기 버튼 클릭 시 제공자 키를 null로 비운다", () => {
    const onSetKey = vi.fn();
    render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={["anthropic"]}
        onSetProviderKey={onSetKey}
      />
    );
    const anthropicGroup = screen.getByRole("group", {
      name: "Anthropic 키 설정",
    });
    fireEvent.click(within(anthropicGroup).getByRole("button", { name: "지우기" }));
    expect(onSetKey).toHaveBeenCalledWith("anthropic", null);
  });
});

describe("제공자별 모델 선택·100만 토큰당 단가·가짜 기록 안내", () => {
  it("Mock·Anthropic·Gemini 묶음과 MTok 단가, 무료 등급의 유료 요금 기준, 가짜 기록 경고를 표시한다", () => {
    const onNewConv = vi.fn();
    render(
      <ChatComposer
        draft=""
        onDraftChange={() => {}}
        onSubmit={() => {}}
        onStop={() => {}}
        isGenerating={false}
        selectedModelId={GEMINI_MODELS[1].id}
        sendsFakeHistory={true}
        availableModels={[...MOCK_MODELS, ...GEMINI_MODELS]}
        providersWithKey={["gemini"]}
        onModelChange={() => {}}
        onOpenSettings={() => {}}
        onCreateConversation={onNewConv}
        simulationMode="auto"
        onSimulationModeChange={() => {}}
        composerRef={createRef()}
      />
    );

    const select = screen.getByLabelText("모델 선택");
    expect(select.querySelectorAll("optgroup").length).toBe(3);

    const mockOpt = within(select).getByRole("option", { name: /model-a/ });
    expect(mockOpt.textContent).toContain("1200/3600 CU/MTok");

    const hydrogenOpt = within(select).getByRole("option", {
      name: /Gemini 4 Hydrogen/,
    }) as HTMLOptionElement;
    expect(hydrogenOpt.disabled).toBe(false);
    expect(hydrogenOpt.textContent).toContain("$1.5/$7.5 USD/MTok");
    expect(hydrogenOpt.textContent).toContain("유료 요금 기준");

    const claudeOpt = within(select).getByRole("option", {
      name: /Claude Opus 5\.5/,
    }) as HTMLOptionElement;
    expect(claudeOpt.disabled).toBe(true);

    expect(
      screen.getByText(/이 대화에는 가짜 기록이 들어 있습니다/)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "새 대화 시작" }));
    expect(onNewConv).toHaveBeenCalledTimes(1);
  });
});

describe("시스템 프롬프트 반응형 접힘", () => {
  it("380px 너비에서는 기본으로 접혀 있고 펼치면 512토큰 안내가 보인다", () => {
    const prevWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 380,
    });

    render(<SystemPromptBar system="" onSystemChange={() => {}} />);
    expect(screen.queryByLabelText("시스템 프롬프트")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "펼치기" }));
    expect(
      screen.getByText(/512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다/)
    ).toBeTruthy();

    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: prevWidth,
    });
  });
});
