// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import NotFound from "@/app/not-found";
import { MOCK_MODELS } from "@/core";
import type { TelemetryEntry } from "@/types/console";
import { ChatComposer } from "./ChatComposer";
import { ConsoleHeader } from "./ConsoleHeader";
import { MessageBubble } from "./MessageBubble";
import { SettingsPanel } from "./SettingsPanel";
import { TelemetryTable } from "./TelemetryTable";

afterEach(() => {
  cleanup();
});

describe("5차 화면 검증: 중단 사유·오류 사용량·데모 빌드 표시·404 페이지", () => {
  it("interruptedBy(user·key_change·reload)와 빈 본문 여부를 구분해 안내를 표시한다", () => {
    const { rerender } = render(
      <MessageBubble
        msg={{
          id: "m-u0",
          role: "assistant",
          modelId: "model-a",
          content: "",
          timestamp: "12:00:00",
          interruptedBy: "user",
        }}
        selectedModelId="model-a"
        isGenerating={false}
        onToolDecision={() => {}}
        onRetry={() => {}}
      />
    );
    expect(screen.getByText("응답 중단됨")).toBeTruthy();
    expect(
      screen.getByText("첫 글자 수신 전에 응답을 중단했습니다.")
    ).toBeTruthy();

    rerender(
      <MessageBubble
        msg={{
          id: "m-k1",
          role: "assistant",
          modelId: "claude-sonnet-5-5",
          content: "중간까지 온 답변",
          timestamp: "12:01:00",
          interruptedBy: "key_change",
        }}
        selectedModelId="model-a"
        isGenerating={false}
        onToolDecision={() => {}}
        onRetry={() => {}}
      />
    );
    expect(screen.getByText("중간까지 온 답변")).toBeTruthy();
    expect(screen.getByText("키 변경으로 중단됨")).toBeTruthy();
    expect(
      screen.getByText("API 키가 바뀌어 응답이 중단되었습니다.")
    ).toBeTruthy();
  });

  it("오류 행(outcome=error)에서도 usageStatus(없음·partial·unknown)와 ttftMs를 올바르게 그린다", () => {
    const entries: TelemetryEntry[] = [
      {
        id: "e-0",
        conversationId: "c-1",
        sequence: 1,
        timestamp: "12:00:00",
        modelId: "model-a",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 0,
        currency: "CU",
        ttftMs: 420,
        outcome: "error",
      },
      {
        id: "e-p",
        conversationId: "c-1",
        sequence: 2,
        timestamp: "12:00:05",
        modelId: "model-d",
        inputTokens: 400,
        outputTokens: 30,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 4.28,
        currency: "CU",
        ttftMs: 1500,
        outcome: "error",
        usageStatus: "partial",
      },
      {
        id: "e-u",
        conversationId: "c-1",
        sequence: 3,
        timestamp: "12:00:10",
        modelId: "claude-sonnet-5-5",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 0,
        currency: "USD",
        ttftMs: 880,
        outcome: "error",
        usageStatus: "unknown",
      },
    ];

    render(<TelemetryTable entries={entries} />);
    expect(screen.getAllByText("오류").length).toBe(3);
    expect(screen.getByText("일부만 수신")).toBeTruthy();
    expect(screen.getAllByText("알 수 없음").length).toBeGreaterThan(0);
    expect(screen.getByText("420ms")).toBeTruthy();
    expect(screen.getByText("1,500ms")).toBeTruthy();
    expect(screen.getByText("880ms")).toBeTruthy();
  });

  it("isDemo와 repositoryUrl에 따라 헤더·설정·모델 선택을 전환하고 비데모 화면은 유지한다", () => {
    const repoUrl = "https://example.com/llm-chat-console";
    const { rerender } = render(
      <ConsoleHeader
        conversationCount={3}
        currentConvTelemetryCount={2}
        auditLogCount={0}
        selectedProvider="mock"
        providersWithKey={[]}
        isDemo={true}
        repositoryUrl={repoUrl}
        leftDrawerOpen={false}
        rightDrawerOpen={false}
        settingsOpen={false}
        onOpenLeftDrawer={() => {}}
        onOpenRightDrawer={() => {}}
        onOpenSettings={() => {}}
        themePref="light"
        onThemeChange={() => {}}
      />
    );
    expect(screen.getByText("데모")).toBeTruthy();
    const headerLink = screen.getByRole("link", {
      name: /저장소/,
    }) as HTMLAnchorElement;
    expect(headerLink.href).toBe(repoUrl);
    expect(headerLink.rel).toBe("noopener noreferrer");

    rerender(
      <ConsoleHeader
        conversationCount={3}
        currentConvTelemetryCount={2}
        auditLogCount={0}
        selectedProvider="mock"
        providersWithKey={[]}
        isDemo={false}
        repositoryUrl={null}
        leftDrawerOpen={false}
        rightDrawerOpen={false}
        settingsOpen={false}
        onOpenLeftDrawer={() => {}}
        onOpenRightDrawer={() => {}}
        onOpenSettings={() => {}}
        themePref="light"
        onThemeChange={() => {}}
      />
    );
    expect(screen.queryByText("데모")).toBeNull();
    expect(screen.queryByRole("link", { name: /저장소/ })).toBeNull();

    const { container: settingsDom } = render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={[]}
        onSetProviderKey={() => {}}
        isDemo={true}
        repositoryUrl={null}
      />
    );
    expect(settingsDom.querySelectorAll("input").length).toBe(0);
    expect(
      screen.getAllByText(/내려받아 로컬에서 실행하면 쓸 수 있습니다/).length
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("link")).toBeNull();

    const { container: composerDom } = render(
      <ChatComposer
        draft=""
        onDraftChange={() => {}}
        onSubmit={() => {}}
        onStop={() => {}}
        isGenerating={false}
        isDemo={true}
        repositoryUrl={repoUrl}
        selectedModelId="model-c"
        availableModels={MOCK_MODELS}
        providersWithKey={[]}
        onModelChange={() => {}}
        onOpenSettings={() => {}}
        simulationMode="auto"
        onSimulationModeChange={() => {}}
        composerRef={createRef()}
      />
    );
    const select = within(composerDom).getByLabelText("모델 선택");
    const claudeOpt = within(select).getByRole("option", {
      name: /Claude Opus 5\.5/,
    });
    expect(claudeOpt.textContent).toContain(
      "내려받아 로컬에서 실행하면 쓸 수 있다"
    );
    expect(
      within(composerDom).queryByRole("button", { name: /API 키 설정/ })
    ).toBeNull();
  });

  it("자체 404 페이지가 인라인 style 속성 없이 콘솔 복귀 링크를 렌더링한다", () => {
    const { container } = render(<NotFound />);
    expect(container.querySelectorAll("[style]").length).toBe(0);
    expect(screen.getByText("404")).toBeTruthy();
    const homeLink = screen.getByRole("link", {
      name: "채팅 콘솔로 돌아가기",
    });
    expect(homeLink.getAttribute("href")).toBe("/");
  });
});
