# Build and review the release site

[한국어](publish.ko.md) · [Build prerequisites](../README.md#build-and-test) · [Security](../SECURITY.md) · [Measurement method](measurements.md)

## Local preview

The source root's `index.html` opens the manual app. The generated `dist/site/index.html` is the separate Korean product website. English starts at `dist/site/en/index.html`. Both work directly from disk and at a nested static hosting path. All images, type, interaction code, data and ZIP downloads are local to the site. The browser reads a selected ZIP locally to verify it. The office interaction plays back measured steps and never opens a model connection.

On Windows x64 with the [build prerequisites](../README.md#build-and-test), run the complete release check in PowerShell from the source root.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm verify:release
```

The process uses temporary folders, simulated clients and hidden browser profiles. It does not publish anything. Once it succeeds, the following files are in `dist/`.

| Item | Purpose |
| --- | --- |
| `Plum-Office-source.zip` | The approved source tree under `Plum-Office/`, including tests, notices, bilingual docs and website templates |
| `Plum-Office-win-x64.zip` | The portable Windows build under `Plum Office/` with its runtime libraries |
| `Plum-Office-mac-universal.zip` | Optional macOS 14+ preview for Intel and Apple silicon with a manual web file. Included only when the Mac build is requested. |
| `Plum-Office-site.zip` | Static files with `index.html` at the archive root, including copies of the selected downloads and their SHA-256 files |
| `*.zip.sha256` | Expected digest for each ZIP, followed by two spaces and its filename |
| `site/` | The tested website extracted for local inspection or static hosting |

`pnpm test:site` rechecks the extracted site. `pnpm package:site` rebuilds the site only when the matching source, Windows ZIP and hash files are present. A changed source, mixed Windows assets or an edited output can stop this step. Keep hand edits in [site/](../site/page.cjs) and rerun the full release check after a change. The build checks a second source ZIP for byte equality on the same host. It does not promise an identical Windows executable on a different computer.

### Optional source-only site

With the current source ZIP and its digest in `dist/`, run `pwsh -NoProfile -File scripts/package-site.ps1 -SourceOnly`. This builds and verifies `dist/site-source/` and `dist/Plum-Office-site-source.zip` separately from the desktop site. It includes one download, the source ZIP with the manual browser app. There are no Windows or Mac application packages. Run `node scripts/test-site.cjs dist/site-source --source-only` to recheck it. Deploy only the contents of this directory to a clean destination. Files left over from a previous deployment could remain accessible.

### Check the interactive tour

After changing the app layout, run `node scripts/screenshots.cjs` before packaging the source. This uses a simulated connection in a clean browser. It captures each full view at 2× and each detail at 5× directly from the same app layout in both languages. Review the frames before packaging.

Open either language version and start at `#workflow`. Scroll down through the four recorded steps, then back up. Pick a team to pause at its details. If the diagram would not fit below the header, or the device requests less motion, use the numbered steps. At `#tour`, switch between a detail and a full screenshot, open it, then try the arrow keys and Escape.

At `#skills`, connect the example to a second assignment and include the reference. The count per assigned task changes from 1,809 to 9,850 characters. Turning the skill off sets it to zero and preserves the selection. The demo uses names and lengths from a local import of `vercel-labs/agent-skills` at `18e8440`. Its controls change the current page only. Copying the example places text on the clipboard. The page never runs the command, fetches a repository or installs the skill.

At `#numbers`, compare the reading night with all three tasks. Confirm that estimates stay separate from reported charges. At `#download`, test each archive against its expected hash. Run `node scripts/test-site.cjs dist/site` to check these paths offline, including narrow screens, scroll reversal, keyboard focus and an altered download.

### Include the optional Mac preview

For the combined check on Windows, install Go 1.25+, Python 3.11+, Zig 0.15.2 and rcodesign 0.29.0. Put the tools on PATH or set `PLUM_GO`, `PLUM_PYTHON`, `PLUM_ZIG` and `PLUM_RCODESIGN` to their full paths. After the locked dependency install, run these two commands.

```powershell
pnpm exec playwright install webkit
pnpm verify:preview
```

This includes the preview ZIP and its checksum in the site. To rebuild only the matching site with that download, run `pwsh -NoProfile -File scripts/package-site.ps1 -WithMac`. Without the switch, the generated site omits the Mac download. The app is ad hoc signed, lacks Apple notarization and needs a native [smoke test on macOS](macos.md). Keep this limitation visible to testers. The web file uses manual handoff only.

## Before any upload

1. Review the [public file list](../scripts/source-files.txt), [third-party notices](../THIRD_PARTY_NOTICES.md), [release notes](../CHANGELOG.md) and all six fictional [outputs](outputs.json). The site makes these public inside the downloads. Keep real account, project and diagnostic data outside the published tree.
2. Review the provider terms for the planned distribution. In particular, [Anthropic's conditions for offering Claude Code](https://code.claude.com/docs/en/legal-and-compliance#can-customers-offer-claude-code-in-their-products) address commercial terms, the unchanged official client, sign-in methods and direct end-user billing. Confirm applicable agreement and distribution rights with the project owner. The MIT license covers the project code only.
3. For the RC4 desktop preview, use `dist/site/` from the build with `-WithMac`. Verify the Windows, Mac and source ZIPs against the corresponding GitHub release assets. Keep the unsigned Windows warning and the Mac preview limits next to the buttons in both languages. The Mac has an ad hoc signature only, lacks notarization and has not been tested on a physical Mac.
4. Inspect both languages and the downloads. Keep a trusted copy of all release digests separately. A matching checksum alone cannot identify the publisher. Keep the previous verified site as a rollback target.
5. Confirm repository owner, visibility, license and approval for both the source and website. No upload or deployment step runs in the included [checks workflow](../.github/workflows/check.yml).

## Video tour

The hosted site adds a `tour/` directory for two silent recordings of the verified source-only site. Keep the recordings separate from the source ZIP. Use `node site/tour.cjs <empty-directory> <ko.mp4> <en.mp4>` to prepare the contents of `tour/`. Check the language links, scenes, download and replay controls before publishing. The interactive product walkthrough also works without the recordings.

## Optional GitHub Pages release

After approval, use the contents of the clean source ZIP's `Plum-Office/` folder as the source repository root. For desktop downloads, put **only the contents of `dist/site/`** on a dedicated publishing branch such as `gh-pages`. Choose `dist/site-source/` only when intentionally publishing the browser app and source alone. Preserve `.nojekyll`, both index files, `404.html`, `assets/` and `downloads/`. The site needs only a static file host. The optional [video tour](#video-tour) lives next to the packaged pages. Never publish the parent checkout or the entire `dist/` directory.

In repository **Settings → Pages**, choose **Deploy from a branch**, the publishing branch, and **/(root)**. Follow [GitHub's publishing source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [entry file and .nojekyll instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site). The published site may be accessible to anyone.

After the host confirms a deployment, visit the root and English page, follow a link directly to `#outputs`, switch language, download each offered archive and check the hashes against the trusted copy. If a bundle is stale, restore the preceding approved static tree together with its matching downloads. This repository's offline tests simulate a nested path and cannot confirm a live deployment.
