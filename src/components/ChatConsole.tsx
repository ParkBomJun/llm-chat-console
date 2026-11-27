"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildMockReply,
  computeMockCostCu,
  getModelById,
  INITIAL_CONVERSATIONS,
  INITIAL_TELEMETRY,
  MOCK_MODELS,
} from "@/mock";
import type {
  AuditLogEntry,
  ChatMessage,
  Conversation,
  ModelId,
  ResolvedTheme,
  SimulationMode,
  TelemetryEntry,
  ThemePreference,
} from "@/types/console";
import { ConversationSidebar } from "./ConversationSidebar";
import {
  IconActivity,
  IconAlertTriangle,
  IconBot,
  IconCheckCircle,
  IconLoader,
  IconMessage,
  IconPanelLeft,
  IconPlus,
  IconRotateCcw,
  IconSend,
  IconSparkles,
  IconSquare,
  IconUser,
  IconWrench,
  IconXOctagon,
} from "./Icons";
import { MessageContent } from "./MessageContent";
import { TelemetryPanel } from "./TelemetryPanel";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { ToolApprovalCard } from "./ToolApprovalCard";

function cloneInitialConversations(): Conversation[] {
  return structuredClone(INITIAL_CONVERSATIONS);
}

function cloneInitialTelemetry(): TelemetryEntry[] {
  return structuredClone(INITIAL_TELEMETRY);
}

function formatNowTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatShortTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const SIMULATION_OPTIONS: ReadonlyArray<{
  value: SimulationMode;
  label: string;
}> = [
  { value: "auto", label: "자동 판별" },
  { value: "code_reply", label: "코드 스트리밍" },
  { value: "tool_restart", label: "restart_service 요청" },
  { value: "fake_error", label: "가짜 오류 발생" },
];

const STARTER_PROMPTS: ReadonlyArray<{
  label: string;
  prompt: string;
  mode: SimulationMode;
}> = [
  {
    label: "코드 블록 스트리밍 확인",
    prompt:
      "선택된 모델의 라우팅 정책 구성을 TypeScript 예시와 함께 설명해 주세요.",
    mode: "code_reply",
  },
  {
    label: "restart_service 승인 카드 호출",
    prompt:
      "워커 응답 지연이 발생했습니다. 안전 유예 조건으로 restart_service 실행을 요청해 주세요.",
    mode: "tool_restart",
  },
  {
    label: "가짜 오류 상태 테스트",
    prompt: "장문 배치 검증 중 스트림 지연 오류 상태를 시뮬레이션해 주세요.",
    mode: "fake_error",
  },
];

