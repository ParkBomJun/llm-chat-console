// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ANTHROPIC_MODELS, type ProviderErrorCode } from "@/core";
import type { AuditLogEntry, TelemetryEntry } from "@/types/console";
import { AuditLogList } from "./AuditLogList";
import { ERROR_GUIDANCE_BY_CODE, ErrorNoticeCard } from "./ErrorNoticeCard";
import { MessageBubble } from "./MessageBubble";
import { TelemetryPanel } from "./TelemetryPanel";
import { ToolApprovalCard } from "./ToolApprovalCard";

afterEach(() => {
  cleanup();
});

describe("도구 결과·자동 실행·반복 한도·오류·측정 패널", () => {
  it("자동 실행·실패·거절·한도 미실행 상태와 접이식 결과를 각각 구분해 표시한다", () => {
    const { rerender } = render(
      <ToolApprovalCard
        call={{
          callId: "c-auto",
          toolName: "get_worker_status",
          input: { serviceId: "worker-01" },
          requiresApproval: false,
          status: "auto",
          result: { content: '{"state":"degraded"}', isError: false },
        }}
        onDecide={() => {}}
      />
    );
    expect(screen.getByText("자동 실행")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /도구 결과 펼치기/ }));
    expect(screen.getByText(/"state": "degraded"/)).toBeTruthy();

    rerender(
      <ToolApprovalCard
        call={{
          callId: "c-fail",
          toolName: "get_worker_status",
          input: {},
          requiresApproval: false,
          status: "auto",
          result: { content: "Unknown error", isError: true },
        }}
        onDecide={() => {}}
      />
    );
    expect(screen.getByText(/실패 결과 \(오류\)/)).toBeTruthy();

    rerender(
      <ToolApprovalCard
        call={{
          callId: "c-rej",
          toolName: "restart_service",
          input: { serviceId: "worker-01" },
          requiresApproval: true,
          status: "rejected",
          result: { content: "Declined", isError: true },
        }}
        onDecide={() => {}}
      />
    );
    expect(screen.getByText(/거절 결과 \(미실행\)/)).toBeTruthy();

    rerender(
      <ToolApprovalCard
        call={{
          callId: "c-skip",
          toolName: "restart_service",
          input: { serviceId: "worker-01" },
          requiresApproval: true,
          status: "skipped",
        }}
        skipReason="limit"
        onDecide={() => {}}
      />
    );
    expect(screen.getByText("실행 안 함(한도)")).toBeTruthy();
  });

  it("감사 로그에서 자동 실행과 승인됨을 구분하고 반복 한도 안내 카드를 별도로 그린다", () => {
    const logs: AuditLogEntry[] = [
      {
        id: "a-1",
        timestamp: "12:00:01",
        conversationId: "c-1",
        conversationTitle: "점검",
        modelId: "model-c",
        toolName: "get_worker_status",
        target: "worker-01",
        decision: "approved",
        resolution: "auto",
        note: "자동 조회",
      },
    ];
    render(<AuditLogList auditLogs={logs} />);
    expect(screen.getByText("자동 실행")).toBeTruthy();
    expect(screen.queryByText("승인됨")).toBeNull();

    render(
      <MessageBubble
        msg={{
          id: "m-limit",
          role: "assistant",
          modelId: "model-c",
          content: "한도 도달",
          timestamp: "12:01:00",
          localOnly: true,
          loopStop: { reason: "limit", requestCount: 5, maxRequests: 5 },
        }}
        selectedModelId="model-c"
        isGenerating={false}
        onToolDecision={() => {}}
        onRetry={() => {}}
      />
    );
    expect(screen.getByLabelText("도구 반복 한도 안내 카드")).toBeTruthy();
  });

  it("오류 카드가 errorCode·providerCode·retryable 필드로 6종 안내와 재시도 노출을 제어한다", () => {
    const cases: Array<{
      errorCode: ProviderErrorCode;
      providerCode: string;
      retryable: boolean;
    }> = [
      { errorCode: "auth", providerCode: "authentication_error", retryable: false },
      { errorCode: "rate_limit", providerCode: "rate_limit_error", retryable: true },
      { errorCode: "overloaded", providerCode: "overloaded_error", retryable: true },
      { errorCode: "network", providerCode: "connection_error", retryable: true },
      { errorCode: "invalid_request", providerCode: "invalid_request_error", retryable: false },
      { errorCode: "unknown", providerCode: "http_502", retryable: true },
    ];

    for (const c of cases) {
      const { unmount } = render(
        <ErrorNoticeCard
          error={{
            code: c.providerCode,
            errorCode: c.errorCode,
            providerCode: c.providerCode,
            retryable: c.retryable,
            title: "오류 요약",
            detail: "",
            retryPrompt: "재시도",
          }}
          onRetry={() => {}}
        />
      );
      expect(screen.getByText(ERROR_GUIDANCE_BY_CODE[c.errorCode])).toBeTruthy();
      expect(screen.getByLabelText("제공자 오류 코드").textContent).toBe(
        c.providerCode
      );
      expect(Boolean(screen.queryByRole("button", { name: /다시 시도/ }))).toBe(
        c.retryable
      );
      unmount();
    }
  });

  it("측정 패널이 캐시를 뺀 새 입력만 집계하고 무료 등급 모델에 유료 요금 기준을 표시한다", () => {
    const entries: TelemetryEntry[] = [
      {
        id: "t-1",
        conversationId: "c-1",
        sequence: 1,
        timestamp: "12:00:01",
        modelId: ANTHROPIC_MODELS[0].id,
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
      {
        id: "t-2",
        conversationId: "c-1",
        sequence: 2,
        timestamp: "12:00:05",
        modelId: "gemini-4-hydrogen",
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 800,
        cacheWriteTokens: 0,
        cacheReused: true,
        costCu: 0.00186,
        currency: "USD",
        ttftMs: 410,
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

    expect(screen.getByText("유료 요금 기준")).toBeTruthy();
    const summary = screen.getByLabelText("측정 합계 요약");
    expect(within(summary).getByText("208")).toBeTruthy();
    expect(within(summary).getByText("800")).toBeTruthy();
    expect(within(summary).getByText("5,120")).toBeTruthy();
  });
});
