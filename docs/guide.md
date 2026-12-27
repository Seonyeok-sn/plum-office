# Using Plum Office

[한국어](guide.ko.md) · [Home](../README.md) · [Project security](../SECURITY.md)

## Start small

Launch the Windows app or the [macOS preview](#macos-preview). For manual handoff, you can also open `index.html` from the extracted source in a recent desktop version of Chrome or Edge. Pick English or Korean. You can change the language later from the top bar. Existing conversation text keeps its original language.

- **No connection.** Skip setup. Review a request, choose **Manual**, copy one team's prompt to your own assistant and paste its answer back. Review what you copy. Any usage in that assistant belongs to its account.
- **One connection.** In the desktop app, use a supported official CLI installed on your computer. Sign in to the CLI with your own account and check its status in Connections. Try a **Quick question** for one low-effort call. Verify the returned content and usage before using a multi-step plan.
- **Several connections.** Choose which providers to enable. In **Models**, select a planner, a quick model and a maximum number of teams. Leave approval on. Recheck the destination of each step before sharing content between providers.

Use Ctrl+Enter on Windows or ⌘+Enter on Mac to inspect the action first. The button next to the input shows what Enter will do. Some actions dispatch immediately. Shift+Enter adds a line. You can also create an empty room without a model call.

## macOS preview

The universal preview targets macOS 14 or later on Apple silicon and Intel. Extract the ZIP and move `Plum Office.app` to Applications. This build has an ad hoc signature and lacks an Apple Developer ID signature and notarization. If macOS cannot verify the developer, keep your security settings and open the extracted `Plum Office Web.html` for manual handoff. Stop if macOS reports damage or malware. The web file and app use separate storage.

For automatic runs, open the app's **Sign-in guide** and sign in to the official Codex, Claude Code or Antigravity CLI in Terminal. Choose **Check again** in the app and enable the services you need. Keep credentials out of Plum Office. Outside a text field, use ⌘+I for a new request and ⌘+K for search. See the [Mac setup guide](macos.md) for details.

## Choose what a team does

Open **Teams and skills** in the sidebar. The 11 built-in teams have 58 assignments. You can search by team, skill, instruction text or source. Editing these settings makes no model calls. Finish or cancel any running work, pending approvals or manual handoffs before saving changes.

1. Choose **Office → Meeting notes**. Under **Built-in guides**, check whether **Decisions and open issues** suits your notes. Use its switch to include or skip this advice. **Source URL** copies the original file link.
2. Choose **Personal guide → Add guide** and enter up to 800 characters. Try “Make a table of owners, deadlines and missing details.” Select **Save**. You can pause or delete your guide later.
3. Expand **Effective instructions** to see how the guides fit together. Select **Use Meeting notes** to assign the skill to your current request.

The **Built-in guides** filter shows the skills with reviewed additions. The app includes 20 short guides, with 11 on by default. No external skill package runs. See [sources and licenses](community.md). Turning off a skill excludes it and all its guides from routing.

### Install a shared skill

Go to **Teams and skills → Install & manage**. Paste a source and select **Find**. Global search can also open a pasted command in the installer. Typing in search never triggers a lookup.

- `npx skills add owner/repo --skill name` or `npx skills@latest add owner/repo`
- `owner/repo`, a public GitHub repository, folder or SKILL.md link, or a skills.sh skill URL
- **Folder** lists skills already on disk and keeps companion files. **SKILL.md** copies just the selected file. Re-import to pick up local edits.

1. Choose a result. In **Source**, inspect the entry file, supporting documents, code and license. An entry needs a YAML header containing a name and description, followed by UTF-8 instructions.
2. The body is included by default. Select a supporting text file and check **Include** to send it too. Read **Prompt** to spot private details or unwanted instructions. Scripts and binaries stay inert. Skills that depend on tools or shell access only provide the guidance that works as text.
3. Pick a team and assignment. Use **Add link** to cover more than one. Scope a long skill to a specific assignment to keep routine questions short. Turn a skill off to store it for later. Confirm **Install & link** to save.
4. In **Installed**, pause, unlink, check for updates or uninstall a skill. Use **Save changes** after editing assignments. GitHub checks use the same path and keep the installed files until you choose to replace them. The commit button copies a pinned URL. **Copy command** targets the repository's default branch. **Uninstall** deletes the app's copy and links while keeping the original folder and old chats.

A skill can contain up to 128 files and 4 MiB, with 2 MiB per file and 256 KiB for SKILL.md. Enabled skill bodies and references for one assignment can total 40,000 characters. Automatic prompts have a 48,000-character limit including requests, other guidance, attachments and handoffs. Character counts do not measure tokens. You can store a larger skill disabled.

Each installation belongs to this app profile. Plum Office leaves global Codex and Claude Code files alone. `-g`, `-a` and `-y` cannot change the destination or skip review. Chat and workflow exports omit installed packages. Keep original files or pinned URLs for another device.

### Customize the roster (beta)

**Edit team** changes a department's name and role. **Reset team** restores the built-in settings and deletes personal guides for that team. **Add team** creates a department with one dedicated skill. Enter a unique name of up to 20 characters, a one-line role of up to 120 characters and instructions of up to 800 characters.

Switch **Team** off to pause routing without losing your assignment and skill choices. Switching it back on restores those selections. **Archive** and **Restore** work separately for custom teams. Paused and archived teams use one of six custom slots.

**Edit team → Remove team** asks before clearing personal instructions, links and pinned models. Installed files and chat history stay intact. **Removed teams** restores a built-in team with its original settings. Removing a custom team frees a slot. Reusing its name creates a separate team. Edit saved workflows to replace unavailable steps before running them.

## What leaves the device

| Action | Data a connected service can receive |
| --- | --- |
| Start a desktop app or open Connections | Installed clients can check sign-in and Antigravity can list available models before you choose a service. A client may contact its provider. These status checks send no task prompt. |
| Request a CEO plan | Task text, available team names, custom roles, skill names and model options, the first 1,600 characters of the reference, up to 24 room titles with categories and optionally up to 100 characters of the current request history. This call happens before team approval. |
| Check a GitHub source or version | GitHub receives the public repository, revision and file paths. No API key, conversation or local skill files are sent. |
| Approve a team | Its task and enabled instructions, including personal guides, linked skill bodies and selected references, shared goal, reference material, any included previous result and the outputs of required earlier steps. A draft can pass from one service to another. |
| Enable review | A review request with the result and supporting context. The reviewer can request specialist input and one revision. Check the potential providers. |
| Ask for a separate model-based room match | A request excerpt and candidate titles. Enabling context can include short request snippets from the candidate rooms. |
| Check account usage | Selected local client queries for supported account and device totals. Some sources include activity outside Plum Office. |

Pin a destination or choose a new room to narrow the search. In **Models**, turn off related-room lookup to exclude other room titles from automatic planning. Turn off **Include result** to omit earlier content. Imported conversations stay out of routing. Use **Local rules** or a manual handoff to avoid a model-based planning call. A connected team still uses its provider if you send it a task.

The request field accepts 32,000 characters. CEO routing checks a 45,000-character limit for references and the included result. A compiled instruction, including earlier output, can still exceed 48,000 characters. Shorten the material or split the work. A model may impose a lower limit. Characters are not tokens.

## Run, revise and reuse

1. For a new job, **CEO routing** suggests a room, departments and dependencies. Select **Edit plan** to change a team's instructions, model and effort or turn off review for this run. Applying changes does not contact a model. Approval off can start team work directly.
2. In **Office**, inspect the current steps and their handoffs. **Summary** refers to the selected request. If one branch stops, check the pending steps before retrying. A retry can incur fresh usage. Previously completed branches in an eligible plan are reused. Stopping a job cannot undo usage already incurred.
3. Use **Compare answers** for two independent drafts. Pick either draft or combine individual text paragraphs. For HTML, choose a whole document. Changing your choice after editing may discard changes, so keep a copy first. Manual comparison works without two connected models.
4. In **Result**, edit and export text or inspect static HTML. Editing a quick reply updates the displayed answer and what you copy. A clear overall limit such as “at most 800 characters” can show a live count and an overage warning. The count includes spaces, line breaks and HTML tags. Section-specific or ambiguous limits can go unrecognized. Text is never shortened automatically. Scripts and remote resources are blocked in the preview. Review the HTML source before sharing it or opening a saved file elsewhere.
5. From a room menu, **Save workflow** keeps the department, skill, model, effort and order of dependencies. Give it a name that describes the process. Open **Workflows** with fresh input to run it again. Saved steps do not contain prior instructions specific to the job, requests, attachments, answers or an automatic CEO review. Up to 50 workflows fit in a workspace. If a model is unavailable, edit the workflow or use manual handoff.

## Share one workflow

Choose a workflow that uses built-in teams. Workflows with added teams are marked **Local** and stay on this device. The recipient's own skill settings apply when they run a shared workflow.

In **Workflows**, choose the download icon beside the workflow. Review the models, effort and dependencies. Enter a neutral export name. **Save JSON** writes only that name and those steps. The original stays unchanged. Check the file before sending it to someone else. The other person can use **Local data → Choose file** and expand the workflow name before importing. Model access and accounts stay with each user.

To start with a ready-made workflow, use [workflows.en.json](workflows.en.json) from the source archive. The [Korean file](workflows.ko.json) has the same steps with different names. Choose one language. The app translates built-in skill identifiers to the active interface language. You do not need to install any extra skills.

| Workflow | Material to provide | Steps |
| --- | --- | --- |
| Meeting notes to follow-up email | Notes, audience and desired tone | Summarize decisions and owners, then draft the message. No email is sent. |
| Decision memo with a second opinion | Alternatives, constraints and evidence | Check supplied evidence and counterarguments in parallel, then write a recommendation. |
| Event landing page | Date, venue, description and contact instructions | Design, Marketing and SEO deliver to Product for an HTML file. |

These files start with named Codex presets. Review and change models in **Edit workflow** for your own connections, or choose **Manual**. No workflow is installed by default.

## Read usage correctly

**Usage** covers calls recorded by Plum Office. Use its time range and model rows to inspect input, cached input, output and totals. A dash means the source did not report a value. A stopped or failed call may still be billed. Reported amounts take priority, including zero. Set rates in USD per million tokens for an exact model ID to estimate eligible unpriced calls. Ordinary input and separately reported cache writes use the input rate. Cached reads use the cached rate. Reasoning included in output is not added twice. Missing or inconsistent data can leave work unpriced. A rate estimate cannot predict a subscription invoice.

**Account & device** is a separate view. Optional sources can include account limits reported through Codex, recent local Codex usage events from the last seven days and available Antigravity usage. Results can be partial, stale or unavailable. These figures can overlap app calls. Do not add them to the app total. There is no complete cross-device ChatGPT conversation ledger or Claude account quota integration.

### Compare two requests

Open **Usage → Compare runs**. Choose the first request under A and the repeat under B. Use the arrows to swap them. The selectors use the recorded history across rooms, independent of the time window in **This app**. Direct manual handoffs do not appear. A saved workflow and a matching CEO plan can be paired automatically. Confirm the request, inputs and department instructions before drawing conclusions.

- Each run includes recorded attempts for that request. A dash means unknown, incomplete or incomparable. A zero baseline has no percentage change. Provider price coverage indicates how many calls actually reported an amount.
- Expand a team under A or B for that call's input, cache reads and writes, output, reasoning and price breakdown. Check whether the client reported the model ID or the request supplied it.
- The dated standard API and credit equivalents use eligible Codex models only. They fall back to the requested model if the actual ID is missing. API equivalents exclude explicit positive cache writes and inputs over 272,000 tokens. Your optional custom rates are a different estimate. See the [recorded comparison and method](measurements.md).
- Under **Record statement amounts**, enter only a value specifically attributable to a completed request. Choose USD, KRW or credits and save each entry. The app compares matching units. It never allocates a monthly charge. Entries stay in this profile, outside conversation exports. A change to the call list invalidates an old entry. Use **Clear** to remove it.
- **Copy figures** includes amounts you entered. Review those figures before sharing. It omits request text and room titles.

![Comparing two runs with measured token counts](images/comparison-en.png)

## Keep a copy

Open **Local data** and choose **This room**, **Workflows only** or **Export all**. The plain JSON contains submitted requests, step replies and edited results where included. Reference text and earlier context are optional. Sensitive material can remain in titles and answers. Keep private backups outside a public checkout.

Even **Export all** excludes drafts, empty rooms, usage, connections, team and skill settings, personal guides and workflows that use added teams. You can still transfer the conversation as a read-only room. An added team's name remains visible in the transcript. Keep a separate private copy of custom instructions you want to reuse on a different device.

To import, choose a Plum Office JSON file up to 12 MiB and inspect the proposed additions. Existing items are preserved. Restored rooms are read-only records. Workflows are reusable after review. Import alone never sends a request. If the file is too large, export individual rooms or omit references.

Windows stores app data under `%LOCALAPPDATA%\PlumOffice`. An update can reuse that profile. Export first, exit the app and unpack the entire new release in its own folder. Deleting the program files leaves the profile and separate CLI settings in place. Browser storage varies with the browser, file location and privacy settings. Keep an export before moving a folder or clearing site data.

## Client detection on Windows x64

The app checks known locations and the publisher signature. A shell alias, a wrapper script or another copy on PATH does not suffice.

| Client | Checked locations |
| --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`, `%USERPROFILE%\.codex\bin`, native Windows x64 binaries in supported per-user npm layouts, and the shared locations below |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | Supported per-user npm native binary and the shared locations below |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `%LOCALAPPDATA%\agy\bin\agy.exe` and one legacy 1.6.4 location listed in [Providers.cs](../host/Providers.cs) |

The shared locations for `codex.exe` and `claude.exe` are `%USERPROFILE%\.local\bin` and `%LOCALAPPDATA%\Microsoft\WinGet\Links`. Use the official installers and client sign-in. A user-initiated login may open a separate window. Never paste a credential into a prompt.

| Symptom | Check |
| --- | --- |
| App cannot start | Extract the entire ZIP. Keep `runtime` beside the executable. Install the [Evergreen runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download). Close another instance first. |
| Client missing or unverified | Confirm the supported install location and update the official client. Recheck Connections. Manual mode stays available. |
| Connected but no answer | Inspect the failed step, sign-in, account limits and allowed models. Try **Codex CLI default** for Codex. Antigravity needs a supported Gemini family with all three effort levels. A status check never guarantees access to a particular model. |
| A room appears to be locked | Resolve a pending plan, finish an unsent draft, or use another room. Restored rooms stay read-only. If another window changed storage, export any necessary work before refreshing. |
| Missing usage | Confirm the source and time range. Some clients omit tokens or charges. Never treat a missing report as a free call. |

For a reproducible problem, include the app version, operating system and client versions, language and a sanitized sequence of steps. [Reporting guidance](../CONTRIBUTING.md).
