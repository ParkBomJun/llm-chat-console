// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS, MOCK_MODELS } from "@/core";
import { ChatComposer } from "./ChatComposer";
import { SettingsPanel } from "./SettingsPanel";
import { SystemPromptBar } from "./SystemPromptBar";
import { ThemeSwitcher } from "./ThemeSwitcher";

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

describe("제공자별 모델 선택·단일 아이콘 테마 버튼·가짜 기록 안내", () => {
  it("단일 아이콘 테마 버튼으로 모드를 순환한다", () => {
    const onChange = vi.fn();
    render(<ThemeSwitcher preference="light" onChange={onChange} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBe(1);
    fireEvent.click(buttons[0]);
    expect(onChange).toHaveBeenCalledWith("system");
  });

  it("통합 도구줄에 모델 선택과 MTok 단가, 무료 등급 표시, 가짜 기록 경고를 렌더링한다", () => {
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

    const mockOpt = within(select).getByRole("option", { name: "model-a" });
    expect(mockOpt.textContent).toBe("model-a");

    const hydrogenOpt = within(select).getByRole("option", {
      name: "Gemini 4 Hydrogen",
    }) as HTMLOptionElement;
    expect(hydrogenOpt.disabled).toBe(false);
    expect(hydrogenOpt.textContent).toBe("Gemini 4 Hydrogen");

    const rateLabel = screen.getByLabelText("선택된 모델 단가");
    expect(rateLabel.textContent).toContain("$1.5 / $7.5 USD · MTok");
    expect(rateLabel.textContent).toContain("유료 요금 기준");

    const claudeOpt = within(select).getByRole("option", {
      name: /Claude Opus 5\.5/,
    }) as HTMLOptionElement;
    expect(claudeOpt.disabled).toBe(true);
    expect(claudeOpt.textContent).toContain("키 미입력으로 비활성");

    expect(
      screen.getByText(/이 대화에는 가짜 기록이 들어 있습니다/)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "새 대화 시작" }));
    expect(onNewConv).toHaveBeenCalledTimes(1);
  });
});

describe("시스템 프롬프트 기본 접힘 및 펼침 안내", () => {
  it("모든 폭에서 기본 접힌 한 줄로 시작하고 펼쳤을 때만 안내문과 예시 버튼이 보인다", () => {
    let current = "";
    const onChange = vi.fn((next: string) => {
      current = next;
    });

    const { rerender } = render(
      <SystemPromptBar system={current} onSystemChange={onChange} />
    );

    expect(screen.queryByLabelText("공통 시스템 지침 입력")).toBeNull();
    expect(
      screen.queryByText(/512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다/)
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "펼치기" }));
    expect(
      screen.getByText(/512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다/)
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "캐시 시연용 긴 예시 채우기" })
    );
    expect(current.length).toBeGreaterThan(1200);

    rerender(<SystemPromptBar system={current} onSystemChange={onChange} />);
    expect(screen.getByText(/캐시 길이 충족/)).toBeTruthy();
  });
});
