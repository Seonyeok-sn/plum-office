# How Plum Office works

[User guide](guide.md) · [Privacy and security](../SECURITY.md) · [Contributor checklist](../CONTRIBUTING.md)

The UI runs from local files with no frontend build. Open [index.html](../index.html) for manual handoff. The Windows host loads the same assets in WebView2. The [withdrawn Mac build](macos.md) uses a WKWebView over packaged files and a Go helper connected by private pipes. Both bridges add client connections, restricted text execution, account queries and file saving. A website preview has no host privileges.

## One request

```text
Composer → Room selection → CEO plan → Validation → Approval
     │                                              │
     └─ Quick, manual or saved plan                 │
                       │                            │
                       └────────→ Ready steps ←─────┘
                                      │
                        Direct handoffs and author
                                      │
                            Optional CEO review
                                      │
                            Editable final result
```

| Layer | Entry points | Responsibility |
| --- | --- | --- |
| Page | `office.js`, `studio.js`, `rooms.js`, `i18n.js` | Drafts, persistence, request navigation, bilingual controls and results |
| Team settings | `skills.js`, `skill-store.js`, `community.js` | Local switches, bounded edits, active roster and matching instructions with source links |
| Installed skills | `skill-sources.js`, `skill-library.js`, `skill-manager.js` | Resolve public or local files, stage a revision, review its scope and compile selected text |
| Mac host | `macos/native/App.m`, `macos/main.go`, `macos/clients/`, `macos/meter/` | Native file dialogs and keyboard shortcuts, page isolation, client discovery, cancellation and metering |
| Planning | `planner.js`, `director.js`, `executive.js`, `approval.js` | Built-in team instructions, planning contract, task graph, assignment edits and review |
| Other routes | `concierge.js`, `dispatch.js`, `workflows.js`, `workflow-core.js` | Local room handling, direct requests, comparison and reusable assignments |
| Execution | `pipeline.js`, `recovery.js` | Dependencies, progress, cancellation, partial failure and retry |
| Views | `floor.js`, `office-plan.js`, `brief.js`, `executive-view.js` | Office diagram, current-request summary and handoffs |
| Connection | `connections.js`, `host/WorkspacePage.cs`, `host/Bridge.cs`, `host/Providers.cs` | First run, provider status, selected connections, page origin and protocol checks |
| Text runners | `host/TeamRunner.cs`, `host/ClaudeRunner.cs`, `host/AntigravityRunner.cs` | Model and effort allowlists, child process lifetime, response parsing and token reports |
| Metering | `usage-core.js`, `usage.js`, `sources.js`, `host/LocalCodex.cs`, `host/OpenAIUsage.cs`, `host/LocalAntigravity.cs` | Call ledger, optional local rates and separate account or device snapshots |
| Run comparison | `cost-core.js`, `cost-view.js`, `cost.css` | Pair by recorded request and workflow shape. Validate coverage and keep reference, provider and manual amounts separate. |
| Release site | `site/`, `scripts/build-site.cjs`, `scripts/package-site.ps1` | Generate both locales from shared templates, reviewed assets, aggregate usage math and matching ZIPs. No app state or live client access. |
| Portability | `archive-core.js`, `archive.js`, `host/DocumentExport.cs` | Narrow versioned JSON schema, read-only room import and output files |

The default roster has 11 stable identifiers and six custom positions. Pause keeps selections. Removing a built-in resets its settings and it remains restorable. A removed custom team releases its position. Its name and retired ID preserve references in chats and saved plans. New teams use a fresh ID. Usage rows use stable identifiers and retain a fallback for older labels. The planner sees eligible team roles and active assignments. At most 11 departments participate in an initial plan. A saved plan that refers to a disabled assignment cannot dispatch it.

A skill command supplies source coordinates. The importer resolves a GitHub commit, checks the tree and blob identifiers and keeps the selected package in an immutable IndexedDB revision. The local profile holds a small index of names, versions and bindings. A new revision is written before a checked profile update. If another window changed the profile, the staged files are discarded. The previous revision is retired after the switch. Loading the workspace never fetches an update. Missing files pause only the affected assignments.

The package body and selected references enter the same instruction builder used by the CEO's workers, manual handoffs and reusable workflows. Planning sees team roles and assignment names. It gets no package body. The installer never hands shell text or scripts to the native bridge. Shared workflows omit local packages and private team definitions.

The planner supplies bounded data. Its response cannot select an executable, pass command-line switches or define a new tool. The app checks the returned room, team, skill, model, effort and dependencies against the available choices. The initial graph uses only earlier dependencies. All productive branches feed the final author. A rejected plan cannot silently dispatch replacement work. Team limits and model choices affect eligible routes.

Ready steps can run in parallel. A dependent waits for its inputs. The host permits at most three concurrent model jobs across the app. The department prompt contains the shared goal, its assignment, relevant reference material and the results on its incoming edges. A review can accept the result or request one revision, optionally with one helper. The largest configured CEO flow has 15 calls before explicit retries. Approval takes place **after** the planning call.

A saved workflow stores a name and a validated list of steps with backward references. It starts in a fresh room. Its prompts are built again from new input. Plan-specific briefs, earlier results, dynamic review and account details are excluded. A failed eligible run can resume with completed earlier steps retained after the user checks the remaining work.

## State and compatibility

The language preference, room state, workflows, local settings and prices are stored in the web profile. A write compares the last persisted room snapshot and stops on a conflict. Token reports use a separate IndexedDB ledger. A temporary session checkpoint helps pending writes survive page reloads and contains accounting metadata only. A process crash, disabled storage or a full disk can still lose data. Restored transcript rows do not count as new model calls.

The Windows host maps a private virtual origin to local assets. It restricts navigation and host messages to the main page and denies external page requests. Only supported messages enter the bridge. Each provider runs from an isolated working directory with a restricted set of arguments. The Windows host treats CLI responses as data and stops related work on cancellation or shutdown. CLI versions and provider capabilities vary. Offline fixtures test the expected protocols without accessing accounts.

## Maintenance

The cost view groups ledger rows by request ID, including attempts. Statement records are local to the profile. A sorted list of call IDs associates each entered amount and unit with its exact recorded run. A changed set invalidates that amount. The app never imports statements from transcripts. For the archived study, [measurements.cjs](../scripts/measurements.cjs) reads public task counts and the reference table, with no dependency on a user's ledger. The published site contains the six reviewed outputs for the fictional tasks.

- Add both languages for any app-authored text, status, prompt and recovery path. Preserve stable internal keys when translating display labels.
- For new model IDs, update the UI choices, provider capabilities, host allowlists and the offline test matrix together. Never populate a missing usage value from a different model.
- Keep [source packaging](../scripts/package-source.ps1) and [Windows asset checks](../host/package-assets.ps1) aligned. The development dependency tree, provider clients, personal configuration and SDK cache are outside the source archive.
- Before release, test a clean extraction with [the verification script](../scripts/verify-release.ps1). The stage that targets extracted Windows assets redirects browser tests to those files. Pure module tests still use the extracted source tree.
- The Windows executable includes a manifest of expected UI and runtime library digests. It verifies those files before loading the desktop interface. A replacement executable can carry a different manifest. Verify the release source separately.
