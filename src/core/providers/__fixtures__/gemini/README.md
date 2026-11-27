# Gemini 고정 응답

테스트가 fetch 대역으로 돌려주는 응답이다. 실제 API를 호출해 얻은 것이 아니다.

| 파일 | 출처 |
| --- | --- |
| `thinking-text.sse` | 생각(thinking) 문서의 스트리밍 응답 예시 그대로 |
| `text.sse` | 스트리밍 문서의 이벤트별 예시를 한 응답으로 이은 것 |
| `function-call.sse`, `function-call-restart.sse`, `cached-usage.sse`, `max-tokens.sse`, `stream-error.sse` | 위 문서들의 이벤트 형식에 API 레퍼런스의 사용량·상태 필드를 넣어 만든 것 |
| `error-*.json` | 오류 문서의 응답 형식에 맞춰 만든 것 |

- 스트리밍 이벤트: https://ai.google.dev/gemini-api/docs/streaming
- 생각 스텝과 서명: https://ai.google.dev/gemini-api/docs/thinking
- 함수 호출: https://ai.google.dev/gemini-api/docs/function-calling
- 사용량 필드: https://ai.google.dev/api/interactions-api
- 오류: https://ai.google.dev/gemini-api/docs/api-errors
