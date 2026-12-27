# Community guides

Plum Office includes 20 bilingual guides adapted from six open-source projects. Each guide adds a specific check to an existing team task. Eleven are recommended by default, one per team. Nine are optional.

**한국어 안내** · 11개 팀의 기존 업무에 맞춰 공개 스킬의 핵심 절차를 한국어와 영어로 다시 작성했습니다. 기본 추천 11개와 선택 항목 9개가 있습니다. 원문에 나온 외부 서비스 연결이나 프로그램 설치는 포함하지 않습니다. 아래 표의 링크에서 검토한 원문을 확인할 수 있습니다.

The table documents only the built-in summaries. To import a separate package, follow [Install a shared skill](guide.md#install-a-shared-skill). 이 표는 내장 참고 지침 목록입니다. 내려받은 원문과 파일은 [스킬 설치 · 관리](guide.ko.md#공유받은-스킬-설치하기)에서 다룹니다.

## How the guides work

Each entry pairs one team with one existing skill. For example, **Office · Meeting notes** already collects decisions and action items. The guide also asks for the reason behind each decision, remaining disagreements and the latest agreed deadlines. It does not affect an ordinary quick question.

The [catalog](../community.js) contains short Korean and English instructions and source metadata. Plum Office can use those instructions offline for a manual handoff. When a connected model handles a matching task, the extra text can count toward input usage. A guide does not give the model tool access, fetch a remote skill or install software.

## Recommended guides

| Team and task | Pinned source | What the adaptation adds | Left out |
| --- | --- | --- | --- |
| Design · Interface design | [workspace](https://github.com/Leonxlnx/taste-skill/blob/033b4aa63209158a6a8dd90c8a20bc2e782efbca/skills/taste-skill/subskills/workspace/SKILL.md) | Preserve selection and keyboard focus through failed saves and empty filters. | Asset tools and supporting scripts |
| Research · Competitive analysis | [competitor-analysis](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/pm-market-research/skills/competitor-analysis/SKILL.md) | Compare substitutes for one job and identify evidence that would overturn a proposed advantage. | Forced competitor counts and live searches |
| Office · Meeting notes | [summarize-meeting](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/pm-execution/skills/summarize-meeting/SKILL.md) | Pair decisions with their reasons and preserve the latest agreed owners and dates. | External searches and automatic file creation |
| SEO · Page audit | [seo-audit](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/seo-audit/SKILL.md) | Check indexing blockers before page copy. Separate clues in markup from confirmed ranking data. | Live site inspection and account access |
| Marketing · Landing page copy | [copywriting](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/copywriting/SKILL.md) | Put proof next to the main promise and name the outcome on the button. | Hidden project context and invented proof |
| Ads · Ad copy | [ad-creative](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/ad-creative/SKILL.md) | Turn a documented hesitation into an opening and vary one motivation at a time. | Ad account access, media generation and spending |
| Social · Social posts | [social](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/social/SKILL.md) | Retell a documented scene for each audience with a concrete ending. | Scheduling tools and publication |
| Automation · Workflow design | [n8n-workflow-patterns](https://github.com/czlonkowski/n8n-skills/blob/f370a6c7085e52ed9749c53820ff495584ecfbf2/skills/n8n-workflow-patterns/SKILL.md) | Trace a sample record, its duplicate key and a safe restart point. | Workflow creation, credentials and execution |
| Growth · Growth experiment | [ab-testing](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/ab-testing/SKILL.md) | Predefine a primary outcome, a guardrail and when to stop. | Fixed sample sizes and external calculators |
| Expert · Risk review | [pre-mortem](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/pm-execution/skills/pre-mortem/SKILL.md) | Work back from failure and distinguish blockers from concerns to revisit. | External polling and arbitrary deadlines |
| Product · Build a website | [frontend-ui-engineering](https://github.com/addyosmani/agent-skills/blob/702dac3bb2282d8c88c003acb15070e21331cd08/skills/frontend-ui-engineering/SKILL.md) | Preserve input during errors and make focus and recovery actions visible. | Framework installation and browser automation |

## Optional guides

| Team and task | Pinned source | What the adaptation adds | Left out |
| --- | --- | --- | --- |
| Ads · Ad performance | [ads](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/ads/SKILL.md) | Define a conversion window and handle zero conversions explicitly. | Account changes and budget adjustments |
| Growth · Conversion review | [onboarding](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/onboarding/SKILL.md) | Measure first success and repeat use separately. | Automated messages and analytics integrations |
| Research · Customer feedback | [customer-research](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/skills/customer-research/SKILL.md) | Distinguish frequent problems from rare blockers without double counting customers. | External collection and personal identifiers |
| Expert · Final review | [verification-before-completion](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/verification-before-completion/SKILL.md) | Match each completion claim to an observed check, including checks still missing. | Mandated shell commands and repository changes |
| Automation · Data mapping | [n8n-error-handling](https://github.com/czlonkowski/n8n-skills/blob/f370a6c7085e52ed9749c53820ff495584ecfbf2/skills/n8n-error-handling/SKILL.md) | Route invalid input separately from temporary failures and bound retries. | Live workflow changes and sending logs |
| Office · Document writing | [create-prd](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/pm-execution/skills/create-prd/SKILL.md) | For product documents, describe first-release scope, exclusions and unknowns. | Mandatory long forms and external searches |
| Automation · Test plan | [test-scenarios](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/pm-execution/skills/test-scenarios/SKILL.md) | Pair each step with an observable result, including boundary values and retries. | Test execution and issue creation |
| Product · Implement a feature | [spec-driven-development](https://github.com/addyosmani/agent-skills/blob/702dac3bb2282d8c88c003acb15070e21331cd08/skills/spec-driven-development/SKILL.md) | Define data contracts and error ownership between independently testable units. | Forced setup, file generation and tool calls |
| Design · Usability review | [accessibility-engineering](https://github.com/addyosmani/agent-skills/blob/702dac3bb2282d8c88c003acb15070e21331cd08/skills/accessibility-engineering/SKILL.md) | Check keyboard access and naming. Flag observations that require a screen reader. | Audit scripts and certification claims |

## Source review

The review covered the selected `SKILL.md` files and each repository's root `LICENSE`. The files were matched against their Git tree entries at the commits below. Each catalog entry records the upstream repository, full commit, relative path and SHA-256 digest of the original file bytes. The digest identifies the reviewed source. It does not cover the rewritten guidance.

The selection favors instructions that produce an observable result from the supplied material. Directives to read hidden files, run scripts, load other skills, contact services or change accounts were excluded. No upstream code, assets, reference packs or integrations are needed. The source projects have not been evaluated as installed software.

## Changing a guide in the source

1. Locate the corresponding `team` and `skill` in [community.js](../community.js). Keep the stable ASCII `id` and the existing [planner](../planner.js) key when editing the text.
2. Edit `titleKo`, `titleEn`, `ko` and `en` together. Keep the same intent in both languages. Test the guide on a matching request and an unrelated one. Check that the output still follows the requested format.
3. For an upstream update, review the new file and license at a full commit. Compare the raw bytes with that commit's Git blob. Update `source`, `ref`, `path` and `digest` together. Compute SHA-256 before changing line endings. A local wording change alone leaves those source fields intact.
4. Update this table and the attribution below. Check that every entry maps to a valid team and task and that no two entries target the same pair. Run the project's offline tests. Include these MIT notices with distributed copies of the adaptations.

## Upstream notices

The source links above point to the exact skill files used. Expand a repository below for its complete MIT license and attribution. The permission notices apply to the corresponding upstream materials and their adaptations.

<details>
<summary>coreyhaines31/marketingskills · Copyright (c) 2025 Corey Haines</summary>

[Reviewed commit](https://github.com/coreyhaines31/marketingskills/commit/52e78c716af775e50b80f72025413872aa0b09b5) · [License at this commit](https://github.com/coreyhaines31/marketingskills/blob/52e78c716af775e50b80f72025413872aa0b09b5/LICENSE)

```text
MIT License

Copyright (c) 2025 Corey Haines

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

<details>
<summary>Leonxlnx/taste-skill · Copyright (c) 2026 Leonxlnx</summary>

[Reviewed commit](https://github.com/Leonxlnx/taste-skill/commit/033b4aa63209158a6a8dd90c8a20bc2e782efbca) · [License at this commit](https://github.com/Leonxlnx/taste-skill/blob/033b4aa63209158a6a8dd90c8a20bc2e782efbca/LICENSE)

```text
MIT License

Copyright (c) 2026 Leonxlnx

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

<details>
<summary>obra/superpowers · Copyright (c) 2025 Jesse Vincent</summary>

[Reviewed commit](https://github.com/obra/superpowers/commit/522986dabe61efd8bee711a6ffe30df679cf6195) · [License at this commit](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/LICENSE)

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

<details>
<summary>czlonkowski/n8n-skills · Copyright (c) 2025 Romuald Członkowski</summary>

[Reviewed commit](https://github.com/czlonkowski/n8n-skills/commit/f370a6c7085e52ed9749c53820ff495584ecfbf2) · [License at this commit](https://github.com/czlonkowski/n8n-skills/blob/f370a6c7085e52ed9749c53820ff495584ecfbf2/LICENSE)

```text
MIT License

Copyright (c) 2025 Romuald Członkowski

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

<details>
<summary>phuryn/pm-skills · Copyright (c) 2026 Pawel Huryn</summary>

[Reviewed commit](https://github.com/phuryn/pm-skills/commit/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef) · [License at this commit](https://github.com/phuryn/pm-skills/blob/9af7bfd0bc47fdad43c2eaa7a43cd13918e7aaef/LICENSE)

```text
MIT License

Copyright (c) 2026 Pawel Huryn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

<details>
<summary>addyosmani/agent-skills · Copyright (c) 2025 Addy Osmani</summary>

[Reviewed commit](https://github.com/addyosmani/agent-skills/commit/702dac3bb2282d8c88c003acb15070e21331cd08) · [License at this commit](https://github.com/addyosmani/agent-skills/blob/702dac3bb2282d8c88c003acb15070e21331cd08/LICENSE)

```text
MIT License

Copyright (c) 2025 Addy Osmani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>
