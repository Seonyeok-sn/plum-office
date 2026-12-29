<div align="center">

<a href="https://plumspace.github.io/plum-office/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/plum-office-dark.svg">
    <img src="docs/brand/plum-office-light.svg" width="464" alt="Plum Office">
  </picture>
</a>

<p><strong>AI 팀에 일을 한 번 나눠 두면,</strong> 다음에는 자료만 바꿔 같은 팀과 다시 일할 수 있어요.</p>

<p>
  <a href="https://github.com/plumspace/plum-office/releases/tag/v1.0.0-rc.4"><img src="docs/brand/release.svg" alt="시험판 v1.0.0-rc.4"></a>
  <a href="LICENSE"><img src="docs/brand/license.svg" alt="MIT license"></a>
  <a href="https://plumspace.github.io/plum-office/"><img src="docs/brand/site.svg" alt="Plum Office website"></a>
  <a href="README.md"><img src="docs/brand/locales.svg" alt="English and Korean"></a>
</p>

<p>
  <strong><a href="https://plumspace.github.io/plum-office/">공식 사이트</a> · <a href="https://plumspace.github.io/plum-office/#download">앱 다운로드</a> · <a href="https://plumspace.github.io/plum-office/tour/">27초 영상</a> · <a href="CHANGELOG.md">변경 기록</a> · <a href="https://github.com/plumspace/plum-office/releases">릴리스</a> · <a href="SECURITY.md">보안</a></strong>
</p>

<p><a href="README.md"><strong>English</strong></a> · <a href="docs/guide.ko.md">사용 가이드</a> · <a href="docs/measurements.ko.md">사용량 실측</a> · <a href="CONTRIBUTING.md">기여 방법</a></p>

<a href="https://plumspace.github.io/plum-office/#tour">
  <picture>
    <source media="(max-width: 720px)" srcset="docs/images/handoff-detail-ko.png">
    <img width="1200" src="docs/images/handoff-ko.png" alt="디자인팀과 마케팅팀, SEO팀이 제품개발팀에 낭독회 페이지 작업을 넘기는 Plum Office 화면">
  </picture>
</a>

<sub>테스트용 답변으로 재현한 데스크톱 화면입니다. 그림을 누르면 팀별 진행 과정을 볼 수 있어요.</sub>

</div>

---

**Plum Office**는 여러 AI에 일을 나눠 맡기고, 결과를 비교하고, 잘 맞았던 배정을 다시 쓰는 작업 공간입니다. **브라우저에서는 직접 전달**하고, **데스크톱 앱에서는** 로그인한 Codex, Claude Code, Antigravity에 작업을 자동으로 보낼 수 있습니다.

## 어떤 일에 쓰나요?

- **한 번만 물어볼 때** 빠른 질문으로 바로 답을 받습니다. 여러 팀을 거칠 필요가 없습니다.
- **여러 팀이 필요할 때** 총괄 역할인 CEO가 업무를 나눕니다. 전송 전 팀별 지시문과 모델, 추론량을 확인하고 바꿀 수 있습니다. 사무실 도면에서 지금 누구에게 일이 넘어갔는지 보세요.
- **같은 일을 반복할 때** 팀 구성과 순서를 저장합니다. 지난 대화나 파일을 넘기지 않고 이번 자료로 시작합니다. 실행별 호출 수와 토큰도 비교할 수 있습니다.

## 데스크톱 시험판 받기

| 다운로드 | 실행 전 확인 |
| --- | --- |
| [Windows 10/11 x64 · ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-win-x64.zip) | **발행자 서명이 없습니다.** .NET Framework 4.8과 WebView2가 필요합니다. 압축을 모두 풀고 `Plum Office.exe`를 여세요. |
| [macOS 14+ · Apple Silicon 및 Intel · ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-mac-universal.zip) | **실제 Mac에서 실행을 확인하지 않았습니다.** 임시 서명만 있고 Apple 개발자 ID 서명과 공증은 없습니다. [Mac 사용 안내](docs/macos.md)를 확인하세요. |

