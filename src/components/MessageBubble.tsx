"use client";

import { getModelById } from "@/core";
import type { ChatMessage, ModelId } from "@/types/console";
import { ErrorNoticeCard } from "./ErrorNoticeCard";
import {
  IconAlertTriangle,
  IconBot,
  IconCheckCircle,
  IconLoader,
  IconUser,
  IconXOctagon,
  IconZap,
} from "./Icons";
import { MessageContent } from "./MessageContent";
import { ToolApprovalCard, type ToolSkipReason } from "./ToolApprovalCard";

interface MessageBubbleProps {
  msg: ChatMessage;
  selectedModelId: ModelId;
  isGenerating: boolean;
  skipReason?: ToolSkipReason;
  onToolDecision: (
    messageId: string,
    decision: "approved" | "rejected",
    callId?: string
  ) => void;
  onRetry: (messageId: string, retryPrompt: string) => void;
}

/** 사용자 메시지, 감사 안내, 반복 한도 안내 카드, 모델 응답 말풍선 */
export function MessageBubble({
  msg,
  selectedModelId,
  isGenerating,
  skipReason = "limit",
  onToolDecision,
  onRetry,
}: MessageBubbleProps) {
  if (msg.role === "user") {
    return (
      <article
        aria-label="사용자 메시지"
        className="ml-auto w-full max-w-[90%] rounded-md border border-[var(--border-strong)] bg-[var(--accent-soft)] p-3.5"
      >
        <header className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[var(--fg-secondary)]">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--fg-primary)]">
            <IconUser className="h-3.5 w-3.5 shrink-0" />
            사용자
          </span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            {msg.timestamp}
          </span>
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
        className={`rounded-md px-3.5 py-2.5 text-xs ${
          isAuto || isApproved
            ? "border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)]"
            : "border border-double border-[var(--danger-ink)] bg-[var(--danger-soft)]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[var(--fg-primary)]">
            {isAuto ? (
              <IconZap className="h-4 w-4 shrink-0 text-[var(--teal-ink)]" />
            ) : isApproved ? (
              <IconCheckCircle className="h-4 w-4 shrink-0 text-[var(--teal-ink)]" />
            ) : (
              <IconXOctagon className="h-4 w-4 shrink-0 text-[var(--danger-ink)]" />
            )}
            <span>
              감사 기록 · {toolName} ({statusText})
            </span>
          </span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            {msg.timestamp}
          </span>
        </div>
        <div className="mt-1 text-[var(--fg-primary)]">
          <MessageContent content={msg.content} />
        </div>
      </article>
    );
  }

  /* 도구 반복 한도 도달 별도 안내 카드 */
  if (msg.loopStop) {
    return (
      <section
        role="status"
        aria-label="도구 반복 한도 안내 카드"
        className="rounded-md border-2 border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-[var(--amber-ink)]">
            <IconAlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              도구 반복 한도 도달 ({msg.loopStop.requestCount} / 최대{" "}
              {msg.loopStop.maxRequests}회)
            </span>
          </span>
          <span className="rounded-[3px] border border-dashed border-[var(--amber-ink)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--amber-ink)]">
            콘솔 한도 안내
          </span>
        </div>
        <p className="mt-2 leading-relaxed text-[var(--fg-primary)]">
          메시지 하나당 허용된 최대 도구 루프 횟수({msg.loopStop.maxRequests}
          회)에 도달해 자동 반복을 멈췄습니다. 마지막 응답에서 요청된 도구는{" "}
          <strong>실행 안 함(한도)</strong>으로 처리되었으며, 계속 진행하려면 새
          메시지를 보내 주세요.
        </p>
      </section>
    );
  }

  const effectiveModelId = msg.modelId ?? selectedModelId;
  const modelInfo = getModelById(effectiveModelId);
  const isMockModel = modelInfo.provider === "mock";
  const toolCalls = msg.toolCalls ?? [];

  return (
    <article
      aria-label={`${effectiveModelId} 응답 메시지`}
      className="mr-auto w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 shadow-2xs"
    >
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fg-primary)]">
          <IconBot className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
          <span className="font-mono">{effectiveModelId}</span>
          {msg.isWaitingFirstToken && (
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber-ink)]">
              <IconLoader className="h-3 w-3 animate-spin" />
              로딩 중
            </span>
          )}
          {msg.isStreaming && (
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
              스트리밍 출력 중
            </span>
          )}
        </span>
        <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
          {msg.timestamp}
        </span>
      </header>

      {msg.isWaitingFirstToken ? (
        <div
          role="status"
          aria-label="첫 글자 생성 대기 중"
          className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] p-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg-primary)]">
            <IconLoader className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-primary)]" />
            <span>
              {isMockModel
                ? `${effectiveModelId} 가상 워커에서 첫 글자(TTFT)를 준비하고 있습니다…`
                : `${modelInfo.name} 스트림에서 첫 응답 조각(TTFT)을 기다리고 있습니다…`}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-xs bg-[var(--bg-subtle)]">
            <div className="h-full w-2/3 bg-[var(--accent-primary)] animate-pulse-bar" />
          </div>
        </div>
      ) : null}

      {msg.content ? (
        <MessageContent
          content={msg.content}
          isStreaming={msg.isStreaming}
        />
      ) : null}

      {toolCalls.length > 0
        ? toolCalls.map((call) => (
            <ToolApprovalCard
              key={call.callId}
              call={call}
              disabled={isGenerating}
              skipReason={skipReason}
              onDecide={(decision, callId) =>
                onToolDecision(msg.id, decision, callId)
              }
            />
          ))
        : msg.toolApproval ? (
            <ToolApprovalCard
              data={msg.toolApproval}
              disabled={isGenerating}
              skipReason={skipReason}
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
