"use client";

import { useState } from "react";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconXOctagon,
} from "./Icons";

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

/** 도구 호출 아래 접고 펼 수 있는 결과 표시 (정상·실패·거절을 아이콘과 글자로 구분) */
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
    <div className="mt-3 border-t border-[var(--border-hairline)] pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={resultOpen}
          onClick={() => setResultOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded border border-[var(--border-card)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <span>{resultOpen ? "도구 결과 접기" : "도구 결과 펼치기"}</span>
        </button>

        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            isRejected || result.isError
              ? "text-[var(--danger-ink)]"
              : "text-[var(--teal-ink)]"
          }`}
        >
          {isRejected ? (
            <IconXOctagon className="h-3.5 w-3.5 shrink-0" />
          ) : result.isError ? (
            <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{resultKindLabel}</span>
        </span>
      </div>

      {resultOpen ? (
        <div
          role="region"
          aria-label={`${toolName} 결과 내용`}
          className={`mt-2 rounded-md border p-3 text-xs ${
            isRejected || result.isError
              ? "border-[var(--danger-ink)] bg-[var(--bg-elevated)] text-[var(--fg-primary)]"
              : "border-[var(--border-card)] bg-[var(--bg-code)] text-[var(--fg-code)]"
          }`}
        >
          <p className="mb-2 text-xs font-semibold">
            {isRejected
              ? "사용자 거절로 실행되지 않고 모델에 반환된 안내:"
              : result.isError
                ? "도구 실행 중 발생한 실패 응답:"
                : "도구 실행으로 반환된 응답 데이터:"}
          </p>
          <pre className="max-w-full overflow-x-auto font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
            <code>{formatResultContent(result.content)}</code>
          </pre>
        </div>
      ) : null}
    </div>
  );
}