[다운로드 페이지](https://plumspace.github.io/plum-office/#download)에서 ZIP의 SHA-256을 확인할 수 있습니다. 운영체제의 보안 설정을 유지하세요. Mac에서 개발자를 확인할 수 없다는 안내가 뜨면 동봉된 `Plum Office Web.html`로 직접 전달을 사용할 수 있습니다.

## 처음 써 보기

1. [소스 ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-source.zip)을 전부 풀고 최신 데스크톱 Chrome 또는 Edge에서 `Plum-Office/index.html`을 엽니다. 앱 설치나 API 키는 필요 없습니다.
2. 요청을 적고 **배정 확인 → 직접 전달**을 고릅니다. 팀별 지시문을 원하는 AI에 복사하고 답을 붙여 넣으세요.
3. 같은 종류의 일을 또 할 계획이라면 배정을 저장하세요. 대화방 메뉴에서 다시 쓸 수 있습니다.

브라우저와 데스크톱의 데이터는 따로 저장됩니다. 직접 빌드하려면 [빌드와 검증](#빌드와-검증)을 참고하세요.

| 선택 | 어울리는 일 | 호출 방식 |
| --- | --- | --- |
| 빠른 질문 | 짧은 답변, 단순 변환 | 연결한 모델에 낮은 추론으로 1회 |
| CEO 자동 배정 | 처음 해 보는 일, 여러 부서가 필요한 결과물 | 배정 1회와 부서 1~11회, 검수·지원·보완은 최대 3회 추가 |
| 저장한 배정 | 같은 방식으로 매번 다른 자료를 처리하는 일 | 배정 호출 없이 저장한 단계만 실행 |
| 답변 비교 | 원고 두 개를 A·B로 읽고 선택하거나 문단 합치기 | 자동 실행하면 2회. 연결 모델이 하나여도 수동 비교 가능 |
| 규칙 배정, 한 팀만, 팀 간 협업 | 팀을 직접 고르거나 로컬 규칙으로 분류 | 배정은 기기에서 처리하고, 직접 전달을 선택하면 앱의 모델 호출은 0회 |

**Enter는 입력창 옆 버튼의 동작을 실행합니다.** Ctrl+Enter로 전송 전 배정을 확인하고 Shift+Enter로 줄을 바꿀 수 있습니다. 입력창 밖에서 Ctrl+I는 새 요청, Ctrl+K는 채팅방과 팀 검색입니다.

Mac에서는 새 요청, 검색, 전송 전 확인 단축키에 **⌘** 키를 씁니다.

### 공유받은 스킬을 내 팀에 연결하기

1. **팀과 스킬 관리**에서 담당 팀과 업무를 고르고 **스킬 설치 · 관리**를 엽니다. `npx skills add 작성자/저장소 --skill 이름`, 공개 GitHub 주소 또는 skills.sh 링크를 붙여 넣고 **조회**를 누르세요. 이미 받았다면 **폴더**나 **SKILL.md**를 선택합니다.
2. 원문과 파일 목록을 읽고 **연결할 팀과 업무**를 확인하세요. **전달할 지침**에는 모델이 받을 본문과 직접 선택한 참고 문서가 보입니다. **설치하고 연결**을 누르면 이 앱에만 저장됩니다.
3. **설치됨**에서 스킬을 끄거나 다른 팀에도 연결하고, 버전을 비교하거나 제거할 수 있습니다. [설치 범위와 파일 제한](docs/guide.ko.md#공유받은-스킬-설치하기)을 확인하세요.

![설치할 스킬의 본문, 파일 선택과 적용할 팀을 확인하는 화면](docs/images/skills-ko.png)

공유 명령은 저장소와 스킬을 찾는 데 씁니다. 앱은 사용자가 요청할 때만 공개 GitHub에서 스킬을 조회합니다. 터미널이나 동봉 스크립트를 실행하지 않습니다. 켠 스킬의 본문은 연결한 단계의 입력량에 더해집니다. [내장 참고 지침 20개](docs/community.md)는 공개 자료의 짧은 요약입니다.

**팀 사용**을 끄면 개별 설정은 유지하고 배정을 멈춥니다. **부서 편집 → 팀 제거**는 개인 지침, 고정 모델과 연결을 해제합니다. 기본 팀은 초기 설정으로 복원할 수 있습니다. 직접 추가한 팀을 제거하면 자리가 비고 기존 대화는 남습니다. 추가 팀은 최대 6개, 한 요청의 초기 배정은 최대 11개 팀입니다.

### 대화는 그대로 두고 배정만 주고받기

소스에 있는 [선택용 배정 파일](docs/workflows.ko.json)에 반복 업무 세 가지를 담았습니다. **로컬 자료 → 파일 선택**에서 불러와 이름을 누르면 각 단계와 전달할 서비스를 확인할 수 있습니다. 파일에는 대화가 없고 가져오기만 해서는 모델을 호출하지 않습니다. **저장한 배정**에서 새 자료로 작업하거나 다운로드 아이콘을 눌러 원하는 배정 하나에 새 이름을 붙여 저장하세요. [사용 방법](docs/guide.ko.md#배정-하나만-공유하기)을 참고하세요.

## 낭독회 안내 페이지를 만든다면

[달빛 아래 책방](docs/images/reading-night-ko.png) · [활판 인쇄풍 포스터](docs/images/reading-paper-ko.png) · [HTML 예시 코드](site/reading.cjs)

두 화면은 소개 사이트를 위해 별도로 디자인했습니다. 사용량 실험에서 받은 [모델 응답 원본](docs/outputs.json)은 그대로 보존했습니다.

디자인팀이 행사 정보의 순서를 정하는 동안 마케팅팀이 소개 문구를 쓰고 SEO팀이 검색 설명을 만들 수 있습니다. 제품개발팀은 세 결과를 받아 HTML 한 파일로 합칩니다.

1. **배정 확인** 단계에서 방, 목표, 전달 서비스, 호출 횟수를 확인하세요. 이때 CEO 배정 1회는 이미 사용했습니다. **배정 조정**에서 지시문, 모델, 추론량과 검수 여부를 고쳐도 추가 호출은 없습니다.
2. **부서에 전달**을 누르면 모든 방을 합쳐 최대 3건씩 진행됩니다. 사무실에서 팀별 결과를 열 수 있습니다. 최종본이 나오기 전 한 단계가 실패하면 완료한 작업을 남기고 남은 단계만 확인 후 재시도할 수 있습니다.
3. **결과**에서 텍스트를 편집하고 Markdown으로 저장하거나 HTML을 미리 보세요. 미리보기에서는 스크립트를 끕니다. 저장한 HTML 원본은 외부에서 코드가 실행될 수 있어 열기 전 확인해야 합니다.
4. 방의 더보기 메뉴에서 **이 배정 저장**을 선택하세요. 다음 행사에는 새 자료만 넣으면 됩니다. 이 예에서는 첫 실행 5회 중 배정 1회를 줄여 다음부터 4회로 시작합니다. 검수와 재시도는 별도이며 토큰과 요금은 작업에 따라 달라집니다.

[배정 확인 화면](docs/images/approval-ko.png) · [팀 지시 조정 화면](docs/images/editor-ko.png) · [동작 구조](docs/architecture.md)

## 배정을 재사용하면 얼마나 달라지나요?

**1.0.0-rc.1**에서 가상 업무 세 개를 로그인한 Codex CLI로 두 번씩 실행했습니다. 첫 실행은 CEO가 배정했고, 두 번째는 그 배정을 저장해 사용했습니다. RC4에서는 기록된 응답을 오프라인으로 재생했습니다. 17건 중 9건의 지시문이 바뀌었으므로 아래 수치는 앞 버전에서 측정한 결과로 봐 주세요. 내 업무는 **사용량 → 실행 비교**에서 두 요청을 골라 확인할 수 있습니다.

| 2026년 12월 27일 실측 3쌍 | 첫 배정 | 재사용 | 변화 |
| --- | ---: | ---: | ---: |
| 앱 호출 | 10회 | 7회 | −30.0% |
| 보고된 토큰 | 174,969 | 114,934 | −34.3% |
| 표준 API 단가 환산 | $0.2255947 | $0.0938861 | −58.4% |
| 실제 청구액 | 자료 없음 | 자료 없음 | — |
| 확인한 조건을 충족한 업무 | 3/3 | 2/3 | 분량 초과 1건 |

17건 모두 금액을 보고하지 않았습니다. 환산액에는 요청 모델별 요율과 보고된 캐시 읽기량을 적용했습니다. 매번 첫 배정을 먼저 실행했습니다. 재사용한 HTML은 1,800자 제한을 29자 넘겼습니다. 새 버전은 요청에 전체 글자 수 상한이 명확하면 편집 중에도 분량을 표시합니다.

[비교 조건과 계산 근거](docs/measurements.ko.md) · [호출별 CSV](docs/measurements.csv) · [결과물 6개](docs/outputs.json) · [실행 비교 화면](docs/images/comparison-ko.png)

## 연결 범위와 한계

기본 11개 팀은 58개 내장 업무 지침을 사용합니다. 각 단계는 텍스트를 작성합니다. 웹 검색, 다른 앱 조작, 저장소 직접 수정이나 사이트 배포는 지원하지 않습니다. 리서치 결과는 제공한 자료와 모델 지식에 의존하므로 중요한 사실은 따로 확인하세요.

| 선택 연결 | 조건 |
| --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | 지정 모델을 지원하지 않는 계정은 **Codex CLI 기본 모델만 사용**을 켜세요. 개인 설정을 불러오지 않고 모델명 지정을 생략합니다. |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | 도구를 제한한 단일 실행이 가능한 공식 클라이언트가 필요합니다. [제품 연동 조건](https://code.claude.com/docs/en/legal-and-compliance)이 별도로 적용됩니다. |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | 공식 CLI가 보고한 모델 중 앱에서 지원하며 세 가지 추론 단계가 모두 있는 Gemini 계열을 표시합니다. |

앱은 정해진 설치 위치와 발행자 서명을 확인합니다. 각 사용자가 공식 프로그램에서 자신의 계정으로 로그인하며 앱에는 API 키 입력란이 없습니다. 로그인 확인 후에도 모델 접근 권한, 요금제나 버전에 따라 실행이 제한될 수 있습니다.

**개인정보** — 자동 실행은 선택한 서비스에 내용을 보냅니다. 첫 배정에는 채팅방 제목·분류 최대 24개, 현재 방의 이전 요청 일부와 첨부 앞 1,600자가 들어갈 수 있습니다. 관련 채팅방 찾기를 끄면 다른 방 제목을 자동으로 보내지 않습니다. [전달 범위와 저장 방식](docs/guide.ko.md)을 확인하세요.

**사용량** — 제공자가 보고한 금액, 직접 입력한 단가로 추정한 금액, 계산 근거가 없는 미산정 항목을 구분합니다. **계정·기기**에는 다른 곳에서 실행한 Codex 기록도 들어갈 수 있어 이 앱의 사용량과 따로 표시합니다.

## 빌드와 검증

**Windows 10/11 x64** 빌드는 발행자 서명이 없습니다. .NET Framework 4.8과 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download)이 필요합니다. **[macOS 14+ 미리보기](docs/macos.md)**는 Apple Silicon과 Intel을 대상으로 하며 임시 서명만 적용합니다. Apple 공증과 실제 Mac 실행 검증은 아직입니다. 운영체제의 보안 설정을 유지하세요.

Node.js 24, pnpm 11.25.0, PowerShell 7.2 이상을 권장합니다. Windows 빌드에는 .NET Framework x64 C# 컴파일러와 WebView2 Runtime이 필요합니다. 최초 빌드에서 NuGet의 고정된 WebView2 SDK를 내려받아 해시를 확인합니다.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
# Microsoft Edge가 없는 환경에서만 테스트용 Chromium 설치
pnpm exec playwright install chromium
pnpm check
pnpm test:host
pnpm package:windows
pnpm test:windows
pnpm package:source
```

Windows에서 Mac 미리보기를 함께 만들려면 [빌드 준비](docs/publish.ko.md)를 확인하고 `pnpm verify:preview`를 실행하세요. Mac에서 직접 빌드하고 화면을 띄우지 않고 시작을 검사하려면 [Mac 안내](docs/macos.md)를 참고하세요.

`pnpm verify:release`는 별도 임시 폴더에서 공개용 소스만 풀어 의존성 설치, 테스트, Windows 빌드, 보이지 않는 WebView2 검사, 압축 해제한 앱의 브라우저 테스트, 소스 ZIP 재현 검사를 진행합니다. 한·영 소개 사이트의 내려받기 파일도 대조합니다. 검증한 ZIP 3개와 SHA-256 파일, 로컬 소개 사이트 `dist/site/index.html`을 `dist/`에 저장합니다. 테스트에는 모의 응답과 기존 기록을 쓰며 실제 모델의 품질·접속 여부·청구액은 검증하지 않습니다. [소개 사이트 배포 안내](docs/publish.ko.md)를 확인하세요.

프로젝트 코드는 [MIT 라이선스](LICENSE)를 따릅니다. 글꼴, SDK와 선택 연동 서비스에는 [별도 조건](THIRD_PARTY_NOTICES.md)이 적용됩니다. 각 서비스 제공자와 독립적인 프로젝트입니다.

이 프로젝트는 개발과 문서 작성, 테스트에 AI 도구를 사용했습니다.