export function ChatConsole() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    cloneInitialConversations()
  );
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >("conv-01");
  const [telemetry, setTelemetry] = useState<TelemetryEntry[]>(() =>
    cloneInitialTelemetry()
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [selectedModelId, setSelectedModelId] = useState<ModelId>("model-c");
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("auto");
  const [draft, setDraft] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [, setResolvedTheme] = useState<ResolvedTheme>("light");

  const waitTimerRef = useRef<number | null>(null);
  const streamIntervalRef = useRef<number | null>(null);
  const idCounterRef = useRef<number>(500);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const nextUid = useCallback((prefix: string) => {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }, []);

  const clearTimers = useCallback(() => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    if (streamIntervalRef.current !== null) {
      window.clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // 초기 저장 테마 로드 및 시스템 다크·라이트 변경 감지
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("console-theme-pref");
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemePref(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const nextResolved: ResolvedTheme =
        themePref === "system" ? (media.matches ? "dark" : "light") : themePref;
      document.documentElement.setAttribute("data-theme", nextResolved);
      setResolvedTheme(nextResolved);
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [themePref]);

  const handleThemeChange = useCallback((next: ThemePreference) => {
    setThemePref(next);
    try {
      window.localStorage.setItem("console-theme-pref", next);
    } catch {
      // ignore
    }
  }, []);

  // Escape 키로 모바일·태블릿 좌우 서랍 닫기
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  // 초기 진입 및 대화 전환 시 최신 메시지(도구 승인 버튼 등)가 바로 보이도록 하단 정렬
  useEffect(() => {
    if (!activeConversationId) return;
    feedEndRef.current?.scrollIntoView({ block: "end" });
  }, [activeConversationId]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      clearTimers();
      setIsGenerating(false);
      setActiveConversationId(id);
      const target = conversations.find((c) => c.id === id);
      if (target) {
        setSelectedModelId(target.selectedModelId);
      }
    },
    [clearTimers, conversations]
  );

  const handleModelChange = useCallback(
    (nextModel: ModelId) => {
      setSelectedModelId(nextModel);
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, selectedModelId: nextModel }
            : c
        )
      );
    },
    [activeConversationId]
  );

  const handleCreateConversation = useCallback(() => {
    clearTimers();
    setIsGenerating(false);
    const newId = nextUid("conv");
    const newConv: Conversation = {
      id: newId,
      title: "새 가상 세션",
      summaryTag: "빈 대화",
      updatedAt: formatShortTime(),
      selectedModelId,
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newId);
    window.setTimeout(() => composerRef.current?.focus(), 40);
  }, [clearTimers, nextUid, selectedModelId]);

  const handleDeleteConversation = useCallback(
    (id: string) => {
      clearTimers();
      setIsGenerating(false);
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (activeConversationId === id) {
          setActiveConversationId(remaining[0]?.id ?? null);
          if (remaining[0]) {
            setSelectedModelId(remaining[0].selectedModelId);
          }
        }
        return remaining;
      });
    },
    [activeConversationId, clearTimers]
  );

  const handleClearAllConversations = useCallback(() => {
    clearTimers();
    setIsGenerating(false);
    setConversations([]);
    setTelemetry([]);
    setAuditLogs([]);
    setActiveConversationId(null);
  }, [clearTimers]);

  const handleRestoreDefaults = useCallback(() => {
    clearTimers();
    setIsGenerating(false);
    const initialConvs = cloneInitialConversations();
    setConversations(initialConvs);
    setTelemetry(cloneInitialTelemetry());
    setAuditLogs([]);
    setActiveConversationId(initialConvs[0]?.id ?? null);
    setSelectedModelId(initialConvs[0]?.selectedModelId ?? "model-c");
  }, [clearTimers]);

  const stopGeneration = useCallback(() => {
    clearTimers();
    setIsGenerating(false);
    setConversations((prev) =>
      prev.map((conv) => ({
        ...conv,
        messages: conv.messages.map((m) =>
          m.isWaitingFirstToken || m.isStreaming
            ? {
                ...m,
                isWaitingFirstToken: false,
                isStreaming: false,
                content: m.content
                  ? `${m.content}\n\n*(사용자 요청으로 스트리밍이 중단되었습니다.)*`
                  : "*(첫 글자 수신 전 사용자에 의해 요청이 취소되었습니다.)*",
              }
            : m
        ),
      }))
    );
  }, [clearTimers]);

  const dispatchSimulatedMessage = useCallback(
    (rawPrompt: string, overrideMode?: SimulationMode) => {
      const promptText = rawPrompt.trim();
      if (!promptText || isGenerating) return;

      clearTimers();
      const effectiveMode = overrideMode ?? simulationMode;
      const model = getModelById(selectedModelId);

      let targetConvId = activeConversationId;
      const nowFull = formatNowTime();
      const nowShort = formatShortTime();

      const userMsg: ChatMessage = {
        id: nextUid("msg"),
        role: "user",
        content: promptText,
        timestamp: nowFull,
      };

      const assistantMsgId = nextUid("msg");
      const placeholderAssistant: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        modelId: selectedModelId,
        content: "",
        timestamp: nowFull,
        isWaitingFirstToken: true,
        isStreaming: false,
      };

      if (!targetConvId) {
        const createdId = nextUid("conv");
        targetConvId = createdId;
        const freshConv: Conversation = {
          id: createdId,
          title:
            promptText.length > 22
              ? `${promptText.slice(0, 22)}…`
              : promptText,
          summaryTag: "진행 중",
          updatedAt: nowShort,
          selectedModelId,
          messages: [userMsg, placeholderAssistant],
        };
        setConversations((prev) => [freshConv, ...prev]);
        setActiveConversationId(createdId);
      } else {
        const resolvedConvId = targetConvId;
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== resolvedConvId) return c;
            const nextTitle =
              c.messages.length === 0
                ? promptText.length > 22
                  ? `${promptText.slice(0, 22)}…`
                  : promptText
                : c.title;
            return {
              ...c,
              title: nextTitle,
              summaryTag: "응답 생성 중",
              updatedAt: nowShort,
              selectedModelId,
              messages: [...c.messages, userMsg, placeholderAssistant],
            };
          })
        );
      }

      const finalConvId = targetConvId;
      const replyPlan = buildMockReply(
        promptText,
        selectedModelId,
        effectiveMode,
        idCounterRef.current
      );

      setDraft("");
      setIsGenerating(true);

      window.setTimeout(() => {
        feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 30);

      // 1단계: 첫 글자 도달 전 로딩 상태(TTFT 시뮬레이션)
      const simulatedTtftMs =
        replyPlan.kind === "fake_error"
          ? 760
          : Math.max(260, model.typicalTtftMs);

      waitTimerRef.current = window.setTimeout(() => {
        waitTimerRef.current = null;

        if (replyPlan.kind === "fake_error" && replyPlan.fakeError) {
          const errInputTokens = Math.max(240, promptText.length * 14 + 380);
          const errCacheHit = idCounterRef.current % 2 === 0;
          const errCost = computeMockCostCu(
            model,
            errInputTokens,
            0,
            errCacheHit
          );

          setConversations((prev) =>
            prev.map((c) =>
              c.id !== finalConvId
                ? c
                : {
                    ...c,
                    summaryTag: "오류 복구 필요",
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isWaitingFirstToken: false,
                            isStreaming: false,
                            fakeError: replyPlan.fakeError,
                          }
                        : m
                    ),
                  }
            )
          );

          setTelemetry((prev) => [
            ...prev,
            {
              id: nextUid("tel"),
              conversationId: finalConvId,
              sequence: prev.length + 1,
              timestamp: formatNowTime(),
              modelId: selectedModelId,
              inputTokens: errInputTokens,
              outputTokens: 0,
              cacheReused: errCacheHit,
              costCu: errCost,
              ttftMs: simulatedTtftMs,
              outcome: "error",
            },
          ]);

          setIsGenerating(false);
          return;
        }

        // 2단계: 글자 단위(1글자씩) 스트리밍 출력
        const chars = Array.from(replyPlan.text);
        let cursor = 0;

        setConversations((prev) =>
          prev.map((c) =>
            c.id !== finalConvId
              ? c
              : {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isWaitingFirstToken: false,
                          isStreaming: true,
                        }
                      : m
                  ),
                }
          )
        );

        streamIntervalRef.current = window.setInterval(() => {
          cursor += 1;
          const sliced = chars.slice(0, cursor).join("");
          const finished = cursor >= chars.length;

          if (finished && streamIntervalRef.current !== null) {
            window.clearInterval(streamIntervalRef.current);
            streamIntervalRef.current = null;
          }

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== finalConvId) return c;
              return {
                ...c,
                summaryTag: finished
                  ? replyPlan.kind === "tool_restart"
                    ? "도구 승인 대기"
                    : "응답 완료"
                  : "스트리밍 중",
                messages: c.messages.map((m) => {
                  if (m.id !== assistantMsgId) return m;
                  return {
                    ...m,
                    content: sliced,
                    isStreaming: !finished,
                    toolApproval:
                      finished && replyPlan.toolApproval
                        ? {
                            id: nextUid("tool"),
                            ...replyPlan.toolApproval,
                          }
                        : m.toolApproval,
                  };
                }),
              };
            })
          );

          if (cursor % 18 === 0 || finished) {
            feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
          }

          if (finished) {
            const inputTokens = Math.max(310, promptText.length * 16 + 420);
            const outputTokens = Math.max(96, Math.round(chars.length * 1.35));
            const cacheReused = idCounterRef.current % 2 === 1;
            const costCu = computeMockCostCu(
              model,
              inputTokens,
              outputTokens,
              cacheReused
            );

            setTelemetry((prev) => [
              ...prev,
              {
                id: nextUid("tel"),
                conversationId: finalConvId,
                sequence: prev.length + 1,
                timestamp: formatNowTime(),
                modelId: selectedModelId,
                inputTokens,
                outputTokens,
                cacheReused,
                costCu,
                ttftMs: simulatedTtftMs,
                outcome: "ok",
              },
            ]);
            setIsGenerating(false);
          }
        }, 14);
      }, simulatedTtftMs);
    },
    [
      activeConversationId,
      clearTimers,
      isGenerating,
      nextUid,
      selectedModelId,
      simulationMode,
    ]
  );

  const handleRetryFakeError = useCallback(
    (messageId: string, retryPrompt: string) => {
      if (!activeConversationId || isGenerating) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== activeConversationId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId && m.fakeError
                    ? {
                        ...m,
                        fakeError: { ...m.fakeError, retried: true },
                      }
                    : m
                ),
              }
        )
      );
      dispatchSimulatedMessage(retryPrompt, "code_reply");
    },
    [activeConversationId, dispatchSimulatedMessage, isGenerating]
  );

  const handleToolDecision = useCallback(
    (
      conversationId: string,
      messageId: string,
      decision: "approved" | "rejected"
    ) => {
      const decidedAt = formatNowTime();
      const targetConv = conversations.find((c) => c.id === conversationId);
      const targetMsg = targetConv?.messages.find((m) => m.id === messageId);
      const toolApproval = targetMsg?.toolApproval;
      if (!targetConv || !toolApproval || toolApproval.decision !== "pending") {
        return;
      }

      const outcomeText =
        decision === "approved"
          ? `[도구 실행 완료] \`restart_service\` 승인됨 — 가상 대상 \`${toolApproval.serviceId}\`(${toolApproval.graceSeconds}초 드레인) 재기동 시뮬레이션이 정상 완료되었습니다.`
          : `[도구 실행 거절] \`restart_service\` 거절됨 — 가상 대상 \`${toolApproval.serviceId}\`에 대한 재기동 호출이 사용자에 의해 차단되었습니다.`;

      const noticeMsg: ChatMessage = {
        id: nextUid("audit-msg"),
        role: "audit_notice",
        modelId: targetMsg.modelId ?? targetConv.selectedModelId,
        content: outcomeText,
        timestamp: decidedAt,
        auditResult: {
          toolName: "restart_service",
          serviceId: toolApproval.serviceId,
          decision,
        },
      };

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            summaryTag:
              decision === "approved" ? "재기동 승인됨" : "재기동 거절됨",
            updatedAt: formatShortTime(),
            messages: [
              ...c.messages.map((m) =>
                m.id === messageId && m.toolApproval
                  ? {
                      ...m,
                      toolApproval: {
                        ...m.toolApproval,
                        decision,
                        decidedAt,
                      },
                    }
                  : m
              ),
              noticeMsg,
            ],
          };
        })
      );

      const newAuditEntry: AuditLogEntry = {
        id: nextUid("audit"),
        timestamp: decidedAt,
        conversationId,
        conversationTitle: targetConv.title,
        modelId: targetMsg.modelId ?? targetConv.selectedModelId,
        toolName: "restart_service",
        serviceId: toolApproval.serviceId,
        decision,
        note:
          decision === "approved"
            ? `${toolApproval.serviceId} 가상 서비스 안전 재기동 실행 완료`
            : `${toolApproval.serviceId} 가상 서비스 재기동 요청 거절·차단`,
      };

      setAuditLogs((prev) => [newAuditEntry, ...prev]);
      window.setTimeout(() => {
        feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 40);
    },
    [conversations, nextUid]
  );

  const selectedModel = getModelById(selectedModelId);
  const currentConvTelemetryCount = activeConversationId
    ? telemetry.filter((t) => t.conversationId === activeConversationId).length
    : 0;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      <a
        href="#chat-composer-input"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[var(--accent-primary)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--accent-primary-fg)]"
      >
        메시지 입력창으로 바로 이동
      </a>

      {/* 상단 글로벌 헤더 (380px ~ 1440px 반응형) */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 sm:px-4">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(true)}
            aria-expanded={leftDrawerOpen}
            aria-label="대화 목록 패널 열기"
            className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer shrink-0"
          >
            <IconPanelLeft className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">대화</span>
            <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
              ({conversations.length})
            </span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-[var(--fg-primary)] sm:text-base">
                다중 LLM 채팅 콘솔
              </h1>
              <span className="hidden md:inline-flex items-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--fg-secondary)]">
                MOCK-ONLY
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <ThemeSwitcher
            preference={themePref}
            onChange={handleThemeChange}
          />

          <button
            type="button"
            onClick={() => setRightDrawerOpen(true)}
            aria-expanded={rightDrawerOpen}
            aria-label="요청별 측정 및 감사 로그 패널 열기"
            className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <IconActivity className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">측정·감사</span>
            <span className="font-tabular text-[11px] text-[var(--accent-primary)] font-semibold">
              {currentConvTelemetryCount}
              {auditLogs.length > 0 ? `·${auditLogs.length}` : ""}
            </span>
          </button>
        </div>
      </header>

      {/* 본문 3단 레이아웃 */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ConversationSidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={handleSelectConversation}
          onCreateConversation={handleCreateConversation}
          onDeleteConversation={handleDeleteConversation}
          onClearAllConversations={handleClearAllConversations}
          onRestoreDefaults={handleRestoreDefaults}
          mobileOpen={leftDrawerOpen}
          onCloseMobile={() => setLeftDrawerOpen(false)}
        />

        {/* 가운데 채팅 패널 */}
        <main
          id="chat-main"
          aria-label="채팅 영역"
          className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]"
        >
          {/* 현재 세션 상태 표시줄 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:px-5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--fg-primary)] sm:text-sm">
                {activeConversation
                  ? activeConversation.title
                  : "선택된 대화가 없습니다"}
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[var(--fg-secondary)]">
              <span className="font-tabular rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5">
                활성 모델: <strong>{selectedModel.name}</strong> (
                {selectedModel.tierLabel})
              </span>
            </div>
          </div>

          {/* 메시지 피드 */}
          <div
            role="log"
            aria-live="polite"
            aria-label="대화 메시지 목록"
            className="flex-1 overflow-y-auto px-3 py-3 sm:px-6"
          >
            <div className="mx-auto flex w-full max-w-[68ch] flex-col gap-3">
              {!activeConversation ? (
                /* 빈 상태 1: 대화가 하나도 없을 때 */
                <section
                  aria-label="빈 대화 상태"
                  className="my-8 rounded-md border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6 text-center"
                >
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
                    <IconMessage className="h-5 w-5 text-[var(--accent-primary)]" />
                  </div>
                  <h2 className="mt-3 text-base font-bold text-[var(--fg-primary)]">
                    열려 있는 대화가 없습니다
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-secondary)]">
                    새 대화를 만들어 4종의 가상 모델(model-a ~ model-d) 응답을
                    비교하거나, 초기 예시 대화 3개를 다시 불러올 수 있습니다.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleCreateConversation}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      <IconPlus className="h-4 w-4 shrink-0" />
                      <span>새 대화 시작하기</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRestoreDefaults}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <IconRotateCcw className="h-4 w-4 shrink-0" />
                      <span>기본 가짜 대화 3개 복원</span>
                    </button>
                  </div>
                </section>
              ) : activeConversation.messages.length === 0 ? (
                /* 빈 상태 2: 새 대화를 열었지만 아직 메시지가 없을 때 */
                <section
                  aria-label="새 대화 시작 안내"
                  className="my-4 rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--fg-primary)]">
                    <IconSparkles className="h-4 w-4 text-[var(--accent-primary)]" />
                    <span>새 가상 대화 세션이 준비되었습니다</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--fg-secondary)]">
                    아래 입력창에 직접 질문을 입력하거나, 빠른 시나리오 버튼을 눌러
                    글자 단위 스트리밍·도구 승인·가짜 오류 상태를 즉시 검증해
                    보세요.
                  </p>
                  <div className="mt-3.5 grid grid-cols-1 gap-2">
                    {STARTER_PROMPTS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          dispatchSimulatedMessage(item.prompt, item.mode)
                        }
                        className="flex flex-col items-start gap-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3 py-2.5 text-left hover:border-[var(--border-strong)] cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-[var(--fg-primary)]">
                          {item.label}
                        </span>
                        <span className="text-[11px] text-[var(--fg-muted)]">
                          {item.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                activeConversation.messages.map((msg) => {
                  if (msg.role === "user") {
                    return (
                      <article
                        key={msg.id}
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
                    const approved = msg.auditResult.decision === "approved";
                    return (
                      <article
                        key={msg.id}
                        aria-label="도구 실행 감사 결과 메시지"
                        className={`rounded-md px-3.5 py-2.5 text-xs ${
                          approved
                            ? "border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)]"
                            : "border border-double border-[var(--danger-ink)] bg-[var(--danger-soft)]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                          <span className="inline-flex items-center gap-1.5 text-[var(--fg-primary)]">
                            {approved ? (
                              <IconCheckCircle className="h-4 w-4 shrink-0 text-[var(--teal-ink)]" />
                            ) : (
                              <IconXOctagon className="h-4 w-4 shrink-0 text-[var(--danger-ink)]" />
                            )}
                            <span>
                              감사 기록 · {msg.auditResult.toolName} (
                              {approved ? "승인 실행됨" : "거절 차단됨"})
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

                  /* 모델 응답 말풍선 */
                  return (
                    <article
                      key={msg.id}
                      aria-label={`${msg.modelId ?? "모델"} 응답 메시지`}
                      className="mr-auto w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 shadow-2xs"
                    >
                      <header className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fg-primary)]">
                          <IconBot className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                          <span className="font-mono">
                            {msg.modelId ?? selectedModelId}
                          </span>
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

                      {/* 로딩 상태 디자인 */}
                      {msg.isWaitingFirstToken ? (
                        <div
                          role="status"
                          aria-label="첫 글자 생성 대기 중"
                          className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] p-3"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg-primary)]">
                            <IconLoader className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-primary)]" />
                            <span>
                              {msg.modelId} 가상 워커에서 첫 글자(TTFT)를 준비하고
                              있습니다…
                            </span>
                          </div>
                          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-xs bg-[var(--bg-subtle)]">
                            <div className="h-full w-2/3 bg-[var(--accent-primary)] animate-pulse-bar" />
                          </div>
                          <p className="mt-1.5 text-[11px] text-[var(--fg-muted)]">
                            컨텍스트 캐시 대조 및 스트림 슬롯 배정 중
                          </p>
                        </div>
                      ) : null}

                      {/* 본문 및 코드 블록 */}
                      {msg.content ? (
                        <MessageContent
                          content={msg.content}
                          isStreaming={msg.isStreaming}
                        />
                      ) : null}

                      {/* 도구 승인 카드 (restart_service) */}
                      {msg.toolApproval ? (
                        <ToolApprovalCard
                          data={msg.toolApproval}
                          disabled={isGenerating}
                          onDecide={(decision) =>
                            handleToolDecision(
                              activeConversation.id,
                              msg.id,
                              decision
                            )
                          }
                        />
                      ) : null}

                      {/* 오류 상태 (가짜 오류 1종) */}
                      {msg.fakeError ? (
                        <section
                          role="alert"
                          aria-label="가짜 오류 상태 안내"
                          className="mt-2 rounded-md border-2 border-double border-[var(--danger-ink)] bg-[var(--danger-soft)] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--danger-ink)]">
                              <IconAlertTriangle className="h-4 w-4 shrink-0" />
                              <span>오류 발생 · {msg.fakeError.title}</span>
                            </span>
                            <span className="rounded-[3px] border border-[var(--danger-ink)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--danger-ink)]">
                              {msg.fakeError.code}
                            </span>
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-[var(--fg-primary)]">
                            {msg.fakeError.detail}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() =>
                                handleRetryFakeError(
                                  msg.id,
                                  msg.fakeError?.retryPrompt ??
                                    "이전 요청을 다시 실행해 주세요."
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
                            >
                              <IconRotateCcw className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {msg.fakeError.retried
                                  ? "다시 재시도"
                                  : "정상 스트림으로 다시 시도"}
                              </span>
                            </button>
                          </div>
                        </section>
                      ) : null}
                    </article>
                  );
                })
              )}
              <div ref={feedEndRef} />
            </div>
          </div>

          {/* 하단 입력 및 모델 선택 영역 */}
          <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 sm:px-6 sm:py-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                dispatchSimulatedMessage(draft);
              }}
              className="mx-auto flex w-full max-w-[68ch] flex-col gap-2"
            >
              {/* 모델 선택 드롭다운 + 시뮬레이션 모드 선택 */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <label
                    htmlFor="model-selector"
                    className="shrink-0 text-xs font-semibold text-[var(--fg-secondary)]"
                  >
                    모델 선택
                  </label>
                  <select
                    id="model-selector"
                    value={selectedModelId}
                    onChange={(e) =>
                      handleModelChange(e.target.value as ModelId)
                    }
                    className="min-w-0 flex-1 sm:flex-none rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--fg-primary)] cursor-pointer"
                  >
                    {MOCK_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.tierLabel} ({m.inputRateCuPer1k}/
                        {m.outputRateCuPer1k} CU)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <label
                    htmlFor="sim-mode-selector"
                    className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fg-muted)]"
                  >
                    <IconWrench className="h-3 w-3 shrink-0" />
                    <span>응답 유형</span>
                  </label>
                  <select
                    id="sim-mode-selector"
                    value={simulationMode}
                    onChange={(e) =>
                      setSimulationMode(e.target.value as SimulationMode)
                    }
                    className="min-w-0 flex-1 sm:flex-none rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1 text-xs text-[var(--fg-secondary)] cursor-pointer"
                  >
                    {SIMULATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 입력창 및 보내기 버튼 */}
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor="chat-composer-input" className="sr-only">
                    메시지 입력
                  </label>
                  <textarea
                    ref={composerRef}
                    id="chat-composer-input"
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        dispatchSimulatedMessage(draft);
                      }
                    }}
                    placeholder="메시지 입력 (예: 재시작 요청, 오류 시뮬레이션)"
                    className="w-full resize-none rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm leading-snug text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
                  />
                </div>

                {isGenerating ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    aria-label="응답 스트리밍 중단"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border-2 border-[var(--danger-ink)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger-ink)] cursor-pointer"
                  >
                    <IconSquare className="h-3.5 w-3.5 shrink-0" />
                    <span>중단</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={draft.trim().length === 0}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <IconSend className="h-3.5 w-3.5 shrink-0" />
                    <span>보내기</span>
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[var(--fg-muted)]">
                Enter 전송 · Shift+Enter 줄바꿈 · 모든 응답과 측정값은 클라이언트
                가짜 데이터로만 동작합니다.
              </p>
            </form>
          </div>
        </main>

        <TelemetryPanel
          entries={telemetry}
          activeConversationId={activeConversationId}
          auditLogs={auditLogs}
          mobileOpen={rightDrawerOpen}
          onCloseMobile={() => setRightDrawerOpen(false)}
        />
      </div>
    </div>
  );
}
