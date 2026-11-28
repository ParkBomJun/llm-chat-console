"use client";

import { useState, type RefObject } from "react";
import type { RestoreOutcome } from "@/hooks/useSessionPersistence";
import type { Conversation, ModelId, SimulationMode } from "@/types/console";
import {
  IconAlertTriangle,
  IconMessage,
  IconPlus,
  IconRotateCcw,
  IconSparkles,
  IconX,
} from "./Icons";
import { MessageBubble } from "./MessageBubble";

const STARTER_PROMPTS: ReadonlyArray<{
  label: string;
  prompt: string;
  mode: SimulationMode;
}> = [
  {
    label: "조회 도구 자동 실행 확인",
    prompt: "워커 상태를 조회해 주세요.",
    mode: "auto",
  },
  {
    label: "코드 블록 스트리밍 확인",
    prompt:
      "선택된 모델의 라우팅 정책 구성을 TypeScript 예시와 함께 설명해 주세요.",
    mode: "code_reply",
  },
  {
    label: "restart_service 승인 카드 호출",
    prompt:
      "워커 응답 지연이 발생했습니다. 안전 유예 조건으로 restart_service 실행을 요청해 주세요.",
    mode: "tool_restart",
  },
  {
    label: "가짜 오류 상태 테스트",
    prompt: "장문 배치 검증 중 스트림 지연 오류 상태를 시뮬레이션해 주세요.",
    mode: "fake_error",
  },
];

interface MessageFeedProps {
  activeConversation: Conversation | null;
  selectedModelId: ModelId;
  isGenerating: boolean;
  approvalBlockedProviders?: readonly string[];
  restoreOutcome?: RestoreOutcome;
  feedEndRef: RefObject<HTMLDivElement | null>;
  onOpenSettings?: () => void;
  onCreateConversation: () => void;
  onRestoreDefaults: () => void;
  onSendPrompt: (prompt: string, mode: SimulationMode) => void;
  onToolDecision: (
    conversationId: string,
    messageId: string,
    decision: "approved" | "rejected",
    callId?: string
  ) => void;
  onRetry: (messageId: string, retryPrompt: string) => void;
}

/** 메시지 피드 (4px 배수 여백 및 통일된 구획 간격 gap-4) */
export function MessageFeed({
  activeConversation,
  selectedModelId,
  isGenerating,
  approvalBlockedProviders,
  restoreOutcome = "none",
  feedEndRef,
  onOpenSettings,
  onCreateConversation,
  onRestoreDefaults,
  onSendPrompt,
  onToolDecision,
  onRetry,
}: MessageFeedProps) {
  const [dismissedRestoreBanner, setDismissedRestoreBanner] = useState(false);
  const messages = activeConversation?.messages ?? [];

  const showUnreadableStorageBanner =
    !dismissedRestoreBanner &&
    (restoreOutcome === "version_mismatch" || restoreOutcome === "corrupt");

  return (
    <div
      role="log"
      aria-live="polite"
      aria-label="대화 메시지 목록"
      className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-[68ch] flex-col gap-4">
        {showUnreadableStorageBanner ? (
          <div
            role="status"
            aria-label="저장된 내용 초기화 안내"
            className="flex items-start justify-between gap-3 rounded-md border border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3 text-xs text-[var(--fg-primary)]"
          >
            <div className="flex items-start gap-2">
              <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-ink)]" />
              <p className="leading-relaxed">
                <strong>저장된 내용을 읽을 수 없어 빈 상태로 시작했습니다.</strong>{" "}
                {restoreOutcome === "version_mismatch"
                  ? "저장 형식 버전이 현재 앱과 달라 이전 데이터를 불러오지 않았습니다."
                  : "저장된 데이터가 손상되어 불러오지 않았습니다."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedRestoreBanner(true)}
              aria-label="복원 안내 닫기"
              className="inline-flex shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer"
            >
              <IconX className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {!activeConversation ? (
          <section
            aria-label="빈 대화 상태"
            className="my-8 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-6 text-center"
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
              <IconMessage className="h-5 w-5 text-[var(--accent-primary)]" />
            </div>
            <h2 className="mt-3 text-base font-bold text-[var(--fg-primary)]">
              열려 있는 대화가 없습니다
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--fg-secondary)]">
              새 대화를 만들어 모델 응답과 도구 실행 루프를 확인하거나, 초기 예시
              대화 3개를 다시 불러올 수 있습니다.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onCreateConversation}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                <IconPlus className="h-4 w-4 shrink-0" />
                <span>새 대화 시작하기</span>
              </button>
              <button
                type="button"
                onClick={onRestoreDefaults}
                className="inline-flex items-center gap-2 rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <IconRotateCcw className="h-4 w-4 shrink-0" />
                <span>기본 가짜 대화 3개 복원</span>
              </button>
            </div>
          </section>
        ) : messages.length === 0 ? (
          <section
            aria-label="새 대화 시작 안내"
            className="my-4 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--fg-primary)]">
              <IconSparkles className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>새 대화 세션이 준비되었습니다</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-secondary)]">
              아래 입력창에 질문을 입력하거나 빠른 시나리오 버튼으로 자동 실행
              조회 도구, 승인 카드, 오류 상태를 바로 확인해 보세요.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => onSendPrompt(item.prompt, item.mode)}
                  className="flex flex-col items-start gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3 py-2 text-left hover:border-[var(--border-card)] cursor-pointer"
                >
                  <span className="text-xs font-semibold text-[var(--fg-primary)]">
                    {item.label}
                  </span>
                  <span className="text-[11px] text-[var(--fg-muted)]">
                    {item.prompt}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              selectedModelId={selectedModelId}
              isGenerating={isGenerating}
              approvalBlockedProviders={approvalBlockedProviders}
              onOpenSettings={onOpenSettings}
              onToolDecision={(messageId, decision, callId) =>
                onToolDecision(
                  activeConversation.id,
                  messageId,
                  decision,
                  callId
                )
              }
              onRetry={onRetry}
            />
          ))
        )}
        <div ref={feedEndRef} />
      </div>
    </div>
  );
}
