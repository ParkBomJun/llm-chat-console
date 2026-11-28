"use client";

import { useEffect } from "react";
import { MOCK_MODELS, PROVIDERS } from "@/core";
import { IconCheckCircle, IconKey, IconShieldAlert, IconX } from "./Icons";
import { ProviderKeyRow } from "./ProviderKeyRow";
import {
  StorageSettingsSection,
  type StorageControlHandle,
} from "./StorageSettingsSection";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  providersWithKey: readonly string[];
  onSetProviderKey: (provider: string, key: string | null) => void;
  storage?: StorageControlHandle;
  isGenerating?: boolean;
  isDemo?: boolean;
  repositoryUrl?: string | null;
}

/** 제공자별 API 키 및 브라우저 저장 설정 패널 (데모 모드에서는 키 입력 대신 안내 표시) */
export function SettingsPanel({
  open,
  onClose,
  providersWithKey,
  onSetProviderKey,
  storage,
  isGenerating = false,
  isDemo = false,
  repositoryUrl = null,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
    >
      <div
        className="fixed inset-0 bg-black/55"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] text-[var(--fg-primary)] shadow-2xl">
        <header className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex items-center gap-2">
            <IconKey className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-sm font-bold">
              {isDemo
                ? "설정 · 데모 안내 및 브라우저 저장"
                : "설정 · API 키 및 브라우저 저장"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 패널 닫기"
            className="inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-2 text-[var(--fg-primary)] hover:border-[var(--border-card)] cursor-pointer"
          >
            <IconX className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <StorageSettingsSection storage={storage} />

          <div
            role="note"
            className="rounded-md border border-[var(--border-card)] bg-[var(--amber-soft)] p-3 text-xs leading-relaxed text-[var(--fg-primary)]"
          >
            <div className="flex items-center gap-2 font-semibold text-[var(--amber-ink)]">
              <IconShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                {isDemo
                  ? "mock 전용 공개 데모 안내"
                  : "API 키 메모리 전용 보관 안내"}
              </span>
            </div>
            {isDemo ? (
              <p className="mt-1">
                이 데모에서는 API 키를 받지 않으며 외부로 나가는 요청이 없습니다.
                응답과 측정값은 브라우저 안에서 만든 가짜입니다. 실제 모델은
                내려받아 로컬에서 실행하면 쓸 수 있습니다.
                {repositoryUrl ? (
                  <>
                    {" "}
                    <a
                      href={repositoryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent-primary)] underline underline-offset-2"
                    >
                      저장소 열기 ↗
                    </a>
                  </>
                ) : null}
              </p>
            ) : (
              <p className="mt-1">
                키는 이 탭의 메모리에만 있고 새로고침하면 사라집니다.
                localStorage·IndexedDB·쿠키·URL에 저장되지 않으며, 요청 시
                브라우저에서 각 제공자 API로 직접 전송됩니다.
              </p>
            )}
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[var(--fg-primary)]">
                  가상 제공자 (mock)
                </span>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  연동 모델:{" "}
                  <span className="font-mono">
                    {MOCK_MODELS.map((m) => m.name).join(", ")}
                  </span>
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--teal-ink)]">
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
              isGenerating={isGenerating}
              isDemo={isDemo}
              repositoryUrl={repositoryUrl}
              onSetProviderKey={onSetProviderKey}
            />
          ))}
        </div>

        <footer className="flex items-center justify-end border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-4 py-2 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}
