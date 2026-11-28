"use client";

import { useRef, useState } from "react";
import { ALL_MODELS, type ProviderInfo } from "@/core";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconCircleOff,
  IconEye,
  IconEyeOff,
  IconKey,
  IconTrash,
} from "./Icons";

const PROVIDER_KEY_HINTS: Readonly<Record<string, string>> = {
  anthropic: "Anthropic Console 발급 키 · Authorization 헤더로 브라우저 직접 전송",
  gemini: "Google AI Studio 발급 키 · x-goog-api-key 헤더로 브라우저 직접 전송",
};

interface ProviderKeyRowProps {
  provider: ProviderInfo;
  hasKey: boolean;
  isGenerating: boolean;
  isDemo?: boolean;
  repositoryUrl?: string | null;
  onSetProviderKey: (providerId: string, key: string | null) => void;
}

/** 제공자 한 곳의 API 키 입력·보기 전환·적용·지우기 행 (데모에서는 안내로 대체) */
export function ProviderKeyRow({
  provider,
  hasKey,
  isGenerating,
  isDemo = false,
  repositoryUrl = null,
  onSetProviderKey,
}: ProviderKeyRowProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);

  const models = ALL_MODELS.filter((m) => m.provider === provider.id);
  const currency = models[0]?.pricing.currency ?? "USD";
  const hasFreeTierModel = models.some((m) => m.hasFreeTier);
  const hint =
    PROVIDER_KEY_HINTS[provider.id] ??
    `${provider.name} API 키 · 브라우저에서 직접 전송`;

  const wipeLocalInput = () => {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    setHasDraft(false);
    setRevealed(false);
  };

  const handleApply = () => {
    const trimmed = (inputRef.current?.value ?? "").trim();
    if (!trimmed) return;
    onSetProviderKey(provider.id, trimmed);
    wipeLocalInput();
  };

  const handleClear = () => {
    wipeLocalInput();
    onSetProviderKey(provider.id, null);
  };

  return (
    <div
      role="group"
      aria-label={`${provider.name} 키 설정`}
      className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-sm font-bold text-[var(--fg-primary)]">
              {provider.name}
            </span>
            <span className="text-[var(--fg-muted)]">· {currency}</span>
            {hasFreeTierModel ? (
              <span className="font-medium text-[var(--amber-ink)]">
                · 무료 등급 모델도 측정은 유료 요금 기준
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            연동 모델: {models.map((m) => m.name).join(", ")}
          </p>
          {!isDemo ? (
            <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
          ) : null}
        </div>

        {isDemo ? (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
            <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
            로컬 실행 전용
          </span>
        ) : hasKey ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--teal-ink)]">
            <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
            키 등록됨 (메모리 보관)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
            <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
            미등록 · 모델 비활성
          </span>
        )}
      </div>

      {isDemo ? (
        <div className="mt-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--fg-secondary)]">
          <span>
            이 데모에서는 API 키를 받지 않습니다. 실제 모델은 내려받아 로컬에서
            실행하면 쓸 수 있습니다.
          </span>
          {repositoryUrl ? (
            <>
              {" "}
              <a
                href={repositoryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--accent-primary)] underline underline-offset-2"
              >
                저장소 보기 ↗
              </a>
            </>
          ) : null}
        </div>
      ) : (
        /* 브라우저 비밀번호 관리자가 자격 증명 폼으로 감지하지 않도록 form/password 조합을 쓰지 않는다 */
        <div className="mt-3 flex flex-col gap-2">
          <label
            htmlFor={`provider-key-${provider.id}`}
            className="text-xs font-semibold text-[var(--fg-secondary)]"
          >
            {provider.name} API 키 입력
          </label>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <input
                ref={inputRef}
                id={`provider-key-${provider.id}`}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setHasDraft(e.target.value.trim().length > 0)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleApply();
                  }
                }}
                placeholder={
                  hasKey
                    ? "•••••••••••• (새 키 입력 시 교체)"
                    : "API 키 입력 (기본 가림 표시)"
                }
                className={`w-full rounded-md border border-[var(--border-card)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] ${
                  revealed ? "" : "masked-secret-input"
                }`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={revealed}
                onClick={() => setRevealed((prev) => !prev)}
                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3 py-1 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)] cursor-pointer"
              >
                {revealed ? (
                  <>
                    <IconEyeOff className="h-3.5 w-3.5 shrink-0" />
                    <span>가리기</span>
                  </>
                ) : (
                  <>
                    <IconEye className="h-3.5 w-3.5 shrink-0" />
                    <span>보기</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!hasDraft}
                onClick={handleApply}
                className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <IconKey className="h-3.5 w-3.5 shrink-0" />
                <span>키 적용</span>
              </button>

              <button
                type="button"
                disabled={!hasKey && !hasDraft}
                onClick={handleClear}
                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <IconTrash className="h-3.5 w-3.5 shrink-0" />
                <span>지우기</span>
              </button>
            </div>
          </div>

          {isGenerating ? (
            <p className="inline-flex items-center gap-1 text-xs font-medium text-[var(--amber-ink)]">
              <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                응답을 받는 중에 키를 바꾸거나 지우면 받고 있는 응답이 중단됩니다.
              </span>
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
