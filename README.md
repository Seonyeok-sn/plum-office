<div align="center">

<a href="https://plumspace.github.io/plum-office/en/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/plum-office-dark.svg">
    <img src="docs/brand/plum-office-light.svg" width="464" alt="Plum Office">
  </picture>
</a>

<p><strong>Plan the work once.</strong> Give the same AI team a new brief next time.</p>

<p>
  <a href="https://github.com/plumspace/plum-office/releases/tag/v1.0.0-rc.4"><img src="docs/brand/release.svg" alt="Preview v1.0.0-rc.4"></a>
  <a href="LICENSE"><img src="docs/brand/license.svg" alt="MIT license"></a>
  <a href="https://plumspace.github.io/plum-office/en/"><img src="docs/brand/site.svg" alt="Plum Office website"></a>
  <a href="README.ko.md"><img src="docs/brand/locales.svg" alt="English and Korean"></a>
</p>

<p>
  <strong><a href="https://plumspace.github.io/plum-office/en/">Website</a> · <a href="https://plumspace.github.io/plum-office/en/#download">Download the app</a> · <a href="https://plumspace.github.io/plum-office/tour/en/">Video tour · 27s</a> · <a href="CHANGELOG.md">Changelog</a> · <a href="https://github.com/plumspace/plum-office/releases">Releases</a> · <a href="SECURITY.md">Security</a></strong>
</p>

<p><a href="README.ko.md"><strong>한국어</strong></a> · <a href="docs/guide.md">User guide</a> · <a href="docs/measurements.md">Usage study</a> · <a href="CONTRIBUTING.md">Contributing</a></p>

<a href="https://plumspace.github.io/plum-office/en/#tour">
  <picture>
    <source media="(max-width: 720px)" srcset="docs/images/handoff-detail-en.png">
    <img width="1200" src="docs/images/handoff-en.png" alt="Plum Office desktop showing Design, Marketing and SEO handing a reading night page to Product">
  </picture>
</a>

<sub>Desktop view with simulated replies. Select the image to follow the handoff.</sub>

</div>

---

**Plum Office** is a workspace for splitting a request between AI assistants, comparing drafts and reusing the plan. **The browser app uses copy and paste.** Use the desktop app to run assignments through your own signed-in Codex, Claude Code or Antigravity clients.

## Why Plum Office?

- **Ask a quick question.** Send a small task straight to one assistant.
- **Coordinate a team.** The CEO planner assigns the parts. Review each prompt, model and reasoning level before the teams start. Follow the draft across the office floor.
- **Repeat the work.** Save the assignments and order. Start with fresh material and leave old conversations and files behind. Compare calls and tokens between runs.

## Download the desktop preview

| Download | Before opening |
| --- | --- |
| [Windows 10/11 x64 · ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-win-x64.zip) | **Unsigned.** Requires .NET Framework 4.8 and WebView2. Extract the entire ZIP and open `Plum Office.exe`. |
| [macOS 14+ · Apple Silicon and Intel · ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-mac-universal.zip) | **Not tested on a physical Mac.** Ad hoc signature only. No Developer ID signature or Apple notarization. See the [Mac guide](docs/macos.md). |

