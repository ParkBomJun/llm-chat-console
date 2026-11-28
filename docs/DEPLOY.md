# 데모 배포

mock 전용 데모 빌드를 Azure Static Web Apps에 올리고 사용자 지정 도메인을
붙이는 절차다. 사이트 루트(`/`)에 올린다.

## 지금 상태 (2026-11-28)

- 데모 주소: <https://witty-bush-0df597710.3.azurestaticapps.net>
- 사용자 지정 도메인은 아직 연결하지 않았다. 아래 "처음 한 번"의 8~9번이 남아
  있다.

## 구성

| 파일 | 하는 일 |
| --- | --- |
| `.github/workflows/deploy-demo.yml` | `main`에 push되거나 직접 실행하면 검사하고, 데모 빌드를 만들어 올린다 |
| `staticwebapp.config.json` | 응답 헤더의 틀. 빌드할 때 해시를 채워 `out/`에 들어간다 |
| `scripts/demo/build.mjs` | `npm run build:demo`. 빌드, 헤더 설정 생성, 결과물 검사 |
| `scripts/demo/serve.mjs` | `npm run serve:demo`. `out/`을 배포용 헤더로 띄워 본다 |

워크플로가 쓰는 값:

| 종류 | 이름 | 내용 |
| --- | --- | --- |
| Secret | `AZURE_STATIC_WEB_APPS_API_TOKEN` | Azure 포털의 배포 토큰. 코드와 문서에 적지 않는다 |
| Variable | `DEMO_REPOSITORY_URL` | 화면에 보일 저장소 주소(https). 없어도 된다 |

- 워크플로의 권한은 `contents: read` 하나다. PR 댓글을 쓰지 않아 `repo_token`을
  넘기지 않는다.
- 배포 토큰은 마지막 단계(배포 액션)에만 넘긴다. 의존성 설치와 빌드 단계는
  토큰을 볼 수 없다.
- 액션: `actions/checkout@v7`, `actions/setup-node@v7`,
  `Azure/static-web-apps-deploy@v1`. 이미 만든 폴더를 올리므로 `app_location: out`,
  `output_location: ""`, `skip_app_build: true`다.
  ([빌드 설정 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/build-configuration),
  2026-11-28 확인)
- `skip_api_build`는 넘기지 않는다. `@v1`이 가리키는 태그의 `action.yml`에 이
  입력이 없어 "Unexpected input(s)" 경고가 난다(같은 이름의 `v1` 브랜치에는
  있다). `api_location`을 주지 않으면 API는 빌드도 배포도 되지 않는다. 이 동작은
  문서에 적혀 있지 않아 2026-11-28 배포 실행의 로그 "No Api directory specified.
  Azure Functions will not be created."로 확인했다.
- 액션을 주 버전 태그로 적었다. 태그가 가리키는 코드는 바뀔 수 있으므로, 더
  엄격하게 하려면 각 액션을 커밋 해시로 고정한다.

## 처음 한 번

1. **올리기 전 점검** (WSL 클론에서)
   - `npm run audit:history`: 걸린 것이 없어야 한다.
   - `git log --all --format=%an | sort -u`: 공개돼도 되는 이름인지 본다.
   - `docs/screens/`의 캡처를 훑어본다.
   - `npm audit`: 취약점이 없는지 본다.
   - `npm run build:demo && npm run serve:demo`: `http://127.0.0.1:4173`에서
     화면을 본다.
2. **Azure 포털: Static Web App 만들기**
   - 배포 원본(Source)은 GitHub로 연결하지 않는다. GitHub로 연결하면 Azure가
     자기 워크플로 파일을 저장소에 커밋하고 이름이 다른 secret을 만든다. 이
     저장소는 자체 워크플로로 올리므로 *Deployment details*에서 **Other**를
     고른다.
     ([다른 제공자로 배포하는 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/external-providers),
     2026-11-28 확인. 실제 화면에도 이 선택지가 있었다.)
   - 요금제는 Free로 시작할 수 있다. Free의 사용자 지정 도메인은 앱당 2개다.
     ([요금제 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/plans),
     2026-11-28 확인)
3. **Azure 포털: 배포 토큰 복사**
   - 만든 앱의 *Overview*에서 **Manage deployment token**을 열고 **Copy to
     clipboard**로 복사한다.
4. **GitHub: secret과 변수 넣기**
   - 저장소 **Settings** > **Secrets and variables** > **Actions**.
   - *Secrets*에 `AZURE_STATIC_WEB_APPS_API_TOKEN`을 만들고 토큰을 붙여 넣는다.
   - **주의: Secret 이름은 워크플로에 적힌 이름과 글자까지 같아야 한다.**
     다르면 배포 단계가 "deployment_token was not provided"로 실패한다.
   - *Variables*에 `DEMO_REPOSITORY_URL`을 만들고 저장소 주소를 넣는다(선택).
