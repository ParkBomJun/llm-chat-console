"use client";

import type { ModelInfo } from "@/core";

interface SessionSubheaderProps {
  conversationTitle: string | null;
  selectedModel: ModelInfo;
}

/** 현재 대화 제목과 활성 모델을 테두리 소음 없이 한 줄로 표시하는 상단 보조줄 */
export function SessionSubheader({
  conversationTitle,
  selectedModel,
}: SessionSubheaderProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2">
      <p className="min-w-0 truncate text-xs font-semibold text-[var(--fg-primary)] sm:text-sm">
        {conversationTitle ?? "선택된 대화가 없습니다"}
      </p>
      <p className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
        <span>활성 모델:</span>
        <strong className="font-mono font-semibold text-[var(--fg-primary)]">
          {selectedModel.id}
        </strong>
        <span className="hidden sm:inline">({selectedModel.tierLabel})</span>
      </p>
    </div>
  );
}
