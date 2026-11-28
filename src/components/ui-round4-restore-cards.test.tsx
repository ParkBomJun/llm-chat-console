// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_MODELS } from "@/core";
import { ChatComposer } from "./ChatComposer";
import { ConsoleHeader } from "./ConsoleHeader";
import { MessageBubble } from "./MessageBubble";
import { MessageFeed } from "./MessageFeed";
import { ToolApprovalCard } from "./ToolApprovalCard";

afterEach(() => {
  cleanup();
});

describe("4차 화면 검증: 키 미설정 승인 카드·만료·복원 표시·헤더", () => {
  it("승인 카드의 키 미설정 차단·만료 사유와 키 재입력 안내 카드를 구분해 그린다", () => {
    const onOpenSettings = vi.fn();
    const { rerender } = render(
      <ToolApprovalCard
        call={{
          callId: "c-blocked",
          toolName: "restart_service",
          input: { serviceId: "worker-01" },
          requiresApproval: true,
          status: "pending",
        }}
        blockedProviderId="anthropic"
        onOpenSettings={onOpenSettings}
        onDecide={() => {}}
      />
    );

    expect(
      screen.getByText(
        /Anthropic 키가 없습니다\. 키를 다시 넣으면 결정할 수 있습니다/
      )
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "승인 및 실행" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "거절" }) as HTMLButtonElement).disabled
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "API 키 설정 열기" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    rerender(
      <ToolApprovalCard
        call={{
          callId: "c-exp",
          toolName: "restart_service",
          input: { serviceId: "worker-01" },
          requiresApproval: true,
          status: "skipped",
          skipReason: "expired",
        }}
        onDecide={() => {}}
      />
    );
    expect(screen.getByText("새로 고침으로 만료됨")).toBeTruthy();
    expect(screen.getByText(/같은 요청을 다시 보내면 됩니다/)).toBeTruthy();

    render(
      <MessageBubble
        msg={{
          id: "m-key",
          role: "assistant",
          modelId: "claude-sonnet-5-5",
          content: "키 필요",
          timestamp: "10:00:00",
          localOnly: true,
          keyRequired: { provider: "anthropic" },
        }}
        selectedModelId="model-a"
        isGenerating={false}
        onOpenSettings={onOpenSettings}
        onToolDecision={() => {}}
        onRetry={() => {}}
      />
    );
    const keyNotice = screen.getByLabelText("API 키 재입력 안내 카드");
    expect(
      within(keyNotice).getByText(/Anthropic API 키 재입력 필요/)
    ).toBeTruthy();
    fireEvent.click(
      within(keyNotice).getByRole("button", { name: "Anthropic 키 설정 열기" })
    );
    expect(onOpenSettings).toHaveBeenCalledTimes(2);
  });

  it("복원 실패 배너, 새로고침 중단 응답, 이전 제공자 키 안내, 헤더 제공자 이름을 표시한다", () => {
    render(
      <MessageFeed
        activeConversation={{
          id: "c-reload",
          title: "복원 대화",
          summaryTag: "중단",
          updatedAt: "10:00",
          selectedModelId: "model-a",
          messages: [
            {
              id: "m-r",
              role: "assistant",
              modelId: "claude-sonnet-5-5",
              content:
                "부분 응답\n\n*(새로 고침으로 스트리밍이 중단되었습니다.)*",
              timestamp: "10:00:01",
              interruptedBy: "reload",
            },
          ],
        }}
        selectedModelId="model-a"
        isGenerating={false}
        restoreOutcome="corrupt"
        feedEndRef={createRef()}
        onCreateConversation={() => {}}
        onRestoreDefaults={() => {}}
        onSendPrompt={() => {}}
        onToolDecision={() => {}}
        onRetry={() => {}}
      />
    );
    expect(
      screen.getByText(/저장된 내용을 읽을 수 없어 빈 상태로 시작했습니다/)
    ).toBeTruthy();
    expect(screen.getByText("새로 고침으로 중단됨")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "복원 안내 닫기" }));
    expect(
      screen.queryByText(/저장된 내용을 읽을 수 없어 빈 상태로 시작했습니다/)
    ).toBeNull();

    render(
      <ChatComposer
        draft=""
        onDraftChange={() => {}}
        onSubmit={() => {}}
        onStop={() => {}}
        isGenerating={false}
        selectedModelId="model-a"
        messages={[
          {
            id: "m-last",
            role: "assistant",
            modelId: "gemini-4-neon",
            content: "이전 답변",
            timestamp: "10:02:00",
          },
        ]}
        availableModels={MOCK_MODELS}
        providersWithKey={[]}
        onModelChange={() => {}}
        onOpenSettings={() => {}}
        simulationMode="auto"
        onSimulationModeChange={() => {}}
        composerRef={createRef()}
      />
    );
    expect(
      screen.getByLabelText("이전 제공자 키 재입력 안내").textContent
    ).toContain("Google Gemini");

    render(
      <ConsoleHeader
        conversationCount={1}
        currentConvTelemetryCount={0}
        auditLogCount={0}
        selectedProvider="gemini"
        providersWithKey={["gemini"]}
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
    expect(
      screen.getByLabelText("현재 제공자: Google Gemini 연결")
    ).toBeTruthy();
  });
});
