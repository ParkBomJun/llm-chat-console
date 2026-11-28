# 작업 절차 (사람용)

두 작업자가 각자의 클론에서 일하고, 사람이 그 사이를 잇는다. 작업자가 따르는
규칙은 [AGENTS.md](../AGENTS.md)에 있다. 이 문서는 사람이 무엇을 언제 실행하는지를
적는다.

## 두 클론

| 클론 | 작업자 | 브랜치 | 셸 |
| --- | --- | --- | --- |
| WSL 클론 | Claude (코어 작업자) | `core` | WSL의 bash |
| Windows 클론 | Antigravity (화면 작업자) | `ui` | PowerShell |

- 두 클론은 같은 GitHub 저장소(`origin`)를 본다. 서로를 직접 보지 않으므로,
  **한쪽에서 올리지(push) 않은 커밋은 다른 쪽에서 보이지 않는다.**
- 클론의 실제 폴더 경로는 이 문서에 적지 않는다(개인 정보 규칙).
- 한 클론에서는 한 브랜치만 쓴다. WSL 클론에서 `ui`로, Windows 클론에서
  `core`로 옮기지 않는다.

## 처음 한 번: 클론마다 설정

Node.js는 22.15 이상(22.x), 24.x, 또는 26 이상이어야 한다(`package.json`의 `engines`). 테스트 환경인 jsdom 31(에 든 undici)이 Node 22.15에서 생긴 `zlib`의 zstd 기능(`createZstdDecompress`)을 써서, 22.12 같은 이전 버전에서는 화면·훅 테스트가 오류를 낼 수 있다.

```
npm install
npm run setup
```

`npm run setup`은 차단 장치(`.githooks/`)를 켠다. 클론마다 한 번씩 해야 한다.
그다음, 커밋에 들어가면 안 되는 개인 문자열(실명, PC 사용자 이름, 개인 이메일,
로컬 경로)을 `.git/info/forbidden-patterns` 파일에 한 줄에 하나씩 적는다.

- 적은 그대로의 문자열을 대소문자 구분 없이 찾는다. 정규식이 아니다.
- 빈 줄과 `#`으로 시작하는 줄은 건너뛴다.
- 이 파일은 `.git` 안에 있어 커밋되지 않는다. 클론마다 따로 만든다.
- Windows 메모장으로 만들어도 된다. 맨 앞의 BOM, CRLF 줄 끝, 항목 앞뒤의 공백은
  걸러 낸다. 인코딩은 UTF-8로 저장한다. UTF-16("유니코드")으로 저장하면 검사할 수
  없어 커밋이 거부된다.

마지막으로 `npm run doctor`를 실행해 모든 항목이 "정상"인지 확인한다. 목록의
항목이 실제로 걸리는지도 여기서 확인된다("N개 중 N개 동작").

## 한 바퀴

1. **sync**: 일을 시키기 전에 그 클론에서 `npm run sync`를 실행한다. 상대
   브랜치의 최신 작업이 병합되고 의존성이 맞춰진다.
2. **지시**: 작업자에게 할 일을 준다. 규칙은 AGENTS.md에 있으므로 다시 붙이지
   않아도 된다.
3. **검토**: 작업자의 보고(검사 결과, 바뀐 파일, 요청과 다르게 정한 것,
   확인하지 못한 것)를 읽고 필요하면 브라우저에서 확인한다.
4. **ship**: 받아들일 작업이면 그 클론에서 `npm run ship`을 실행한다. lint,
   test, build가 모두 통과하면 올라간다. **여기까지 해야 상대 클론이 받을 수
   있다.**

어디까지 올라갔는지 헷갈리면 두 클론에서 각각 `npm run where`를 실행한다.

## 명령

| 명령 | 하는 일 | 멈추는 경우 |
| --- | --- | --- |
| `npm run sync` | `git fetch origin`, 상대 브랜치(`core`면 `origin/ui`, `ui`면 `origin/core`) 병합, `npm install` | 커밋하지 않은 변경이 있을 때, 충돌이 났을 때, 상대 브랜치가 원격에 없을 때 |
| `npm run ship` | lint, test, build를 차례로 실행하고 모두 통과하면 현재 브랜치를 push | 커밋하지 않은 변경이 있을 때, 검사가 하나라도 실패했을 때 |
| `npm run where` | 현재 브랜치, 작업 폴더 상태, `core`와 `ui`의 로컬·원격 커밋, 올리지 않은 커밋 | 멈추지 않는다 |
| `npm run setup` | 차단 장치를 켜고 개인 금지 목록 만드는 법을 안내 | 멈추지 않는다 |
| `npm run doctor` | hooks 경로, 훅 파일의 줄 끝, 작성자 이메일, 개인 금지 목록(유효한 줄 수, 항목이 실제로 걸리는지)을 표로 점검. 목록의 내용은 출력하지 않는다 | 멈추지 않는다. 문제가 있으면 종료 코드가 1이다 |

