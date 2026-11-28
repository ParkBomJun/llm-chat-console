"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getModelById } from "@/core";
import type { ProviderEvent } from "@/core";
import { useChatSession } from "@/hooks/useChatSession";
import { isDemoMode } from "@/hooks/demoMode";
import { useTheme } from "@/hooks/useTheme";
import {
  browserSessionKeyStorage,
  createIndexedDbStore,
  createKeyVaultStore,
} from "@/storage";
import type { SimulationMode } from "@/types/console";
import { ChatComposer } from "./ChatComposer";
import { ConsoleHeader } from "./ConsoleHeader";
import { ConversationSidebar } from "./ConversationSidebar";
import { MessageFeed } from "./MessageFeed";
import { SessionSubheader } from "./SessionSubheader";
import { SettingsPanel } from "./SettingsPanel";
import { SystemPromptBar } from "./SystemPromptBar";
import { TelemetryPanel } from "./TelemetryPanel";

// 대화와 측정 기록을 두는 브라우저 저장소. 처음 읽거나 쓸 때 열린다.
const sessionStore = createIndexedDbStore();
// 키를 기억할 곳. 대화 기록과 다른 데이터베이스다. 데모 빌드에는 두지 않는다.
const keyStores = isDemoMode()
  ? undefined
  : { vault: createKeyVaultStore(), session: browserSessionKeyStorage() };

export function ChatConsole() {
  const [draft, setDraft] = useState("");
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const streamedCharsRef = useRef(0);

  const theme = useTheme();

  // 어댑터 이벤트 구독: 글자가 쌓이는 동안과 응답이 끝났을 때 피드를 따라 내린다.
  const handleProviderEvent = useCallback((event: ProviderEvent) => {
    if (event.type === "text_delta") {
      streamedCharsRef.current += 1;
      if (streamedCharsRef.current % 18 !== 0) return;
    } else if (event.type !== "done") {
      return;
    }
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const session = useChatSession({
    onProviderEvent: handleProviderEvent,
    store: sessionStore,
    keyStores,
  });
  // 저장된 내용을 읽는 동안에는 빈 화면이 잠깐 비치지 않게 본문을 가린다.
  const isRestoring = session.storage.status === "loading";
  const {
    isDemo,
    repositoryUrl,
    conversations,
    activeConversation,
    activeConversationId,
    selectedModelId,
    sendsFakeHistory,
    approvalBlockedProviders,
    availableModels,
    providersWithKey,
    setProviderKey,
    system,
    setSystem,
    telemetry,
    auditLogs,
    isGenerating,
    exportTelemetryCsv,
    storage,
  } = session;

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

  // 초기 진입 및 대화 전환 시 최신 메시지(도구 승인 버튼 등)가 바로 보이도록 하단 정렬
  useEffect(() => {
    if (!activeConversationId) return;
    feedEndRef.current?.scrollIntoView({ block: "end" });
  }, [activeConversationId]);

  const scrollFeedSoon = (delayMs: number) => {
    window.setTimeout(() => {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, delayMs);
  };

  const handleSend = (prompt: string, mode?: SimulationMode) => {
    if (!session.send(prompt, mode)) return;
    streamedCharsRef.current = 0;
    setDraft("");
    scrollFeedSoon(30);
  };

  const handleRetry = (messageId: string, retryPrompt: string) => {
    if (!session.retry(messageId, retryPrompt)) return;
    streamedCharsRef.current = 0;
    setDraft("");
    scrollFeedSoon(30);
  };

  const handleToolDecision = (
    conversationId: string,
    messageId: string,
    decision: "approved" | "rejected",
    callId?: string
  ) => {
    if (session.decideTool(conversationId, messageId, decision, callId)) {
      scrollFeedSoon(40);
    }
  };

  const handleCreateConversation = () => {
    session.createConversation();
    window.setTimeout(() => composerRef.current?.focus(), 40);
  };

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

      <ConsoleHeader
        conversationCount={conversations.length}
        currentConvTelemetryCount={currentConvTelemetryCount}
        auditLogCount={auditLogs.length}
        selectedProvider={selectedModel.provider}
        providersWithKey={providersWithKey}
        isDemo={isDemo}
        repositoryUrl={repositoryUrl}
        leftDrawerOpen={leftDrawerOpen}
        rightDrawerOpen={rightDrawerOpen}
        settingsOpen={settingsOpen}
        onOpenLeftDrawer={() => setLeftDrawerOpen(true)}
        onOpenRightDrawer={() => setRightDrawerOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        themePref={theme.preference}
        onThemeChange={theme.setPreference}
      />

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        providersWithKey={providersWithKey}
        onSetProviderKey={setProviderKey}
        storage={storage}
        isGenerating={isGenerating}
        isDemo={isDemo}
        repositoryUrl={repositoryUrl}
      />

      {/* 본문 3단 레이아웃 */}
      <div
        aria-busy={isRestoring}
        className={`flex min-h-0 flex-1 overflow-hidden${isRestoring ? " invisible" : ""}`}
      >
        <ConversationSidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={session.selectConversation}
          onCreateConversation={handleCreateConversation}
          onDeleteConversation={session.deleteConversation}
          onClearAllConversations={session.clearAll}
          onRestoreDefaults={session.restoreDefaults}
          mobileOpen={leftDrawerOpen}
          onCloseMobile={() => setLeftDrawerOpen(false)}
        />

        {/* 가운데 채팅 패널 */}
        <main
          id="chat-main"
          aria-label="채팅 영역"
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
        >
          <SessionSubheader
            conversationTitle={activeConversation?.title ?? null}
            selectedModel={selectedModel}
          />

          <SystemPromptBar system={system} onSystemChange={setSystem} />

          <MessageFeed
            activeConversation={activeConversation}
            selectedModelId={selectedModelId}
            isGenerating={isGenerating}
            approvalBlockedProviders={approvalBlockedProviders}
            restoreOutcome={storage.restoreOutcome}
            feedEndRef={feedEndRef}
            onOpenSettings={() => setSettingsOpen(true)}
            onCreateConversation={handleCreateConversation}
            onRestoreDefaults={session.restoreDefaults}
            onSendPrompt={handleSend}
            onToolDecision={handleToolDecision}
            onRetry={handleRetry}
          />

          <ChatComposer
            draft={draft}
            onDraftChange={setDraft}
            onSubmit={() => handleSend(draft)}
            onStop={session.stop}
            isGenerating={isGenerating}
            isDemo={isDemo}
            repositoryUrl={repositoryUrl}
            selectedModelId={selectedModelId}
            sendsFakeHistory={sendsFakeHistory}
            messages={activeConversation?.messages}
            availableModels={availableModels}
            providersWithKey={providersWithKey}
            onModelChange={session.changeModel}
            onOpenSettings={() => setSettingsOpen(true)}
            onCreateConversation={handleCreateConversation}
            simulationMode={session.simulationMode}
            onSimulationModeChange={session.setSimulationMode}
            composerRef={composerRef}
          />
        </main>

        <TelemetryPanel
          entries={telemetry}
          activeConversationId={activeConversationId}
          auditLogs={auditLogs}
          mobileOpen={rightDrawerOpen}
          onCloseMobile={() => setRightDrawerOpen(false)}
          onExportCsv={exportTelemetryCsv}
        />
      </div>
    </div>
  );
}
