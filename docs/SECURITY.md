# 보안 점검

공개 사이트에 올리는 **데모 빌드**(`npm run build:demo`, mock 전용 정적 사이트)를
기준으로 2026-11-28에 점검한 결과다. 로컬 빌드(자기 컴퓨터에서 자기 키를 넣어
쓰는 경우)의 위험은 [README](../README.md)의 "키 취급 방식"과 "알려진 한계"에
있다.

## 요약

| 항목 | 결과 |
| --- | --- |
| 화면에 그려지는 내용이 스크립트나 HTML로 실행되는 경로 | 찾지 못했다 |
| 외부로 나가는 요청 | 없다 |
| `npm audit` | 취약점 0건 |
| 깨졌거나 누가 바꿔 놓은 저장 내용 | 화면이 뜨고 실행되는 것이 없다 |
| 응답 헤더 | `staticwebapp.config.json`. 그 헤더로 띄웠을 때 정책 위반 0건 |
| 커밋 기록, 화면 캡처, 고정 응답의 개인 정보와 키 형태 | 걸린 것이 없다 |

## 1. 화면에 그려지는 내용

모델 응답, 도구 입력과 결과, 대화 제목, 오류 문구, 감사 로그, 불러온 저장
내용이 화면에 닿는 경로를 코드와 브라우저에서 봤다.

