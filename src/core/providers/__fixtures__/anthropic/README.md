# Anthropic 고정 응답

테스트가 fetch 대역으로 돌려주는 응답이다. 실제 API를 호출해 얻은 것이 아니다.

| 파일 | 출처 |
| --- | --- |
| `text.sse`, `tool-use.sse` | 스트리밍 문서의 응답 예시 그대로 |
| `thinking.sse` | 스트리밍 문서의 응답 예시에, 예시에서 생략된 `usage` 필드만 채운 것 |
| `cache-write.sse`, `cache-read.sse`, `tool-only.sse`, `tool-lookup-only.sse`, `max-tokens.sse`, `stream-error.sse` | 위 예시의 이벤트 형식에 문서의 사용량·오류 필드를 넣어 만든 것 |
| `thinking-tool-use.sse` | 스트리밍 문서의 생각·도구 예시 형식으로, 생각 블록(본문 생략, 서명만)과 가려진 생각 블록 뒤에 도구 호출이 오도록 만든 것 |
| `thinking-tool-restart.sse` | 위 파일에서 도구만 승인이 필요한 `restart_service`로 바꾼 것. 승인 대기 중에 새로 고친 뒤 이어 보내는 테스트에 쓴다 |
| `error-*.json` | 오류 문서의 응답 형식에 맞춰 만든 것 |

- 스트리밍: https://platform.claude.com/docs/en/build-with-claude/streaming
- 캐시 사용량 필드: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- 오류: https://platform.claude.com/docs/en/api/errors
- 생각 블록과 도구 결과: https://platform.claude.com/docs/en/build-with-claude/thinking
