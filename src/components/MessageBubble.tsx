"use client";

import { getModelById } from "@/core";
import type { ChatMessage, InterruptReason, ModelId } from "@/types/console";
import { ConsoleNoticeCard } from "./ConsoleNoticeCard";
import { ErrorNoticeCard } from "./ErrorNoticeCard";
import {
  IconBot,
  IconCheckCircle,
  IconCircleOff,
  IconKey,
  IconLoader,
  IconRotateCcw,
  IconUser,
  IconXOctagon,
  IconZap,
} from "./Icons";
import { MessageContent } from "./MessageContent";
import { ToolApprovalCard } from "./ToolApprovalCard";

interface MessageBubbleProps {
  msg: ChatMessage;
  selectedModelId: ModelId;
  isGenerating: boolean;
  approvalBlockedProviders?: readonly string[];
  onOpenSettings?: () => void;
  onToolDecision: (
    messageId: string,
    decision: "approved" | "rejected",
    callId?: string
  ) => void;
  onRetry: (messageId: string, retryPrompt: string) => void;
}

function describeInterruption(reason: InterruptReason, hasContent: boolean) {
  if (reason === "key_change") {
    return {
      headerLabel: "키 변경으로 중단됨",
      note: hasContent
        ? "API 키가 바뀌어 응답이 중단되었습니다."
        : "첫 글자 수신 전에 API 키가 바뀌어 응답이 중단되었습니다.",
    };
  }
  if (reason === "reload") {
    return {
      headerLabel: "새로 고침으로 중단됨",
      note: hasContent
        ? "새로 고침으로 스트리밍이 중단되어 받은 구간까지만 복원되었습니다."
        : "첫 글자 수신 전에 새로 고침으로 응답이 중단되었습니다.",
    };
  }
  return {
    headerLabel: "응답 중단됨",
    note: hasContent
      ? "응답을 중단했습니다."
      : "첫 글자 수신 전에 응답을 중단했습니다.",
  };
}

function InterruptionIcon({
  reason,
  className,
}: {
  reason: InterruptReason;
  className?: string;
}) {
  if (reason === "reload") return <IconRotateCcw className={className} />;
  if (reason === "key_change") return <IconKey className={className} />;
  return <IconCircleOff className={className} />;
}

/**
 * 메시지 렌더링.
 * 사용자 메시지만 옅은 배경을 두고, 모델 응답은 테두리·배경 없이 본문처럼 보여 준다.
 */
