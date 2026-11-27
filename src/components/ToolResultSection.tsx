"use client";

import { useState } from "react";

interface ToolResultSectionProps {
  toolName: string;
  result: { content: string; isError: boolean };
  isRejected: boolean;
}

function formatResultContent(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/** 도구 호출 아래 접고 펼 수 있는 결과 표시 (정상·실패·거절 구분) */
export function ToolResultSection({
  toolName,
  result,
  isRejected,
}: ToolResultSectionProps) {
  const [resultOpen, setResultOpen] = useState(false);

  const resultKindLabel = isRejected
    ? "거절 결과 (미실행)"
    : result.isError
      ? "실패 결과 (오류)"
      : "실행 결과 (정상)";

  return (
    <div className="mt-2.5 border-t border-[var(--border-hairline)] pt-2">
      <button
        type="button"
        aria-expanded={resultOpen}
        onClick={() => setResultOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
      >
        <span>{resultOpen ? "도구 결과 접기" : "도구 결과 펼치기"}</span>
        <span
          className={`rounded-[3px] px-1.5 py-0.5 text-[10px] ${
            isRejected
              ? "border border-dashed border-[var(--danger-ink)] bg-[var(--danger-soft)] text-[var(--danger-ink)]"
              : result.isError
                ? "border border-double border-[var(--danger-ink)] bg-[var(--danger-soft)] text-[var(--danger-ink)]"
                : "border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] text-[var(--teal-ink)]"
          }`}
        >
          {resultKindLabel}
        </span>
      </button>

      {resultOpen ? (
        <div
          role="region"
          aria-label={`${toolName} 결과 내용`}
          className={`mt-2 rounded-md border p-2.5 text-xs ${
            isRejected
              ? "border-dashed border-[var(--danger-ink)] bg-[var(--bg-elevated)]"
              : result.isError
                ? "border-double border-[var(--danger-ink)] bg-[var(--bg-elevated)]"
                : "border-solid border-[var(--border-strong)] bg-[var(--bg-code)] text-[var(--fg-code)]"
          }`}
        >
          <p className="mb-1.5 text-[11px] font-semibold">
            {isRejected
              ? "사용자 거절로 실행되지 않고 모델에 반환된 안내:"
              : result.isError
                ? "도구 실행 중 발생한 실패 응답:"
                : "도구 실행으로 반환된 응답 데이터:"}
          </p>
          <pre className="max-w-full overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
            <code>{formatResultContent(result.content)}</code>
          </pre>
        </div>
      ) : null}
    </div>
  );
}