Check the SHA-256 on the [download page](https://plumspace.github.io/plum-office/en/#download). Keep operating system protections enabled. If macOS cannot verify the developer, use the included `Plum Office Web.html` for manual handoff.

## Try one request

1. Extract the [source ZIP](https://github.com/plumspace/plum-office/releases/download/v1.0.0-rc.4/Plum-Office-source.zip) and open `Plum-Office/index.html` in desktop Chrome or Edge. No installation or API key is needed for the browser app.
2. Enter your request, review the plan and choose **Manual**. Copy a team prompt to your preferred assistant and paste the reply back.
3. Save the workflow from the room menu to reuse these assignments on a new brief.

Browser and desktop profiles store data separately. To build locally, see [Build and test](#build-and-test).

| Choose | Best for | Calls |
| --- | --- | --- |
| Quick question | A short answer with low reasoning effort | One direct call when connected |
| CEO routing | A new task involving several specialists | One plan, 1–11 team calls, up to three more for review and revision |
| Workflows | Running the same process on fresh material | One per saved step, no new planning call |
| Compare answers | Judge two drafts as A and B, choose a winner or combine paragraphs | Two if run automatically |
| Local rules, One team or Team handoff | Inspect assignments locally and use a manual or connected path | Manual prompts make no model calls in Plum Office |

**Enter follows the action beside the input.** Ctrl+Enter previews a request. Shift+Enter inserts a line. Outside text fields, Ctrl+I starts a request and Ctrl+K opens search.

Mac keyboards use **⌘** for new requests, search and previews.

### Install a shared skill for a team

1. In **Teams and skills**, choose a team and assignment. Open **Install & manage**. Paste `npx skills add owner/repo --skill name`, a public GitHub URL or a skills.sh link and select **Find**. For a local copy, choose **Folder** or **SKILL.md**.
2. Inspect the files, then choose the teams and assignments. **Prompt** shows the body and any reference documents you selected. **Install & link** saves a copy to this Plum Office profile.
3. In **Installed**, switch a skill off, link another team, compare versions or uninstall. See the [skill guide and limits](docs/guide.md#install-a-shared-skill).

![Review a package and choose the assignments that receive its text](docs/images/skills-en.png)

Plum Office reads the command as a repository and skill selector. Only an explicit lookup contacts GitHub. Shell commands and bundled scripts never run. Enabled skill text adds to the input of matching steps. The [20 built-in guides](docs/community.md) are short summaries of reviewed sources.

Switch a team off to pause routing while preserving its settings. **Edit team → Remove team** clears personal guides, model pins and links. Restore a built-in team with defaults or free a custom slot while keeping past conversations. You can add up to six teams. A single plan still supports up to 11 departments.

### Try a workflow without sharing a conversation

The optional [workflow file](docs/workflows.en.json) contains three reusable assignments. **Local data → Choose file** opens an import preview. Expand a name to inspect every step. The file contains no conversations, and importing it makes no calls. Open **Workflows** to use it with your material. The download icon saves just one assignment under a new name. [How to reuse and share workflows](docs/guide.md#share-one-workflow).

## From a brief to a page

[Moonlit bookshop](docs/images/reading-night-en.png) · [Letterpress poster](docs/images/reading-paper-en.png) · [Standalone HTML source](site/reading.cjs)

These are hand-designed examples for the product tour. The [original model replies](docs/outputs.json) remain separate from these designs.

Ask for a page announcing a bookshop reading. Design can plan the layout while Marketing writes the introduction and SEO prepares the search description. Product receives those three results and builds one HTML document.

1. **Check the plan.** The planning call already used your account. Open **Edit plan** to inspect prompts, change assignments and check which services may receive text. Applying changes makes no call.
2. **Approve and follow the handoff.** Up to three calls can run at once across rooms. Select a team to inspect its work. If a branch fails before a final answer, review the remaining steps and retry eligible work without rerunning completed branches.
3. **Keep the result.** Edit text, export Markdown or inspect the static HTML preview. Exported HTML may contain active code. Read it before opening it elsewhere.
4. **Keep the method.** Select **Save workflow** in the room menu. Supply a new event next time. The same four teams now use four initial calls instead of five, before reviews or retries. Prior prompts, files and replies stay behind. Token totals and charges depend on the actual work.

[Review screen](docs/images/approval-en.png) · [Edit a plan](docs/images/editor-en.png) · [How scheduling works](docs/architecture.md)

## What did reuse change?

We ran three fictional jobs in **1.0.0-rc.1** through a signed-in Codex CLI, once with CEO planning and once with the saved workflow. In RC4 we replayed the recorded responses offline. Nine of the 17 prompts have changed, so the figures describe the earlier run. In **Usage → Compare runs**, pick two requests to see their calls, reported token counts and any attributable prices side by side.

| Three pairs · December 27, 2026 | First runs | Reuse | Change |
| --- | ---: | ---: | ---: |
| App calls | 10 | 7 | −30.0% |
| Reported tokens | 174,969 | 114,934 | −34.3% |
| Standard API equivalent | $0.2255947 | $0.0938861 | −58.4% |
| Actual bill | Unknown | Unknown | — |
| Tasks meeting the checked requirements | 3/3 | 2/3 | One missed length cap |

All 17 calls omitted amounts. Rates use the requested models and measured cache reads. The order was fixed. The second HTML page exceeded its 1,800-character limit by 29. A clear character cap now appears in the editor.

[Read the study and its limits](docs/measurements.md) · [Inspect the 17 calls](docs/measurements.csv) · [Read the six outputs](docs/outputs.json) · [See the comparison screen](docs/images/comparison-en.png)

## Connections and limits

The 11 default teams use 58 built-in task instructions. The host requests text-only execution with tools disabled. The teams work from supplied material and model knowledge. They cannot browse, deploy a site, control other apps or write to a repository through this interface.

| Optional client | Compatibility |
| --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | Use **Codex CLI default** if named models are unavailable. It omits the model argument while keeping isolated configuration. |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | The client must support restricted print mode. [Provider conditions for products running Claude Code](https://code.claude.com/docs/en/legal-and-compliance) apply separately. |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | Only supported Gemini families with all three effort levels reported by the CLI appear. |

Plum Office checks known executable locations and publisher signatures. Each user authenticates with the official clients. There is no API key field. Sign-in status alone cannot confirm model access or pricing. Client versions, plans and provider rules affect availability.

**Privacy.** Automatic runs send text to selected providers. Planning can include up to 24 room titles and categories, a snippet of the current room and the first 1,600 characters of an attachment. Disable related-room lookup to keep other room titles out. [Review storage, handoffs and limits](docs/guide.md).

**Usage.** The ledger distinguishes reported amounts, estimates at your own rates and unpriced work. Unknown values stay unknown. The optional **Account & device** view can include Codex activity outside this app.

## Build and test

**Windows 10/11 x64** builds are unsigned and need .NET Framework 4.8 and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download). The **[macOS 14+ preview](docs/macos.md)** targets Apple silicon and Intel with an ad hoc signature. Apple notarization and native Mac launch testing are pending. Keep operating system protections enabled.

Use Node.js 24, pnpm 11.25.0 and PowerShell 7.2 or newer. Windows builds also need the .NET Framework x64 C# compiler and WebView2 Runtime. The first build restores a checksum-pinned WebView2 SDK from NuGet. The UI has no runtime npm dependencies.

```sh
pnpm install --frozen-lockfile --ignore-scripts
# If Microsoft Edge is unavailable, install Chromium for the browser tests.
pnpm exec playwright install chromium
pnpm check
```

On Windows x64, run these in PowerShell.

```powershell
pnpm test:host
pnpm package:windows
pnpm test:windows
pnpm package:source
```

To include the Mac preview from Windows, see [the cross-build prerequisites](docs/publish.md) and run `pnpm verify:preview`. For a native build and an offscreen launch check, follow [the Mac instructions](docs/macos.md).

`pnpm verify:release` extracts the source in a temporary directory, restores locked development packages, runs the tests, builds the Windows ZIP, exercises a hidden WebView2 instance and reruns browser tests against the extracted UI. It checks that the source ZIP reproduces on that machine and that the bilingual website serves matching downloads. The three ZIPs, their SHA-256 files and a local `dist/site/index.html` land in `dist/`. [Prepare a static release site](docs/publish.md).

Tests use simulated providers. They do not verify real model availability, output quality or a subscription bill.

[MIT license](LICENSE) for the project code. Fonts, SDK binaries and optional services have [separate terms](THIRD_PARTY_NOTICES.md). This project is independent of the named providers.

AI tools assisted with development, documentation and testing.
