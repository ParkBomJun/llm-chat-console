"use client";

import type { Conversation } from "@/types/console";
import {
  IconAlertTriangle,
  IconFolderOpen,
  IconMessage,
  IconPlus,
  IconRotateCcw,
  IconShieldAlert,
  IconTrash,
  IconX,
} from "./Icons";

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onClearAllConversations: () => void;
  onRestoreDefaults: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function StatusChip({ conversation }: { conversation: Conversation }) {
  const hasPendingTool = conversation.messages.some((m) =>
    m.toolCalls
      ? m.toolCalls.some((c) => c.status === "pending")
      : m.toolApproval?.decision === "pending"
  );
  const hasError = conversation.messages.some(
    (m) => m.fakeError && !m.fakeError.retried
  );

  if (hasPendingTool) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[var(--amber-ink)] bg-[var(--amber-soft)] px-2 py-0 text-[11px] font-medium leading-5 text-[var(--amber-ink)]">
        <IconShieldAlert className="h-3 w-3 shrink-0" />
        승인 대기
      </span>
    );
  }

  if (hasError) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[var(--danger-ink)] bg-[var(--danger-soft)] px-2 py-0 text-[11px] font-medium leading-5 text-[var(--danger-ink)]">
        <IconAlertTriangle className="h-3 w-3 shrink-0" />
        오류
      </span>
    );
  }

  const isStreamingNow = conversation.messages.some(
    (m) => m.isStreaming || m.isWaitingFirstToken
  );
  const lastAssistant = [...conversation.messages]
    .reverse()
    .find((m) => m.role === "assistant" && !m.localOnly);
  const displayTag =
    !isStreamingNow && lastAssistant?.interruptedBy
      ? "응답 중단됨"
      : conversation.summaryTag;

  return (
    <span className="text-[11px] text-[var(--fg-muted)]">{displayTag}</span>
  );
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
  onClearAllConversations,
  onRestoreDefaults,
  mobileOpen,
  onCloseMobile,
}: ConversationSidebarProps) {
  const content = (
    <div className="flex h-full flex-col bg-[var(--bg-panel)] text-[var(--fg-primary)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div>
          <h2 className="text-xs font-bold text-[var(--fg-secondary)]">
            대화 세션 목록
          </h2>
          <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
            총 <span className="font-tabular">{conversations.length}</span>개 세션
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="대화 목록 패널 닫기"
          className="inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[var(--fg-primary)] xl:hidden cursor-pointer"
        >
          <IconX className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={() => {
            onCreateConversation();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-3 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
        >
          <IconPlus className="h-4 w-4 shrink-0" />
          <span>새 대화</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {conversations.length === 0 ? (
          <div className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-4 text-center">
            <IconFolderOpen className="mx-auto h-5 w-5 text-[var(--fg-muted)]" />
            <p className="mt-2 text-xs font-semibold text-[var(--fg-primary)]">
              저장된 대화가 없습니다
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
              새 대화를 만들거나 초기 가짜 대화 3건을 복원할 수 있습니다.
            </p>
          </div>
        ) : (
          <ul className="space-y-2" aria-label="대화 목록">
            {conversations.map((conv) => {
              const isSelected = conv.id === activeConversationId;
              return (
                <li key={conv.id} className="group relative">
                  <div
                    className={`flex items-stretch rounded-md border transition-colors ${
                      isSelected
                        ? "border-[var(--border-emphasis)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-hairline)] bg-transparent hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onCloseMobile();
                      }}
                      className="flex min-w-0 flex-1 flex-col items-start gap-1 p-3 text-left cursor-pointer"
                    >
                      <div className="flex w-full items-center gap-2">
                        <IconMessage
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected
                              ? "text-[var(--accent-primary)]"
                              : "text-[var(--fg-muted)]"
                          }`}
                        />
                        <span
                          className={`truncate text-xs ${
                            isSelected
                              ? "font-bold text-[var(--fg-primary)]"
                              : "font-medium text-[var(--fg-primary)]"
                          }`}
                        >
                          {conv.title}
                        </span>
                      </div>

                      <div className="flex w-full flex-wrap items-center justify-between gap-1 pl-5">
                        <StatusChip conversation={conv} />
                        <span className="text-[11px] text-[var(--fg-muted)]">
                          <span className="font-mono">
                            {conv.selectedModelId}
                          </span>{" "}
                          · <span className="font-tabular">{conv.updatedAt}</span>
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`${conv.title} 대화 삭제`}
                      title="대화 삭제"
                      className="flex items-center border-l border-[var(--border-hairline)] px-2 text-[var(--fg-muted)] hover:text-[var(--danger-ink)] cursor-pointer"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t border-[var(--border-hairline)] p-4">
        {conversations.length > 0 ? (
          <button
            type="button"
            onClick={onClearAllConversations}
            title="대화·측정·감사 기록을 비우고, 그 빈 상태를 브라우저에 저장합니다 (새로 고쳐도 비어 있음)"
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--fg-secondary)] hover:border-[var(--border-card)] hover:text-[var(--fg-primary)] cursor-pointer"
          >
            <IconTrash className="h-3.5 w-3.5 shrink-0" />
            <span>모두 비우기 (빈 상태 저장)</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRestoreDefaults}
          title="초기 예시 대화로 되돌리고, 그 상태를 브라우저에 저장합니다"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--fg-secondary)] hover:border-[var(--border-card)] hover:text-[var(--fg-primary)] cursor-pointer"
        >
          <IconRotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>기본 가짜 데이터 초기화 (예시 저장)</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="대화 목록 사이드바"
        className="hidden xl:block xl:w-72 xl:shrink-0 border-r border-[var(--border-hairline)]"
      >
        {content}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="대화 목록 서랍"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full w-[min(86vw,320px)] border-r border-[var(--border-card)] shadow-xl">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