- 멈출 때는 이유와 다음에 할 일을 함께 보여 준다.
- `npm test`는 제품 테스트를 먼저 돌리고, 끝난 뒤 작업 흐름 테스트
  (`scripts/workflow`)를 따로 돌린다. 뒤쪽은 임시 git 저장소를 만들어 보므로
  Windows에서 1~2분 걸릴 수 있다. 따로 돌리려면 `npm run test:product`,
  `npm run test:workflow`를 쓴다.
- `npm run build:demo`는 공개 사이트에 올릴 mock 전용 빌드를 `out/`에 만들고,
  결과물에 제공자 API 주소나 SDK가 들어 있지 않은지 검사한다. 환경 변수는
  명령이 스스로 켜므로 PowerShell과 WSL에서 같은 명령으로 돈다.
- `npm run where`는 **그 클론에 있는 커밋만** 안다. 상대 클론에만 있고 올리지
  않은 커밋은 보이지 않으니 양쪽에서 실행한다.
- `npm run sync`가 충돌로 멈추면 충돌한 파일을 정리해 `git add`, `git commit`
  하거나 `git merge --abort`로 되돌린다. 정리한 뒤 `npm install`을 한 번 실행한다.

## 차단 장치

| 시점 | 막는 것 |
| --- | --- |
| 커밋 | 작성자 이메일이 GitHub noreply 주소가 아닌 커밋 |
| 커밋 | 추가되는 줄에 API 키 형태의 문자열이 있는 커밋 |
| 커밋 | 개인 금지 목록의 문자열이 추가되는 줄, 파일 이름, 커밋 메시지에 있는 커밋 |
| push | `npm run ship`을 거치지 않은 push |

- 걸리면 파일 이름과 줄 번호만 보여 준다. 걸린 문자열은 출력하지 않는다.
- 이미 커밋된 내용은 검사하지 않는다. 새로 추가되는 줄만 본다.
- 실수를 막는 장치이지 보안 경계가 아니다. `--no-verify`로 건너뛸 수 있으므로
  건너뛰지 않는 것이 규칙이다.

## main

- `main`에는 작업자가 직접 커밋하거나 병합하지 않는다.
- 사람이 정한 시점에만 `core`를 `main`에 병합한다. 그 전에 `core`에서
  `npm run sync`로 `ui`의 작업을 받아 두고, 브라우저에서 확인을 마친다.
- 병합은 사람이 한다: `main`으로 옮겨 `git merge core` 한 뒤 `npm run ship`.

## Windows에서 알아 둘 것

- git이 **"Deletion of directory ... failed. Should I try again? (y/n)"**처럼
  파일이나 폴더 삭제를 다시 시도할지 물으면 **n**을 누른다. 다른 프로그램(개발
  서버, 편집기, 탐색기)이 그 폴더를 잡고 있을 때 나오는 질문이며, y를 누르면
  같은 질문이 되풀이된다. n을 눌러도 병합이나 전환은 끝나고, 빈 폴더만 남는다.
  남은 폴더는 잡고 있던 프로그램을 닫은 뒤 지우면 된다.
- `npm run sync`나 `npm run ship`을 실행하기 전에 개발 서버(`npm run dev`)를
  끄면 이 질문이 거의 나오지 않는다.
- 차단 장치는 Git for Windows에 든 sh로 돈다. 따로 설치할 것은 없다.
- 테스트의 고정 응답(`src/core/providers/__fixtures__/`)은 `.gitattributes`로
  줄 끝을 LF로 고정했다. 이미 CRLF로 받아 둔 파일은 다시 받기 전까지 그대로
  남지만, 테스트 도구가 읽을 때 LF로 맞추므로 그대로 두어도 테스트는 같다.

## 규칙 파일이 읽히는 곳

| 작업자 | 읽는 파일 | 근거 |
| --- | --- | --- |
| Antigravity | 작업 폴더의 `AGENTS.md`(항상 적용). `GEMINI.md`와 `.agents/rules/*.md`도 읽지만 이 저장소는 쓰지 않는다 | https://antigravity.google/docs/rules (2026-11-28 확인) |
| Claude Code | `CLAUDE.md`. 첫 줄의 `@AGENTS.md`로 공통 규칙을 불러온다 | https://code.claude.com/docs/en/memory (2026-11-28 확인) |

- Antigravity는 규칙 파일 하나를 24KB까지만 읽는다. `AGENTS.md`는 그보다 훨씬
  작게 유지한다.
- `AGENTS.md` 맨 위의 `nextjs-agent-rules` 구간은 `next dev`가 관리한다. 손대지
  않는다.