- **코드**: `src/components/**`와 `src/app/**`에 HTML을 문자열로 넣는 코드
  (`dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `eval`,
  `new Function`, `srcDoc`)가 한 곳뿐이다. `src/app/layout.tsx`의 테마 초기화
  스크립트이며, 내용이 고정된 문자열이고 사용자나 모델의 값이 들어가지 않는다.
- **응답 본문**: `MessageContent.tsx`가 코드 블록, 굵은 글씨, 인라인 코드만
  직접 나눠 React 요소로 만든다. 마크다운 라이브러리를 쓰지 않고, 링크와
  이미지를 만들지 않는다. 그래서 `[글자](javascript:...)`나 `![](주소)`는
  글자 그대로 보인다.
- **주소가 들어가는 속성**: 값에서 만든 `href`나 `src`가 없다. 유일한 링크는
  고정된 `#chat-composer-input`이다.
- **내려받기**: CSV는 `Blob`으로 만들어 내려받는다. 수식으로 읽힐 수 있는 셀은
  앞에 작은따옴표를 붙인다(`src/core/telemetryCsv.ts`).
- **브라우저 확인**: 저장된 대화의 제목, 메시지, 도구 호출의 이름과 입력
  (중첩 객체 포함), 도구 결과, 오류 카드, 감사 로그, 측정 행, 시스템 프롬프트에
  `<img onerror>`, `<script>`, `<svg onload>`, `javascript:` 링크, `<iframe
  srcdoc>`, 마크다운 링크와 이미지를 넣고 다시 열었다. 모두 글자로 보였고,
  실행된 스크립트가 없었으며, DOM에 주입된 태그, `javascript:` 링크, 이벤트
  속성이 없었다.

**남는 주의**: 지금 안전한 것은 화면이 값을 글자로만 그리기 때문이다. 링크나
이미지를 그리는 마크다운 처리를 더하면 달라진다. 그때 지킬 것을
`docs/ui-requests.md`에 적었다. 응답 헤더의 정책이 두 번째 방어선이다.

## 2. 외부로 나가는 요청

- **결과물**: `out/`의 HTML에 다른 사이트를 가리키는 `src`, `href`가 없다.
  글꼴(IBM Plex Sans KR, IBM Plex Mono)은 빌드할 때 내려받아 결과물에 들어간다
  (`_next/static/media/*.woff2`). 분석 도구, 외부 이미지, 다른 사이트로의 미리
  가져오기가 없다. JS에 남은 `https://` 글자는 React와 Next.js의 오류 안내
  주소와 SVG 이름공간뿐이며, 요청으로 나가지 않는다.
- **제공자**: 결과물에 제공자 API 주소와 SDK가 없다. `npm run build:demo`가 빌드
  뒤에 검사하고, 있으면 실패한다(`scripts/demo/check-bundle.mjs`).
- **브라우저의 네트워크 기록**: 첫 화면, 대화 보내기, 도구 승인, CSV 내려받기,
  새로 고침, 없는 주소 열기를 하는 동안 나간 요청 173건이 모두 같은 출처였다
  (HTML, JS, CSS, 글꼴).
- 응답 헤더의 `connect-src 'self'`가 이를 강제한다. 코드가 바뀌어 다른 곳으로
  요청하려 해도 브라우저가 막는다.

## 3. 의존성

`npm audit` 결과 취약점 0건(2026-11-28, info·low·moderate·high·critical 모두
0). 조치할 것이 없었다.

- 실행 시 의존성은 `next`, `react`, `react-dom`, `lucide-react`와 두 제공자
  SDK다. SDK는 데모 번들에 들어가지 않는다.
- 배포 전에 `npm audit`를 다시 돌린다. 결과는 날짜에 따라 달라진다.

## 4. 깨졌거나 누가 바꿔 놓은 저장 내용

저장소(IndexedDB)는 같은 출처의 스크립트와 브라우저 개발자 도구로 바꿀 수 있다.

- **모양이 맞지 않으면 읽지 않는다.** 불러올 때 모든 값의 모양을 검사한다
  (`src/storage/validate.ts`). 하나라도 맞지 않거나 버전이 다르면 전체를 읽지
  않고 빈 상태로 시작하며, 던지지 않는다. 브라우저에서 측정 기록과 감사 로그를
  엉뚱한 값으로 바꾼 뒤 다시 열어, 화면이 뜨고 메시지를 보낼 수 있는 것을
  확인했다.
- **모양은 맞고 내용이 적대적이면 글자로 보인다.** 1절의 확인이 이 경우다.
  모르는 모델 id는 기본 모델로, 터무니없는 숫자(음수, 10의 15제곱)는 그대로
  숫자로 그려지며 화면이 죽지 않았다.
- **저장 내용으로 할 수 있는 일의 범위**: 데모에는 키가 없고 외부로 나가는
  요청이 없어, 저장 내용을 바꿔도 밖으로 보낼 수 있는 것이 없다. 도구는 고정된
  가짜 결과만 돌려주므로 "승인된 호출"을 꾸며 넣어도 실행되는 것이 없다.
- 로컬 빌드에서는 저장된 대화가 다음 요청에 실려 제공자에게 간다. 저장 내용을
  바꿀 수 있는 사람은 그 브라우저 프로필을 쓰는 사람이다.

## 5. 응답 헤더

저장소 루트의 `staticwebapp.config.json`이 틀이다. `npm run build:demo`가 결과물의
HTML에 든 인라인 스크립트와 스타일의 해시를 계산해 채운 설정을
`out/staticwebapp.config.json`에 쓴다(`scripts/demo/headers.mjs`). 인라인
스크립트의 내용은 빌드마다 달라져서 해시를 빌드할 때 만든다.

| 헤더 | 값 | 목적 |
| --- | --- | --- |
| `Content-Security-Policy` | 아래 표 | 스크립트와 연결의 출처 제한 |
| `X-Frame-Options` | `DENY` | 다른 사이트에 끼워 넣기 금지(오래된 브라우저용) |
| `X-Content-Type-Options` | `nosniff` | 응답 형식 추측 금지 |
| `Referrer-Policy` | `no-referrer` | 다른 곳으로 주소를 넘기지 않음 |
| `Permissions-Policy` | 카메라, 마이크, 위치 등 모두 끔 | 쓰지 않는 기능 차단 |
| `Cross-Origin-Opener-Policy` | `same-origin` | 다른 사이트의 창과 분리 |
| `Cross-Origin-Resource-Policy` | `same-origin` | 다른 사이트가 이 파일을 끌어 쓰지 못하게 함 |
| `Strict-Transport-Security` | `max-age=31536000` | HTTPS만 쓰게 함 |
| `X-Permitted-Cross-Domain-Policies` | `none` | 오래된 플러그인의 정책 파일 금지 |

콘텐츠 보안 정책:

| 지시문 | 값 | 설명 |
| --- | --- | --- |
| `default-src` | `'none'` | 아래에 적지 않은 것은 모두 막는다 |
| `script-src` | `'self'`와 인라인 스크립트의 해시 | `'unsafe-inline'`, `'unsafe-eval'` 없음 |
| `style-src` | `'self'`와 인라인 스타일의 해시 | 아래 참고 |
| `connect-src` | `'self'` | 다른 곳으로 요청할 수 없다 |
| `img-src` | `'self' data:` | |
| `font-src` | `'self'` | |
| `frame-ancestors` | `'none'` | 다른 사이트에 끼워 넣을 수 없다 |
| `base-uri`, `form-action`, `object-src` | `'none'` | |
| `upgrade-insecure-requests` | | |

- **인라인 스크립트**는 해시로만 허용한다. 지금은 테마 초기화 스크립트와 Next.js가
  넣는 것(청크 목록, 페이지 데이터)이다.
- **인라인 스타일**은 지금 없다. 화면이 자체 404 페이지(`src/app/not-found.tsx`)를
  만들기 전에는 Next.js의 기본 404 페이지가 `style` 속성을 써서 `'unsafe-hashes'`
  예외가 들어갔지만, 지금 빌드의 정책은 `style-src 'self'`다. 인라인 스타일이
  다시 생기면 빌드가 해시를 계산해 넣는다(태그는 해시, 속성은 `'unsafe-hashes'`와
  해시). `'unsafe-inline'`은 어느 경우에도 넣지 않는다.
- `Strict-Transport-Security`에 `includeSubDomains`와 `preload`는 넣지 않았다.
  사용자 지정 도메인의 다른 하위 도메인까지 묶게 되므로, 넣을지는 도메인을 가진
  사람이 정한다.
- 빌드 뒤 검사(`checkHeadersConfig`)가 설정이 결과물에 있는지, 자리 표시가 모두
  채워졌는지, `script-src`에 느슨한 값이 없는지, 결과물의 인라인 스크립트가 모두
  해시로 허용돼 있는지 본다.

**확인**: `npm run serve:demo`(`scripts/demo/serve.mjs`)가 `out/`을 이 헤더로
띄운다. 헤드리스 Chromium으로 위 1, 2, 4절의 동작을 하는 동안 정책 위반 이벤트
(`securitypolicyviolation`)가 0건이었고, 콘솔 오류는 일부러 연 없는 주소의 404
한 건뿐이었다. CSV 내려받기와 테마 초기화도 막히지 않았다.

설정 형식은 [Azure Static Web Apps 설정 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/configuration)
에서 확인했다(2026-11-28). `globalHeaders`는 모든 응답에 붙고, 빌드 단계가 있으면
설정 파일이 결과물 폴더의 루트에 있어야 하며, 파일은 20KB를 넘을 수 없다.

## 6. 공개 전 점검

`npm run audit:history`(`scripts/audit/scan-history.mjs`)가 모든 브랜치와 태그의
커밋과, 그 안의 모든 파일 내용(지워진 파일과 예전 판 포함)을 훑는다.

| 찾는 것 | 방법 |
| --- | --- |
| API 키 형태 | 차단 장치와 같은 정규식 |
| 사람의 이메일 주소 | 예시 도메인과 noreply 주소는 제외 |
| 홈 폴더 경로 | `/home/…`, `/Users/…`, `C:\Users\…` 뒤에 이름이 오는 모양 |
| 개인 금지 목록의 문자열 | 그 클론의 `.git/info/forbidden-patterns` |
| 커밋 작성자·커미터 이메일 | GitHub noreply나 예약 도메인이 아니면 알림 |
| 그림의 메타데이터 | 아래 "그림 파일" 참고 |

**그림 파일**(PNG, JPEG, GIF, WebP, ICO)은 압축된 화소 데이터를 글자 패턴으로
검사하지 않는다. 화소 데이터에는 아무 바이트나 나올 수 있어서, 우연히 이메일
같은 모양이 걸린다(화면 5차의 캡처 한 장에서 실제로 그랬다). 대신 메타데이터가
들어갈 수 있는 부분만 본다.

| 형식 | 보는 부분 |
| --- | --- |
| PNG | `tEXt`, `zTXt`, `iTXt`(압축된 것은 풀어서), `eXIf` 조각 |
| JPEG | EXIF·XMP(APP1), IPTC(APP13), 주석(COM). 화소 데이터가 시작되면 멈춘다 |
| GIF | 주석 확장, XMP 확장 |
| WebP | `EXIF`, `XMP ` 조각 |
| ICO | 안에 든 PNG의 위 조각 |

- 그런 부분이 있으면 내용과 상관없이 종류를 알린다("그림에 메타데이터(PNG
  tEXt)가 들어 있음"). 캡처 도구가 넣는 프로그램 이름이나 시각도 공개 전에
  알아야 하기 때문이다.
- 그 안의 글자는 위 표의 기준(키 형태, 이메일, 홈 폴더 경로, 금지 목록)으로
  검사하고, 걸리면 어느 부분인지 함께 알린다.
- 그림이 아닌 이진 파일은 전처럼 전체를 글자로 읽어 검사한다.

2026-11-28의 결과: 커밋 31개, 파일 내용 534개(그림 32개)에서 걸린 것이 없다.

- 첫 커밋 하나는 작성자 이메일이 GitHub noreply가 아니라 예약 도메인
  (`.invalid`)의 자리 표시 주소다. 실제 주소가 아니라서 걸리지 않게 했다.
- 화면 캡처(`docs/screens/`)에는 메타데이터 부분이 없다. **그림에 찍힌
  내용은 검사기가 읽지 못한다.** 두 장을 직접 열어 봤고, 예시 데이터가 든 콘솔
  화면만 찍혀 있었다. 나머지는 올리기 전에 한 번 훑어보는 것이 좋다.
- 고정 응답(`src/core/providers/__fixtures__/`)은 위 검사에 포함된다. 키는 가짜
  값(`test-key-not-a-real-credential` 등)만 쓴다.
- **작성자 이름은 검사기가 판단하지 못한다.** 커밋의 작성자 이름은 그대로
  공개된다. `git log --all --format=%an | sort -u`로 직접 본다.
- 금지 목록 검사는 그 클론에 목록이 있을 때만 된다.

## 7. 다루지 않은 것

- 배포한 뒤 Azure가 실제로 보내는 헤더. 로컬에서 같은 헤더로 띄워 본 것이며,
  배포 뒤에 한 번 확인한다([DEPLOY.md](DEPLOY.md)).
- Azure Static Web Apps 자체의 설정(접근 제한, 로그).
- 로컬 빌드에서 실제 키를 쓰는 경우. 브라우저에서 제공자를 직접 호출하므로 그
  페이지의 스크립트가 키를 읽을 수 있다는 한계는 README에 있다. 키 기억(탭 닫을
  때까지, 암호로 잠가 저장)도 로컬 빌드에만 있고 데모 빌드에서는 꺼진다. 형식과
  근거는 [ARCHITECTURE.md](ARCHITECTURE.md)의 "키 기억"에 있다.
- 서비스 거부(아주 큰 저장 내용 등). 방문자 자신의 브라우저에만 영향이 있다.
