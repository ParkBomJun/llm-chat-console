<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 이 저장소에서 일하는 규칙

두 작업자가 서로 다른 클론과 브랜치에서 일한다. 이 파일은 두 작업자가 함께
따르는 규칙이다. 사람용 절차는 [docs/WORKFLOW.md](docs/WORKFLOW.md), 구조와
계약은 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), 보안 점검은
[docs/SECURITY.md](docs/SECURITY.md), 배포는 [docs/DEPLOY.md](docs/DEPLOY.md)에
있다.

## 담당

| 경로 | 내용 | 담당 | 브랜치 |
| --- | --- | --- | --- |
| `src/core/**` | 어댑터 계약, 모델과 단가, 도구, 제공자 어댑터 | 코어 작업자 | `core` |
| `src/hooks/**` | core의 이벤트를 React 상태로 옮기는 훅 | 코어 작업자 | `core` |
| `src/storage/**` | 대화와 측정 기록의 저장 계층, API 키 보관함 | 코어 작업자 | `core` |
| `src/types/**`, `src/mock/**` | 화면 상태 타입, 초기 예시 데이터 | 코어 작업자 | `core` |
| `src/components/ChatConsole.tsx` | 훅과 화면 컴포넌트를 잇는 최상위 컴포넌트 | 코어 작업자 (연결하는 줄은 아래 예외) | `core` |
| `scripts/**`, `.githooks/**` | 수동 점검, 작업 흐름 명령, 데모 빌드와 검사, 차단 장치 | 코어 작업자 | `core` |
| `next.config.ts` | 빌드 설정(데모 빌드의 정적 내보내기와 모듈 바꿔 끼우기) | 코어 작업자 | `core` |
| `package.json`, `package-lock.json` | 의존성과 실행 명령(개발 서버 포트 포함) | 코어 작업자 | `core` |
| `staticwebapp.config.json`, `.github/**` | 배포할 때의 응답 헤더, 배포 워크플로 | 코어 작업자 | `core` |
| `README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/**` (아래 예외 제외) | 문서와 규칙 | 코어 작업자 | `core` |
| 나머지 `src/components/**` | 화면 컴포넌트와 그 테스트 | 화면 작업자 | `ui` |
| `src/app/**` | 라우트, 레이아웃, 전역 스타일 | 화면 작업자 | `ui` |
| `public/**` | 화면이 쓰는 정적 파일(아이콘, 그림). 넣은 그대로 공개 사이트에 올라간다 | 화면 작업자 | `ui` |
| `docs/core-requests.md`, `docs/screens/**` | 화면 작업자의 요청과 화면 캡처 | 화면 작업자 | `ui` |

- 어댑터 계약(`src/core/types.ts`)은 코어 작업자만 고친다.
- **`ChatConsole.tsx`의 연결하는 줄은 화면 작업자도 고칠 수 있다.** 새 화면
  컴포넌트를 끼우고 훅이 이미 돌려주는 값을 넘기는 데 필요한 줄에 한한다.
  - 고칠 수 있는 것: 화면 컴포넌트의 `import`, JSX에 컴포넌트를 넣거나 빼는
    줄, `useChatSession()` 등 훅이 돌려준 값과 함수를 구조 분해로 꺼내는 줄,
    그 값을 prop으로 넘기는 줄.
  - 고칠 수 없는 것: 그 밖의 모든 로직. 훅 호출과 그 인자, 상태(`useState`,
    `useRef`), 효과(`useEffect`), 이벤트 처리 함수의 내용, 저장소 연결, 값을
    가공하거나 조건을 바꾸는 코드는 코어 작업자만 고친다. 훅이 돌려주지 않는
    값이 필요하면 만들지 않고 `docs/core-requests.md`에 요청한다.
  - 고쳤으면 **고친 줄을 보고의 "바뀐 파일"과 `docs/core-requests.md`에 모두
    적는다**(어느 컴포넌트를 끼웠고 어떤 값을 넘겼는지). 코어 작업자는 다음
    작업을 시작할 때 그 줄을 확인한다.
  - 어느 쪽인지 애매하면 고치지 않고 요청 문서에 적는다.
- 표에 없는 새 폴더나 설정 파일(`package.json` 등)이 필요하면 만들기 전에 보고에
  적고, 이 표를 함께 고친다.

## 하지 않는 것

1. **실제 API 호출.** 테스트와 확인은 고정 응답과 mock으로 한다. 실제 키로 하는
   확인은 사람이 한다.
