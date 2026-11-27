# Anthropic 고정 응답

테스트가 fetch 대역으로 돌려주는 응답이다. 실제 API를 호출해 얻은 것이 아니다.

| 파일 | 출처 |
| --- | --- |
| `text.sse`, `tool-use.sse` | 스트리밍 문서의 응답 예시 그대로 |
| `thinking.sse` | 스트리밍 문서의 응답 예시에, 예시에서 생략된 `usage` 필드만 채운 것 |
| `cache-write.sse`, `cache-read.sse`, `tool-only.sse`, `max-tokens.sse`, `stream-error.sse` | 위 예시의 이벤트 형식에 문서의 사용량·오류 필드를 넣어 만든 것 |
| `error-*.json` | 오류 문서의 응답 형식에 맞춰 만든 것 |

- 스트리밍: https://platform.claude.com/docs/en/build-with-claude/streaming
- 캐시 사용량 필드: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- 오류: https://platform.claude.com/docs/en/api/errors
