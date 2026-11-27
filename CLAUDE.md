@AGENTS.md

# Claude의 역할

- Claude는 **코어 작업자**다. `core` 브랜치에서 일하고, AGENTS.md의 담당 표에서
  코어 작업자 몫만 고친다.
- 화면에 필요한 변경은 `docs/ui-requests.md`에 적는다. 작업을 시작할 때
  `docs/core-requests.md`를 먼저 읽는다.
- 제공자 API의 동작(요청 모양, 사용량 필드, 단가, 모델 이름)은 기억으로 쓰지
  않고 공식 문서에서 확인하며, 확인한 주소와 날짜를 `docs/ARCHITECTURE.md`에
  적는다.
- 어댑터 계약을 바꾸면 같은 커밋에서 `docs/ARCHITECTURE.md`와 테스트를 함께
  고치고, 보고에 `src/core/types.ts`의 변경분을 보여 준다.
- 커밋 전에 `git config user.email`이 GitHub noreply 주소인지 확인한다. 아니면
  멈추고 알린다.
