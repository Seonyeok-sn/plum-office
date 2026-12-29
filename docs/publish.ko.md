# 소개 사이트 만들기와 공개 전 점검

[English](publish.md) · [빌드 준비](../README.ko.md#빌드와-검증) · [개인정보와 보안](../SECURITY.md) · [사용량 실측](measurements.ko.md)

## PC에서 미리 보기

소스 최상위의 `index.html`은 직접 전달용 앱입니다. 별도로 만들어지는 `dist/site/index.html`은 한국어 소개 사이트, `dist/site/en/index.html`은 영어 소개 사이트입니다. 디스크나 정적 호스팅의 하위 경로에서 모두 동작합니다. 그림, 글꼴, 비교 자료와 내려받기 파일은 사이트 안에 있습니다. ZIP을 선택하면 브라우저 안에서 검사합니다. 사무실 도면은 실측한 작업을 재생하며 모델을 호출하지 않습니다.

Windows x64에서 [빌드에 필요한 프로그램](../README.ko.md#빌드와-검증)을 준비한 뒤 소스 최상위의 PowerShell에서 실행하세요.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm verify:release
```

임시 폴더, 모의 클라이언트와 보이지 않는 브라우저 프로필로 검사합니다. 업로드나 배포를 실행하지 않습니다. 성공하면 `dist/`에 다음 결과가 생깁니다.

| 파일 | 용도 |
| --- | --- |
| `Plum-Office-source.zip` | `Plum-Office/` 아래 검토한 코드, 테스트, 고지, 한·영 문서와 사이트 제작 파일 |
| `Plum-Office-win-x64.zip` | `Plum Office/` 아래 Windows 실행 파일과 필수 라이브러리 |
| `Plum-Office-mac-universal.zip` | 선택한 경우에만 생성하는 macOS 14 이상용 미리보기. Intel과 Apple Silicon용 앱 및 직접 전달용 웹 파일 포함 |
| `Plum-Office-site.zip` | 압축 최상위에 `index.html`이 있는 정적 사이트. 선택한 ZIP과 해당 SHA-256 파일도 포함 |
| `*.zip.sha256` | 각 ZIP의 기준 해시와 공백 두 칸, 파일명 |
| `site/` | 미리 보기와 정적 호스팅에 사용할 검증된 사이트 |

`pnpm test:site`로 이미 만들어진 사이트를 다시 검사할 수 있습니다. `pnpm package:site`로 사이트만 만들려면 현재 소스와 일치하는 소스 ZIP, Windows ZIP, 해시 파일이 있어야 합니다. 이전 버전의 파일이 섞이거나 결과물을 별도로 편집한 경우 작업이 중단될 수 있습니다. [site/](../site/page.cjs)에서 원본을 수정하고 전체 검증을 다시 실행하세요. 같은 PC에서 소스 ZIP이 동일하게 다시 만들어지는지도 확인합니다. Windows 실행 파일이 다른 PC에서 바이트 단위로 같다고 보장하지 않습니다.

### 선택 사항 · 소스와 브라우저용 앱만 공유하기

`dist/`에 현재 소스 ZIP과 해시 파일을 준비한 뒤 `pwsh -NoProfile -File scripts/package-site.ps1 -SourceOnly`를 실행하세요. 기존 데스크톱 사이트와 별도로 `dist/site-source/`와 `dist/Plum-Office-site-source.zip`을 만들고 검사합니다. 다운로드는 직접 전달용 브라우저 앱이 들어 있는 소스 ZIP 하나입니다. Windows와 Mac 앱 패키지는 포함하지 않습니다. `node scripts/test-site.cjs dist/site-source --source-only`로 다시 검사할 수 있습니다. 게시할 때는 이 폴더의 내용만 빈 경로에 올리세요. 예전 게시 파일이 남아 있으면 이전 주소로 계속 받을 수 있습니다.

### 체험 화면 점검

앱 배치를 바꾸면 소스를 묶기 전에 `node scripts/screenshots.cjs`를 실행하세요. 새 브라우저 프로필과 모의 연결로 같은 화면에서 전체는 2배, 주요 부분은 5배의 해상도로 각각 캡처합니다. 한국어판과 영어판의 글자가 다 보이는지 확인하세요.

한국어와 영어에서 `#workflow` 도면을 아래로 스크롤해 네 단계를 보고 다시 위로 올려 보세요. 부서를 선택하면 해당 부서의 내용이 유지됩니다. 도면 전체가 화면에 들어가지 않거나 기기의 동작 줄이기를 켠 경우에는 단계 버튼으로 이동합니다. `#tour`에서 주요 부분과 전체를 전환하고, 앱 화면을 확대한 다음 방향키와 Esc를 확인하세요.

`#skills`에서 다른 업무를 하나 더 선택하고 참고 문서를 포함하면 업무당 1,809자에서 9,850자로 바뀝니다. 스킬을 끄면 선택은 남고 추가 분량은 0자가 됩니다. 체험에 쓰인 파일 이름과 글자 수는 `vercel-labs/agent-skills`의 `18e8440` 버전을 가져와 확인했습니다. 선택 사항은 현재 페이지에만 적용됩니다. 복사 버튼은 명령을 클립보드에 담습니다. 사이트에서 명령을 실행하거나 저장소에 접속하거나 스킬을 설치하지 않습니다.

`#numbers`에서 낭독회 페이지와 세 업무 합계를 번갈아 보며 환산액과 보고된 청구액이 구분되는지 확인하세요. `#download`에서는 ZIP별로 기준 해시와 대조하세요. `node scripts/test-site.cjs dist/site`로 작은 화면, 역방향 스크롤, 키보드 초점, 내용이 바뀐 파일을 포함해 오프라인으로 검사할 수 있습니다.

### Mac 미리보기도 포함하려면

Windows에서 Go 1.25 이상, Python 3.11 이상, Zig 0.15.2, rcodesign 0.29.0을 준비하세요. PATH에서 찾을 수 없다면 `PLUM_GO`, `PLUM_PYTHON`, `PLUM_ZIG`, `PLUM_RCODESIGN`에 각각 실행 파일의 전체 경로를 지정하세요. 위의 의존성 설치 후 다음 두 명령을 실행합니다.

```powershell
pnpm exec playwright install webkit
pnpm verify:preview
```

사이트에 Mac ZIP과 해시 파일도 들어갑니다. 같은 파일로 사이트만 다시 만들려면 `pwsh -NoProfile -File scripts/package-site.ps1 -WithMac`을 쓰세요. 옵션을 빼면 사이트에서 Mac 다운로드가 빠집니다. Mac 앱은 임시 서명만 있고 Apple 공증을 받지 않았습니다. [실제 Mac에서 실행 검사](macos.md)도 필요합니다. 사용자에게 이 제한을 안내하세요. 동봉한 웹 파일은 직접 전달만 지원합니다.

## 공개 전에 확인할 일

1. [공개 파일 목록](../scripts/source-files.txt), [제3자 고지](../THIRD_PARTY_NOTICES.md), [변경 기록](../CHANGELOG.md)과 가상 업무의 [결과물 6개](outputs.json)를 검토합니다. 이 자료는 사이트에서도 내려받을 수 있습니다. 실제 계정, 개인 프로젝트, 진단 기록을 공개 폴더에 추가하지 마세요.
2. 배포 방식에 맞는 공급자 약관을 점검하세요. 특히 [Anthropic의 Claude Code 제품 제공 조건](https://code.claude.com/docs/en/legal-and-compliance#can-customers-offer-claude-code-in-their-products)은 상업 약관, 원본 공식 클라이언트 유지, 로그인 수단과 사용자별 직접 과금을 다룹니다. 해당하는 약관에 동의했는지, 배포 권한이 있는지 소유자와 확인하세요. MIT 라이선스는 프로젝트 코드에 적용됩니다.
3. RC4 데스크톱 시험판은 `-WithMac`으로 만든 `dist/site/`를 사용합니다. Windows·Mac·소스 ZIP이 GitHub 릴리스의 각 파일과 일치하는지 확인하세요. Windows는 발행자 서명이 없고, Mac은 임시 서명만 있으며 공증과 실기 검증을 거치지 않았습니다. 한·영 다운로드 버튼 옆에 이 내용을 표시하세요.
4. 한·영 화면과 다운로드를 확인하고 기준 해시 전부를 별도로 보관하세요. 같은 사이트에 적힌 해시와 일치하더라도 발행자 신원을 증명하지는 못합니다. 되돌릴 수 있도록 직전 검증본도 남기세요.
5. 저장소 소유자, 공개 범위와 라이선스를 확인하고 소스와 사이트 공개 승인을 받으세요. 포함된 [검증 워크플로](../.github/workflows/check.yml)는 업로드나 배포를 실행하지 않습니다.

## 시연 영상

실제 사이트에는 검증된 소스 전용 소개 페이지를 한국어·영어로 각각 녹화한 무음 영상이 `tour/`에 있습니다. 영상은 소스 ZIP과 따로 관리합니다. `node site/tour.cjs <빈-폴더> <ko.mp4> <en.mp4>`로 `tour/`에 넣을 파일을 준비합니다. 언어 전환, 구간 이동, 내려받기와 재생을 확인하세요. 소개 페이지의 체험 기능은 영상 없이도 동작합니다.

## GitHub Pages로 배포하는 경우

승인 후 깨끗한 소스 ZIP의 `Plum-Office/` 안쪽을 저장소 최상위에 둡니다. 데스크톱 앱을 배포할 때는 `gh-pages` 같은 별도 브랜치에 **`dist/site/` 안쪽만** 올리세요. 소스와 브라우저용 앱만 공개할 때는 `dist/site-source/`를 선택합니다. 숨김 파일 `.nojekyll`, 두 언어의 시작 파일, `404.html`, `assets/`와 `downloads/`를 유지합니다. 시연 영상을 함께 올릴 때는 검사한 `tour/`만 추가하세요. 별도 서버나 npm, AI 연결이 필요 없습니다. 상위 작업 폴더와 `dist/` 전체를 올리면 안 됩니다.

저장소의 **Settings → Pages**에서 **Deploy from a branch**를 선택하고 배포 브랜치와 **/(root)**를 지정합니다. [GitHub 배포 원본 안내](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)와 [시작 파일 및 .nojekyll 안내](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)를 확인하세요. 공개 후에는 누구나 볼 수 있습니다.

배포 완료 후 첫 화면, 영어 페이지, `#outputs`로 직접 들어가기와 언어 전환을 확인하세요. 제공하는 ZIP을 모두 다시 받아 보관해 둔 기준 해시와 대조합니다. 오래된 파일이 섞이면 이전에 승인한 정적 사이트와 내려받기 파일을 함께 복원합니다. 오프라인 검사는 하위 경로를 모의로 확인하므로 실제 주소의 동작은 게시 후 따로 점검하세요.