2. **키 요구와 저장.** 사람에게 API 키를 달라고 하지 않는다. 키를 코드, 문서,
   테스트 출력, 로그, 오류 메시지, 커밋, 브라우저 저장소 어디에도 넣지 않는다.
   제품에서 키는 메모리(React 상태)에만 있다.
3. **개인 정보.** 실명, PC 사용자 이름, 개인 이메일, 로컬 경로를 코드, 문서,
   커밋에 넣지 않는다. 커밋 작성자는 저장소에 설정된 GitHub noreply 주소를
   그대로 쓴다.
4. **담당 밖 파일 수정.** 상대 담당 파일은 고치지 않고 요청 문서에 적는다.
   병합으로 들어온 변경과, 위 "담당"에 적은 `ChatConsole.tsx`의 연결하는 줄은
   예외다.
5. **push.** 작업자는 커밋까지만 한다. `git push`, `npm run ship`,
   `npm run sync`는 사람이 실행한다(`npm run where`와 `npm run doctor`는 읽기만
   하므로 작업자도 실행할 수 있다). 차단 장치(`.githooks/`)를 끄거나
   `--no-verify`로 건너뛰지 않는다. **한 번 걸리면 아무것도 고치지 않고 멈춘다.**
   문장을 바꾸거나 걸린 줄을 지워 다시 커밋하지 않는다. 변경은 그대로 두고,
   장치가 알려 준 위치(파일과 줄, 목록의 줄 번호)를 그대로 보고한다.

## 요청 문서

상대 담당에 필요한 변경은 직접 고치지 않고 문서로 남긴다.

| 문서 | 쓰는 쪽 | 읽고 처리하는 쪽 |
| --- | --- | --- |
| `docs/ui-requests.md` | 코어 작업자 | 화면 작업자 |
| `docs/core-requests.md` | 화면 작업자 | 코어 작업자 |

- 요청 하나에 절 하나를 쓴다. 무엇이 필요한지, 왜 필요한지, 쓸 수 있는 필드나
  함수 이름을 적는다.
- 작업을 시작할 때 자기 앞으로 온 요청 문서를 먼저 읽는다.
- 처리한 쪽은 **자기 문서**에 결과를 적는다(어떤 필드로 처리했는지, 못 했으면
  이유). 상대의 요청 문서는 고치지 않는다.

## 코드

- 소스 파일 하나는 300줄을 넘기지 않는다. 넘으면 나눈다.
- `src/core/**`와 `src/storage/**`는 React, Next, DOM 전용 코드, 화면 컴포넌트를
  가져오지 않는다. 화면 쪽은 core를 `@/core`로만 가져온다.
- 줄 끝은 LF다(`.gitattributes`). 테스트에서 저장소의 파일 내용을 읽을 때는
  `readFileSync`를 직접 쓰지 않고 줄 끝을 맞추는 도구를 쓴다: `src`에서는
  `@/core/providers/anthropic.testkit`의 `readTextFile`, `scripts`에서는
  `scripts/workflow/testkit.mjs`의 `readText`. `npm run doctor`가 "추적 파일의
  줄 끝"을 문제로 알리면 작업 폴더를 깨끗이 한 뒤 `npm run eol`을 실행한다.
- Next.js 코드를 쓰기 전에는 이 파일 맨 위 구간의 안내를 따른다.
- 끝내기 전에 `npm run lint`, `npm test`, `npm run build`, `npm run build:demo`를
  모두 돌린다. 데모 빌드는 공개 사이트에 올리는 mock 전용 빌드다. 화면 문구에
  제공자 API 주소(`api.anthropic.com` 등)를 글자로 적으면 이 빌드의 검사에
  걸린다.

## 보고 형식

작업을 마치면 아래 네 가지를 이 순서로 보고하고 멈춘다.

1. **검사 결과**: lint, test, build, build:demo 각각의 통과 여부. 실패가 있으면
   출력과 함께.
2. **바뀐 파일**: 새로 만든 것과 고친 것. 담당 밖 파일을 건드렸으면 따로 밝힌다.
3. **요청과 다르게 정한 것**: 지시와 다르게 했거나 지시에 없어 스스로 정한 것과
   그 이유.
4. **확인하지 못한 것**: 실제 API가 필요한 것, 다른 환경(Windows 등)에서만 볼 수
   있는 것, 돌려 보지 못한 것.
