"use client";

import { useState } from "react";
import type { StorageStatus } from "@/hooks/useSessionPersistence";
import { IconAlertTriangle, IconCheckCircle, IconCircleOff, IconTrash } from "./Icons";

export interface StorageControlHandle {
  status: StorageStatus;
  persistenceEnabled: boolean;
  setPersistenceEnabled: (enabled: boolean) => void;
  eraseAll: () => void;
}

interface StorageSettingsSectionProps {
  storage?: StorageControlHandle;
}

/**
 * 브라우저(IndexedDB) 저장 켜기·끄기 및 전체 삭제(처음 상태로 복귀) 구획.
 * 끌 때와 전체 삭제 시에는 저장된 내용이 지워진다는 인라인 확인을 받는다.
 */
export function StorageSettingsSection({ storage }: StorageSettingsSectionProps) {
  const [confirmMode, setConfirmMode] = useState<"disable" | "erase" | null>(null);

  const status: StorageStatus = storage?.status ?? "off";
  const persistenceEnabled = storage?.persistenceEnabled ?? false;
  const isUnavailable = status === "unavailable";
  const isInteractive = Boolean(storage) && status === "ready";

  const handleToggleSwitch = () => {
    if (!storage || !isInteractive) return;
    if (persistenceEnabled) {
      setConfirmMode("disable");
      return;
    }
    setConfirmMode(null);
    storage.setPersistenceEnabled(true);
  };

  const handleConfirmDisable = () => {
    if (!storage) return;
    storage.setPersistenceEnabled(false);
    setConfirmMode(null);
  };

  const handleConfirmErase = () => {
    if (!storage) return;
    storage.eraseAll();
    setConfirmMode(null);
  };

  return (
    <section
      aria-label="브라우저 저장소 설정"
      className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-4 text-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--fg-primary)]">
              대화·측정 기록 브라우저 저장
            </h3>
            {isUnavailable ? (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--danger-ink)]">
                <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
                저장 불가
              </span>
            ) : persistenceEnabled ? (
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--teal-ink)]">
                <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
                저장 켜짐
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
                저장 꺼짐
              </span>
            )}
          </div>
          <p className="mt-1 leading-relaxed text-[var(--fg-secondary)]">
            이 브라우저에만 저장됩니다(IndexedDB).{" "}
            <strong className="font-semibold text-[var(--fg-primary)]">
              API 키는 저장하지 않습니다.
            </strong>
          </p>
          {isUnavailable ? (
            <p
              role="status"
              className="mt-1 font-medium text-[var(--danger-ink)]"
            >
              이 브라우저에서는 저장할 수 없습니다. 현재 탭의 메모리로만 동작합니다.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          role="switch"
          aria-label="브라우저 저장 켜기 및 끄기"
          aria-checked={isUnavailable ? false : persistenceEnabled}
          disabled={!isInteractive}
          onClick={handleToggleSwitch}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            !isUnavailable && persistenceEnabled
              ? "border-[var(--teal-ink)] bg-[var(--teal-ink)]"
              : "border-[var(--border-card)] bg-[var(--bg-subtle)]"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-[var(--bg-elevated)] transition-transform ${
              !isUnavailable && persistenceEnabled ? "translate-x-5" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {confirmMode === "disable" ? (
        <div
          role="alert"
          className="mt-3 rounded-md border border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3 text-[var(--fg-primary)]"
        >
          <p className="flex items-center gap-2 font-semibold text-[var(--amber-ink)]">
            <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>저장을 끄면 저장된 내용이 즉시 지워집니다</span>
          </p>
          <p className="mt-1 leading-relaxed">
            브라우저에 저장된 대화·측정 기록·감사 로그가 바로 삭제됩니다. 현재 화면에 열려
            있는 내용은 그대로 남습니다.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmDisable}
              className="rounded-md bg-[var(--accent-primary)] px-3 py-1 font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              저장 끄기 확인
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode(null)}
              className="rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-3 py-1 font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              취소
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
        <div className="text-[var(--fg-muted)]">
          <p>
            <strong className="font-semibold text-[var(--fg-secondary)]">
              동작 구분:
            </strong>{" "}
            모두 비우기(빈 상태 저장) · 기본 가짜 데이터 초기화(예시 저장) · 전체 삭제(처음 방문 상태로 초기화)
          </p>
        </div>
        <button
          type="button"
          disabled={!storage || status === "loading"}
          onClick={() => setConfirmMode("erase")}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--danger-ink)] bg-[var(--bg-panel)] px-3 py-1 font-semibold text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        >
          <IconTrash className="h-3.5 w-3.5 shrink-0" />
          <span>전체 삭제 후 처음 상태로</span>
        </button>
      </div>

      {confirmMode === "erase" ? (
        <div
          role="alert"
          className="mt-3 rounded-md border border-[var(--danger-ink)] bg-[var(--danger-soft)] p-3 text-[var(--fg-primary)]"
        >
          <p className="flex items-center gap-2 font-semibold text-[var(--danger-ink)]">
            <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>전체 삭제 후 처음 상태로 되돌리기 확인</span>
          </p>
          <p className="mt-1 leading-relaxed">
            저장된 대화, 측정 기록, 감사 로그, 시스템 프롬프트를 모두 지우고 처음 상태로
            되돌립니다. 새로 고치면 예시 대화가 다시 나타납니다. 되돌릴 수 없습니다.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmErase}
              className="rounded-md bg-[var(--danger-ink)] px-3 py-1 font-semibold text-white cursor-pointer"
            >
              전체 삭제 실행
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode(null)}
              className="rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-3 py-1 font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              취소
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
