# Plum Office · macOS 미리보기 / macOS preview

macOS 14+ · Apple silicon (arm64) · Intel (x86_64)

빌드 결과 / Build output · `dist/Plum-Office-mac-universal.zip`

## Mac에서 처음 사용하기

1. 신뢰할 수 있는 출처에서 받은 ZIP을 모두 풉니다. `Start Here.txt`를 읽고 `Plum Office.app`을 응용 프로그램 폴더로 옮겨 여세요.
2. 이 버전에는 임시 서명만 있고 Apple Developer ID 서명과 공증이 없습니다. [Gatekeeper](https://support.apple.com/ko-kr/102445)가 개발자를 확인할 수 없어 실행을 막으면 보안 설정을 유지하고 함께 압축을 푼 `Plum Office Web.html`을 브라우저에서 여세요. 파일 손상이나 악성 코드 경고가 뜨면 사용을 중단하세요.
3. **직접 전달**로 먼저 써 보세요. 앱에서는 **연결 없이 시작**을 누릅니다. 단계별 지시문을 원하는 AI에 복사하고 답변을 붙여 넣으면 다음 팀으로 넘어갑니다. 웹 파일은 이 방식만 지원합니다.

### 자동 실행 연결

- 아래 표의 공식 명령줄 도구(CLI) 중 사용할 도구를 설치하고 터미널에서 직접 로그인하세요. Plum Office에 API 키를 입력하지 마세요.
- 앱의 **AI 연결 → 다시 확인**에서 사용할 서비스만 선택하세요. **다음 단계**에서 CEO와 빠른 답변 모델을 정하고 **시작하기**를 누릅니다. Codex에서 지정한 모델을 쓸 수 없으면 **Codex CLI 기본 모델만 사용**을 켜세요.
- 연결 확인 중 CLI가 서비스에 접속할 수 있습니다. 모델에 업무를 보내기 전에는 요청과 자료를 검토하세요. CEO 배정도 사용량에 포함될 수 있고 앞선 팀의 답변이 다른 서비스로 전달될 수 있습니다. 자동 실행은 텍스트만 처리합니다.

### 저장과 백업

대화와 설정은 앱의 WebKit 로컬 저장소에, 사용량 기록은 IndexedDB에 저장됩니다. 웹 파일은 브라우저에 따로 저장합니다. 앱을 교체하거나 브라우저 데이터를 지우기 전에 **로컬 자료 → 전체 내보내기**를 이용하세요. JSON 파일은 암호화되지 않으며 초안, 연결 설정, 사용량은 제외됩니다. 가져온 채팅방은 읽기 전용입니다.

## First run on a Mac

1. Extract the entire ZIP from a trusted source. Read `Start Here.txt`, move `Plum Office.app` to Applications and open it.
2. This preview has an ad hoc signature. It lacks a Developer ID signature and Apple notarization. If [Gatekeeper](https://support.apple.com/en-us/102445) cannot verify the developer, keep your security settings and open the included `Plum Office Web.html` in a browser. Stop if macOS reports damage or malware.
3. To try **manual handoff**, select **Use manual mode** in the app. Copy each step to your preferred AI and paste its reply back for the next team. The web file supports manual handoff only.

### Connect a service

- Install an official command-line tool (CLI) from the table below and sign in through Terminal. Keep API keys out of Plum Office.
- Go to **AI connections → Check again** and select only the services you want. Choose **Next**, pick the CEO and quick answer models, then select **Get started**. If a named Codex model is unavailable, enable **Use the Codex CLI default model**.
- A connection check may contact the provider. Review your request and references before submitting. CEO routing can use your allowance, and one team’s reply may reach another provider. Automatic runs process text only.

### Storage and export

The app keeps chats and settings in WebKit local storage and usage history in IndexedDB. The web file uses separate browser storage. Before replacing the app or clearing browser data, choose **Local data → Export all**. The JSON file is unencrypted and excludes drafts, connections and usage. Imported rooms are read-only.

## 연결 경로와 저장 위치 / CLI and storage paths

| 공식 안내 / Official guide | 실행 파일 / Binary | 로그인 상태 확인 / Check sign-in |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | `codex` | `codex login status` |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | `claude` | `claude auth status` |
| [Antigravity](https://antigravity.google/docs/cli/headless/) | `agy` | `agy login --status` |

- 앱은 지정된 위치에서 배포자 서명이 확인된 네이티브 실행 파일만 사용합니다. 임의의 `PATH`나 실행 스크립트는 건너뜁니다. Antigravity는 `agy models`에 지원되는 Gemini 모델의 `low`, `medium`, `high` 세 단계가 모두 있어야 연결됩니다.
- The app requires a verified publisher signature on a native executable in a known location. It skips custom `PATH` entries and launcher scripts. For Antigravity, `agy models` must list `low`, `medium` and `high` for a supported Gemini model.
- 공통 경로 / Shared locations · `~/.local/bin/`, `/opt/homebrew/bin/`, `/usr/local/bin/`
- Codex 추가 경로 / Additional Codex locations · `~/.codex/bin/codex`, `/Applications/Codex.app/Contents/Resources/codex`, `~/Applications/Codex.app/Contents/Resources/codex`. 일부 npm 설치도 감지합니다. See `macos/clients/paths.go` for supported npm layouts.
- Codex 기기 사용량 / Local Codex usage · `~/.codex/sessions/`, `~/.codex/archived_sessions/`. Codex 연결 시 다른 앱에서 실행한 기록도 집계될 수 있습니다. When Codex is enabled, totals can include runs from other apps.
- [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/WebsiteData/Cocoa/WebsiteDataStoreCocoa.mm#L532-L546) · `~/Library/WebKit/org.plumoffice.desktop/WebsiteData/`. 실제 위치는 시스템에 따라 달라질 수 있습니다. The location can vary by system.

## Mac에서 다시 빌드하기 / Rebuild on a Mac

macOS 14+ · Xcode Command Line Tools · Go 1.25+ · Python 3.11+

저장소 최상위 폴더에서 실행하세요. Run from the repository root.

```sh
(cd macos && go test ./...)
python3 -I -X utf8 scripts/package-macos.py --smoke
python3 -I -X utf8 scripts/verify-macos.py dist/Plum-Office-mac-universal.zip
(cd dist && shasum -a 256 -c Plum-Office-mac-universal.zip.sha256)
```

`--smoke`는 Mac에서만 동작합니다. 빌드한 앱을 `--plum-self-test`로 실행해 창을 띄우지 않고 WebKit 화면 초기화와 PlumBridge 응답을 확인합니다. Windows 교차 빌드와 ZIP 정적 검사만으로는 실제 Mac에서의 첫 실행, Gatekeeper 동작, 서비스 로그인과 응답을 확인할 수 없습니다. 이 미리보기는 실기 검증 전입니다.

`--smoke` runs only on macOS. It starts the newly built app with `--plum-self-test` to check WebKit startup and the PlumBridge response offscreen. Windows cross-compilation and static ZIP checks leave first launch, Gatekeeper behavior and live CLI sign-in and replies unverified. This preview still needs testing on a real Mac.