5. **GitHub: 저장소 설정 확인**
   - **Settings** > **Actions** > **General**에서 Actions가 켜져 있는지 본다.
   - `main` 브랜치 보호를 쓴다면 이때 켠다.
   - **주의: GitHub 화면에서 만든 커밋은 로컬 git 설정이 아니라 계정의 이름과
     이메일로 기록된다.** 화면에서 한 파일 편집과 삭제, Azure가 GitHub 연결로
     넣는 워크플로 파일이 그렇다. 계정의 이메일 비공개 설정을 켜고, 공개 전에
     `npm run audit:history`로 확인한다.
6. **올리기**: `core`를 `main`에 병합하고 올린다. *Actions* 탭에서 "Deploy
   demo"가 끝나는 것을 본다.
7. **Azure가 준 주소에서 확인**
   - 화면이 뜨고, 메시지를 보내면 mock이 답한다.
   - 개발자 도구의 콘솔에 정책 위반(Content Security Policy) 오류가 없다.
   - 네트워크 탭에 다른 사이트로 가는 요청이 없다.
   - 응답 헤더에 `content-security-policy`, `x-frame-options: DENY`가 있다.
8. **사용자 지정 도메인** (Azure 포털 > **Custom domains** > **+ Add** >
   **Custom domain on other DNS**)
   - 하위 도메인(예: `demo.example.com`): DNS에 `CNAME` 레코드를 만든다. 호스트는
     하위 도메인 이름, 값은 Azure가 준 사이트 주소다. 포털에서 도메인을 넣고
     *Hostname record type*을 **CNAME**으로 두고 **Add**.
   - 루트 도메인(예: `example.com`): 포털에서 *Hostname record type*을 **TXT**로
     두고 **Generate code**를 눌러 나온 값을 DNS의 `TXT` 레코드(호스트 `@`)에
     넣는다. 그다음 `ALIAS`(또는 ANAME, CNAME 평탄화) 레코드로 사이트 주소를
     가리킨다.
   - 인증서는 자동으로 발급된다. DNS가 퍼지는 데 길면 며칠이 걸린다.
   ([사용자 지정 도메인 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/custom-domain-external),
   2026-11-28 확인)
9. **도메인에서 다시 확인**: 7번을 사용자 지정 도메인에서 한 번 더 한다.
   `http://`로 열었을 때 `https://`로 넘어가는지도 본다(문서에서 확인하지
   못했다).
10. **README의 데모 주소 자리**에 주소를 적는다.

## 그 뒤

- `main`에 push될 때마다 다시 올라간다.
- 새 커밋 없이 다시 올리려면(예: Secret을 고친 뒤) *Actions* 탭 > "Deploy
  demo" > **Run workflow**에서 `main`을 골라 실행한다. `main`이 아닌 브랜치를
  고르면 작업을 건너뛴다. 실패한 실행의 **Re-run jobs**로도 다시 돌릴 수 있다.
- 토큰이 새어 나갔다고 의심되면 포털의 **Manage deployment token** > **Reset
  token**으로 바꾸고 GitHub의 secret을 새 값으로 고친다.
  ([배포 토큰 문서](https://learn.microsoft.com/en-us/azure/static-web-apps/deployment-token-management))
- 응답 헤더를 바꾸려면 저장소 루트의 `staticwebapp.config.json`을 고친다.
  `out/`의 파일은 빌드할 때마다 새로 만들어진다.

## 라이선스 선택지

`LICENSE` 파일은 아직 없다. 파일이 없으면 공개 저장소라도 다른 사람이 코드를
쓰거나 고쳐 배포할 권리가 없다(보는 것과 GitHub에서 포크하는 것만 된다). 공개
전에 하나를 고른다.

| 선택 | 다른 사람이 할 수 있는 것 | 조건 | 맞는 경우 |
| --- | --- | --- | --- |
| 넣지 않음 | 보기만 | | 보여 주기만 하고 재사용을 허락하지 않을 때 |
| MIT | 사용, 수정, 재배포, 상업적 이용 | 저작권 표시와 라이선스 문구 유지 | 가장 단순하게 열 때 |
| Apache-2.0 | MIT와 같음 | 표시 유지, 바꾼 내용 알림. 특허 사용 허락이 명시됨 | 특허 조항까지 분명히 할 때 |
| GPL-3.0 | 사용, 수정, 재배포 | 고쳐서 배포하면 같은 라이선스로 소스를 공개 | 파생물도 열려 있기를 바랄 때 |

- 실행 시 의존성의 라이선스는 MIT(`next`, `react`, `react-dom`), Apache-2.0
  (`@anthropic-ai/sdk`, `@google/genai`), ISC(`lucide-react`)다(`node_modules`의
  각 `package.json`에서 확인). 모두 허용적인 라이선스라 MIT나 Apache-2.0을 고르는
  데 걸림이 없다. GPL-3.0을 고를 때 Apache-2.0과의 조합은 가능한 것으로 알려져
  있지만 이번에 확인하지 않았다.
- 데모 결과물에는 글꼴(IBM Plex Sans KR, IBM Plex Mono)이 들어간다. 글꼴의
  라이선스는 이번에 확인하지 않았다. 공개 전에 확인한다.
- 라이선스 파일의 저작권자 이름은 공개된다. 어떤 이름을 쓸지 함께 정한다.