export function MessageBubble({
  msg,
  selectedModelId,
  isGenerating,
  approvalBlockedProviders,
  onOpenSettings,
  onToolDecision,
  onRetry,
}: MessageBubbleProps) {
  if (msg.role === "user") {
    return (
      <article
        aria-label="사용자 메시지"
        className="ml-auto w-full max-w-[88%] rounded-md bg-[var(--bg-subtle)] px-4 py-3"
      >
        <header className="mb-1 flex items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--fg-secondary)]">
            <IconUser className="h-3.5 w-3.5 shrink-0" />
            사용자
          </span>
          <span className="font-tabular">{msg.timestamp}</span>
        </header>
        <MessageContent content={msg.content} />
      </article>
    );
  }

  if (msg.role === "audit_notice" && msg.auditResult) {
    const { resolution, toolName } = msg.auditResult;
    const isAuto = resolution === "auto";
    const isApproved = resolution === "approved";
    const statusText = isAuto
      ? "자동 실행"
      : isApproved
        ? "승인 실행됨"
        : "거절 차단됨";

    return (
      <article
        aria-label="도구 실행 감사 결과 메시지"
        className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-semibold text-[var(--fg-primary)]">
            {isAuto ? (
              <IconZap className="h-3.5 w-3.5 shrink-0 text-[var(--teal-ink)]" />
            ) : isApproved ? (
              <IconCheckCircle className="h-3.5 w-3.5 shrink-0 text-[var(--teal-ink)]" />
            ) : (
              <IconXOctagon className="h-3.5 w-3.5 shrink-0 text-[var(--danger-ink)]" />
            )}
            <span>
              감사 기록 · <code className="font-mono">{toolName}</code>
            </span>
            {isAuto ? (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--teal-ink)] bg-[var(--teal-soft)] px-2 py-0 text-[11px] font-semibold leading-5 text-[var(--teal-ink)]">
                자동 실행
              </span>
            ) : (
              <span
                className={`text-[11px] font-medium ${
                  isApproved
                    ? "text-[var(--teal-ink)]"
                    : "text-[var(--danger-ink)]"
                }`}
              >
                ({statusText})
              </span>
            )}
          </span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            {msg.timestamp}
          </span>
        </div>
        <div className="mt-1 text-[var(--fg-secondary)]">
          <MessageContent content={msg.content} />
        </div>
      </article>
    );
  }

  // 키 재입력 안내는 승인 카드 내부와 입력창 상단 한 줄에만 남겨 중복을 없앤다.
  if (msg.keyRequired) {
    return null;
  }

  if (msg.loopStop) {
    return <ConsoleNoticeCard msg={msg} />;
  }

  const effectiveModelId = msg.modelId ?? selectedModelId;
  const modelInfo = getModelById(effectiveModelId);
  const isMockModel = modelInfo.provider === "mock";
  const toolCalls = msg.toolCalls ?? [];
  const hasContent = msg.content.length > 0;
  const interruption = msg.interruptedBy
    ? describeInterruption(msg.interruptedBy, hasContent)
    : null;
  const blockedProviderId = approvalBlockedProviders?.includes(modelInfo.provider)
    ? modelInfo.provider
    : undefined;

  return (
    <article
      aria-label={`${effectiveModelId} 응답 메시지`}
      className="mr-auto w-full py-1"
    >
      <header className="mb-1 flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
        <IconBot className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
        <span className="font-mono font-medium text-[var(--fg-secondary)]">
          {effectiveModelId}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-tabular">{msg.timestamp}</span>
        {msg.isWaitingFirstToken ? (
          <span className="inline-flex items-center gap-1 font-medium text-[var(--amber-ink)]">
            <IconLoader className="h-3 w-3 animate-spin" />
            로딩 중
          </span>
        ) : null}
        {msg.isStreaming ? (
          <span className="inline-flex items-center gap-1 font-medium text-[var(--teal-ink)]">
            스트리밍 출력 중
          </span>
        ) : null}
        {msg.interruptedBy && interruption ? (
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--amber-ink)]">
            <InterruptionIcon
              reason={msg.interruptedBy}
              className="h-3 w-3 shrink-0"
            />
            {interruption.headerLabel}
          </span>
        ) : null}
      </header>

      {msg.isWaitingFirstToken ? (
        <div
          role="status"
          aria-label="첫 글자 생성 대기 중"
          className="rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] p-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg-primary)]">
            <IconLoader className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-primary)]" />
            <span>
              {isMockModel ? (
                <>
                  <span className="font-mono">{effectiveModelId}</span> 가상
                  워커에서 첫 글자(TTFT)를 준비하고 있습니다…
                </>
              ) : (
                `${modelInfo.name} 스트림에서 첫 응답 조각(TTFT)을 기다리고 있습니다…`
              )}
            </span>
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-xs bg-[var(--bg-subtle)]">
            <div className="h-full w-2/3 bg-[var(--accent-primary)] animate-pulse-bar" />
          </div>
        </div>
      ) : null}

      {hasContent ? (
        <MessageContent content={msg.content} isStreaming={msg.isStreaming} />
      ) : null}

      {msg.interruptedBy && interruption ? (
        <div
          role="note"
          aria-label="응답 중단 안내"
          className={`${
            hasContent ? "mt-2 " : ""
          }flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--fg-secondary)]`}
        >
          <InterruptionIcon
            reason={msg.interruptedBy}
            className="h-3.5 w-3.5 shrink-0 text-[var(--amber-ink)]"
          />
          <span>{interruption.note}</span>
        </div>
      ) : null}

      {toolCalls.length > 0
        ? toolCalls.map((call) => (
            <ToolApprovalCard
              key={call.callId}
              call={call}
              disabled={isGenerating}
              blockedProviderId={blockedProviderId}
              onOpenSettings={onOpenSettings}
              onDecide={(decision, callId) =>
                onToolDecision(msg.id, decision, callId)
              }
            />
          ))
        : msg.toolApproval ? (
            <ToolApprovalCard
              data={msg.toolApproval}
              disabled={isGenerating}
              blockedProviderId={blockedProviderId}
              onOpenSettings={onOpenSettings}
              onDecide={(decision, callId) =>
                onToolDecision(msg.id, decision, callId)
              }
            />
          ) : null}

      {msg.fakeError ? (
        <ErrorNoticeCard
          error={msg.fakeError}
          disabled={isGenerating}
          onRetry={() =>
            onRetry(
              msg.id,
              msg.fakeError?.retryPrompt ?? "이전 요청을 다시 실행해 주세요."
            )
          }
        />
      ) : null}
    </article>
  );
}
