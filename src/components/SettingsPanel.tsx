"use client";

import { useEffect, useRef, useState } from "react";
import { ALL_MODELS, MOCK_MODELS, PROVIDERS, type ProviderInfo } from "@/core";
import { hasFreeTierPricing } from "./telemetryFormat";
import {
  IconCheckCircle,
  IconCircleOff,
  IconEye,
  IconEyeOff,
  IconKey,
  IconShieldAlert,
  IconTrash,
  IconX,
} from "./Icons";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  providersWithKey: readonly string[];
  onSetProviderKey: (provider: string, key: string | null) => void;
}

const PROVIDER_KEY_HINTS: Readonly<Record<string, string>> = {
  anthropic: "Anthropic Console 발급 키 · Authorization 헤더로 브라우저 직접 전송",
  gemini: "Google AI Studio 발급 키 · x-goog-api-key 헤더로 브라우저 직접 전송",
};

function ProviderKeyRow({
  provider,
  hasKey,
  onSetProviderKey,
}: {
  provider: ProviderInfo;
  hasKey: boolean;
  onSetProviderKey: (providerId: string, key: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);

  const models = ALL_MODELS.filter((m) => m.provider === provider.id);
  const currency = models[0]?.pricing.currency ?? "USD";
  const hasFreeTierModel = models.some((m) => hasFreeTierPricing(m.id));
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
    const raw = inputRef.current?.value ?? "";
    const trimmed = raw.trim();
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
      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-[var(--fg-primary)]">
              {provider.name}
            </span>
            <span className="rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--fg-secondary)]">
              {currency}
            </span>
            {hasFreeTierModel ? (
              <span className="rounded-[3px] border border-[var(--amber-ink)] bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber-ink)]">
                무료 등급 모델도 측정은 유료 요금 기준
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
            연동 모델: {models.map((m) => m.name).join(", ")}
          </p>
          <p className="text-[11px] text-[var(--fg-muted)]">{hint}</p>
        </div>

        {hasKey ? (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--teal-ink)]">
            <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
            키 등록됨 (메모리 보관)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] px-2 py-0.5 text-xs text-[var(--fg-muted)]">
            <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
            미등록 · 모델 비활성
          </span>
        )}
      </div>

      {/* 브라우저 비밀번호 관리자가 자격 증명 폼으로 감지하지 않도록 form/password 조합을 쓰지 않는다 */}
      <div className="mt-3 flex flex-col gap-2">
        <label
          htmlFor={`provider-key-${provider.id}`}
          className="text-xs font-semibold text-[var(--fg-secondary)]"
        >
          {provider.name} API 키 입력
        </label>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 min-w-0">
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
              className={`w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] ${
                revealed ? "" : "masked-secret-input"
              }`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={revealed}
              onClick={() => setRevealed((prev) => !prev)}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer"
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
              className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <IconKey className="h-3.5 w-3.5 shrink-0" />
              <span>키 적용</span>
            </button>

            <button
              type="button"
              disabled={!hasKey && !hasDraft}
              onClick={handleClear}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <IconTrash className="h-3.5 w-3.5 shrink-0" />
              <span>지우기</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 제공자별 API 키 설정 패널 (메모리 전용 보관, 비밀번호 관리자 비감지 구조) */
export function SettingsPanel({
  open,
  onClose,
  providersWithKey,
  onSetProviderKey,
}: SettingsPanelProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const keyedProviders = PROVIDERS.filter((p) => p.needsKey);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="제공자 API 키 설정 패널"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        className="fixed inset-0 bg-black/55"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-md border-2 border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--fg-primary)] shadow-2xl">
        <header className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex items-center gap-2">
            <IconKey className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-sm font-bold">제공자별 API 키 설정</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 패널 닫기"
            className="inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-1.5 text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <IconX className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div
            role="note"
            className="rounded-md border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3 text-xs leading-relaxed text-[var(--fg-primary)]"
          >
            <div className="flex items-center gap-1.5 font-semibold text-[var(--amber-ink)]">
              <IconShieldAlert className="h-4 w-4 shrink-0" />
              <span>메모리 전용 보관 안내</span>
            </div>
            <p className="mt-1">
              키는 이 탭의 메모리에만 있고 새로고침하면 사라집니다.
              localStorage·쿠키·URL에 저장되지 않으며, 요청 시 브라우저에서 각
              제공자 API로 직접 전송됩니다.
            </p>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[var(--fg-primary)]">
                  가상 제공자 (mock)
                </span>
                <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                  연동 모델: {MOCK_MODELS.map((m) => m.name).join(", ")}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-[4px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--teal-ink)]">
                <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
                상시 활성 (API 키 불필요)
              </span>
            </div>
          </div>

          {keyedProviders.map((provider) => (
            <ProviderKeyRow
              key={provider.id}
              provider={provider}
              hasKey={providersWithKey.includes(provider.id)}
              onSetProviderKey={onSetProviderKey}
            />
          ))}
        </div>

        <footer className="flex items-center justify-end border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3.5 py-1.5 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}
