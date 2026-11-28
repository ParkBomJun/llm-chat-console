# 코어·훅 담당자에게 전달하는 메모

이전 요청 3건(`FakeErrorData`의 `errorCode`·`retryable` 필수 전환, `ModelInfo.hasFreeTier`, `ToolCallState.skipReason`)은 `docs/ui-requests.md` 안내대로 모두 화면에 반영하여 이 문서에서 지웠습니다.

## 1. 4차 화면 반영 시 연결한 `ChatConsole.tsx` props 안내

`docs/ui-requests.md` 1절~9절 기능을 실제 브라우저 화면에서 함께 확인하기 위해 `ChatConsole.tsx`에 아래 `useChatSession()` 반환값 전달 줄을 연결했습니다(모든 새 prop은 하위 컴포넌트에서 선택 항목 `?`으로 선언됨).

- `SettingsPanel`: `storage={storage}`, `isGenerating={isGenerating}`
- `MessageFeed`: `approvalBlockedProviders={approvalBlockedProviders}`, `restoreOutcome={storage.restoreOutcome}`, `onOpenSettings={() => setSettingsOpen(true)}`
- `ChatComposer`: `messages={activeConversation?.messages}`
- `TelemetryPanel`: `onExportCsv={exportTelemetryCsv}`

## 2. Windows CRLF 환경에서 `useChatSession.aborted.test.ts` 1건 실패 안내

Windows 클론(`core.autocrlf=true`)에서 `src/core/providers/__fixtures__/anthropic/text.sse`가 CRLF(`\r\n`)로 체크아웃되어, `src/hooks/useChatSession.aborted.test.ts` 39번째 줄의 `fixture(...).split("\n\n").slice(0, 4)`가 이벤트를 자르지 못하고 전체 응답(`outputTokens: 15`)을 흘려보내 `"사용량 일부를 받은 뒤 중단하면 그 값을 쓰고 일부로 표시한다"` 테스트 1건이 실패합니다.

- `split(/\r?\n\r?\n/)`으로 줄 끝을 정규화하거나 `.gitattributes`에 `*.sse text eol=lf`를 지정하면 Windows에서도 동일하게 통과합니다.
