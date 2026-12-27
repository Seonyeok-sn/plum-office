# Contributing

[Overview](README.md) · [Architecture](docs/architecture.md) · [Security](SECURITY.md)

Issues and pull requests are welcome in English or Korean. For bugs, describe the expected result, how to reproduce it using invented data and the affected versions. Never attach an entire workspace, personal prompts, real account usage or raw provider logs. For a security concern, follow [SECURITY.md](SECURITY.md).

## Local development

1. Use Node.js 24, pnpm 11.25.0 and a recent desktop Chromium browser. To test Windows features, use x64 Windows 10/11, PowerShell 7.2+, .NET Framework 4.8 and Evergreen WebView2.
2. Run `pnpm install --frozen-lockfile --ignore-scripts`. On Windows the tests use Edge in its standard location by default. To match CI, run `pnpm exec playwright install chromium --only-shell` and set `$env:PLUM_TEST_CHANNEL = 'chromium'` in PowerShell for the test process. The packaged Windows app is checked separately with WebView2. Set `PLUM_TEST_BROWSER` only to an absolute path to your own trusted Chromium executable.
3. Open `index.html` for the manual mode. The app needs no development server or real AI client. Use `node --test workflows.test.cjs` for a focused test or substitute another test filename.
4. Run `pnpm format` for JS, CSS, HTML and package metadata. Run `pnpm check` before submitting. Use `pnpm screenshots` to rebuild documentation images from synthetic test data when needed. Review both languages.

## Change checklist

- Preserve manual mode, keyboard navigation, clear focus indicators and narrow layouts. Keep app-authored English and Korean messages in sync, including errors.
- Test the behavior in fresh offline profiles. Use simulated providers. Never require contributors to provide credentials or pay for inference. Reports should identify any checks that were skipped.
- Update the user guide for visible changes. Keep stable workflow identifiers and imported archive fields compatible or document a migration.
- List each new public file explicitly in [the source manifest](scripts/source-files.txt) with exact case, forward slashes and ordinal sorting. For Windows runtime dependencies, also check [the asset rules](host/package-assets.ps1). Do not add generated packages, caches, account files or private fixtures.
- Keep changes focused and include the reason, reproduction steps and limitations in the pull request.

## Windows packaging

The build restores a SHA-512-pinned WebView2 SDK into `%LOCALAPPDATA%\PlumOffice-Build\NuGet`. The browser tests use temporary profiles. The Windows smoke test uses a message-only window, a separate profile and simulated providers. A production build never includes the simulated client code.

```powershell
pnpm test:host
pnpm package:windows
pnpm test:windows
pnpm package:source
pnpm verify:release
```

For a release candidate, run the full `verify:release` command from the project root. It assembles the allowlisted source, extracts a clean copy, installs the locked tools, tests the source and the extracted desktop assets and checks a second source ZIP for byte equality on that host. It also tests the extracted [static website](docs/publish.md) in both languages and checks each download. Successful verification copies all three ZIPs, their SHA-256 files and the extracted site to `dist/`. Individual packaging commands can also write to `dist/`, so inspect the full command's exit status. The workflow runs checks only. Publishing is a separate manual decision.

Run `node scripts/measurements.cjs --check` before changing usage math. Preserve the dates, rate basis, input/output definitions and the distinction between price equivalents and the actual bill. Keep archived benchmark values reproducible when adding later rate tables. Never commit raw client transcripts or statements.

Review the archive contents, licensing, supported provider terms and signatures before public distribution. Source ZIP equality on one host does not imply byte-identical Windows binaries. If publishing a source repository, work from a clean source extraction. The public file list is independent of any parent checkout.

## 한국어로 기여하기

한국어로도 이슈와 변경 제안을 작성할 수 있습니다. 재현에는 가상 자료를 쓰고 실제 대화와 로그는 빼 주세요. 변경한 기능의 한·영 화면과 오류 문구, 키보드 이동과 직접 전달을 확인하세요. 새 파일은 `scripts/source-files.txt`에 명시하고 `pnpm check`로 검증하세요. Windows 공개 후보는 `pnpm verify:release`로 압축을 새로 풀어 다시 검증합니다. 실제 로그인과 모델 호출은 테스트에 필요하지 않습니다.
