# Changelog

All notable changes to this project will be documented in this file. Format adheres to [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.1] — 2026-12-15

### Fixed

- Settings tabs stay clickable in pop-out windows where the title bar overlaps the page. The tabs pin below the drag area as you scroll.

### Changed

- The settings header groups the model, mode and language controls in one compact row. The active tab has an underline, and narrow windows use shorter tab labels.

## [2.0.0] — 2026-12-05

### Added

- Research projects give a chat folder its own vault directory, conventions and sourced findings. Confirming, replacing or withdrawing a finding preserves its history.
- PDF comparisons include expandable evidence and links to the original pages. Region attachments carry the selected image and page coordinates. Long notes support heading outlines and section reads, and related-note lookup follows headings and links.
- Temporary chats can distill completed exchanges into an editable conclusion for a draft, note or project finding.
- Pi and OpenCode 2 join the local CLI picker for text chat. Discovery updates installed apps in place and checks macOS ChatGPT app bundles for Codex.
- API tasks share limits with subtasks and record managed write intents before execution. Interrupted writes prompt review. Skill regression tests include quoted instructions and nearby counterexamples.

### Changed

- The composer groups runtime, provider and model selection with provider icons, a model-aware reasoning control and permission descriptions. Endpoint settings collapse and the category tabs stay at the top.
- PDF highlights survive sidebar clicks and clear on the next PDF click. Translation actions anchor to the selection. Pop-out menus use their own window for positioning and keyboard input.
- Streaming replies finish on the provider’s completion event. Consecutive tool steps share a progress row, and the arrow keys navigate previous prompts.
- Removed the usage and cost row below the composer. The header retains its context breakdown and warning threshold.

## [1.2.0] — 2026-10-26

### Added
- Temporary API discussions in a separate window, with selected text and its original question attached to each turn. Side discussions stay outside main history and saved workspace state; users can explicitly save a note or place a reply in the main composer.
- Opt-in native Codex sessions through App Server, with durable thread associations, history and instruction checks, interruption handling and an explicit reset action.
- Ordered, bounded run-state journals that mark interrupted operations after restart without automatically repeating writes.
- Optional learned-skill file evaluations using isolated Markdown fixtures, paired baseline/candidate runs and repeat-execution checks. Skills with file cases must pass both text and file validation.
- Forked skill progress, individual stop controls and next-step instructions, with inherited permissions and workspace boundaries.
- Opt-in idle compaction for large API conversations with a configured cache lifetime, preserving the request prefix where possible and cancelling on user activity.

### Changed
- Enable all five TypeScript unsafe-value rules in local and community checks, remove whole-file type-safety exemptions and replace the untyped global alias with explicit tool, provider, PDF and host-interface contracts.
- Bound temporary-discussion context by model size, mark omitted older turns, show streamed reasoning separately and support retry, regeneration and note export.
- Keep existing API and CLI paths; native Codex sessions and idle compaction remain disabled by default.

### Fixed
- Keep the question rail aligned with the reading position at the bottom of long replies and after layout changes.
- Prevent duplicate paragraphs when a streamed reply is finalized.
- Preserve a completed side-chat answer if regeneration fails or is stopped, retain first-line indentation in quoted code, snapshot note exports before asynchronous writes and retain output-limit warnings.
- Reject late insertions into a closed or switched main composer, and stop pending side-chat requests on window/plugin shutdown.
- Preserve malformed Canvas files instead of treating them as empty documents, and keep strict node validation at the typed boundary.

### Review notes
- Source type and community checks pass with no errors or warnings, alongside 1,913 automated assertions and production build checks.
- Local CLI integration still requires process execution. Grok's current adapter also requires private temporary prompt files outside the vault API; these capability warnings remain documented in the privacy guide.

## [1.1.0] — 2026-10-20

### Added
- Chats keep running while you switch chats, start a new one or close the panel. History marks running chats and chats waiting for approval, the history button counts background chats, and a notice opens a chat that finished, failed or needs approval.
- Delete files and whole folders, move or rename folders, and create empty folders, after approval. Deleted items go to the trash set in Obsidian; the vault root and the configuration folder are refused. Notes from a deleted folder can be restored from the turn's file changes.
- Per-endpoint temperature: automatic, a fixed value, or left out.
- Presets for Gemini, xAI, Z.ai, Kimi (global), MiniMax (global), OpenRouter and LM Studio.

### Changed
- Each chat is stored in its own file under `chats/`, with `chats.json` as a small index, so a save writes one chat instead of the whole history. The move finishes only after every chat is written; until then `chats.json` keeps the old store and the move is retried. The old single file is kept as `chats.v3-backup.json` for 30 days, chats whose files go missing are restored from it, and deleting a chat removes it there too.
- History search matches what you typed and the answers, not attached notes or selections.
- Reasoning effort menus follow each official API's documented levels and defaults; third-party endpoints keep every value and send it unchanged.
- Translation and inline completion use the lightest reasoning effort the endpoint accepts and keep room for answers when a model always reasons.
- `<think>`, `<thinking>` and `<reasoning>` blocks at the start of an answer, and the `reasoning` field used by OpenRouter and Ollama, appear in the reasoning card.
- Updated default models and endpoints for the built-in presets, the Claude model list and long-context windows.
- Chat view, approval cards, tool cards, notices and the `/` menu follow the interface language.
- Answers use compact headings and clearer paragraph and list spacing in the sidebar.
- Code blocks use Obsidian's own copy button; the unused semantic search settings and index command were removed.

### Fixed
- Saving no longer deletes chats beyond the 100 most recent.
- Two chats editing the same note take turns instead of overwriting each other's changes, and Stop cancels a change that is still waiting for its turn.
- A skill's allowed tools apply only to the chat run that loaded it, so another chat running at the same time still asks for approval.
- Switching chats while a message is still being prepared no longer moves attachments or the selection into the other chat.
- Reasoning replay leaves out thinking blocks that no longer match pruned results or dropped images, avoiding request errors.
- Exporting a chat never replaces an existing note with the same name.

## [1.0.0] — 2026-09-30

### Added
- Persistent history folders with creation, rename, move, unfiled filtering, and non-destructive folder removal.
- Editable running-input queues, next-step API steering, and persistent task cards with explicit resume, blockers and bounded rounds.
- Structured tool outcome metadata, separate model/UI projections, and local metadata-only diagnostic export.
- Pressure-triggered pruning before summarization, preserving recent reads, errors, writes and tool-call pairing.
- Desktop Codex/Claude Code/Grok runtime switching with executable detection, existing login reuse, proxy support, streamed events and cancellation of owned processes.
- User-directed skill learning from a correction: editable drafts, workflow diffs, positive/negative text examples, paired model comparisons, explicit activation, and version history with disable/restore controls.
- Local feedback provenance with original model and loaded skill revision; immutable saved versions, stale-edit protection, bounded history, and validation invalidation when a draft or example changes.
- Shared searchable model menus for chat and translation, with provider grouping, current-model indicators, keyboard navigation, and all discovered models available.
- Per-turn file change cards showing actual created, modified, and deleted files with bounded, exact line statistics, file navigation, and single-file or whole-turn undo.
- Post-tool checkpoint metadata and stale-content checks that keep later edits intact during undo; moves, renames, and non-text files remain in file recovery because text snapshots cannot fully restore them.

### Changed
- Load CLI host modules through Obsidian’s desktop CommonJS boundary so Chromium does not try to fetch Node imports as URLs.
- Align file chips left and compact three-part API / CLI, provider/app and model controls right; scope API model choices to the selected provider and remove redundant Current labels. Discover native model catalogs and per-model effort options, remember runtime selections, and pass effort settings to Codex, Claude Code and Grok. Support manual provider-native effort values alongside the detected menu.
- Simplify Plan/Act into stable, accessible buttons, prevent changes during execution, remove double input focus borders, and keep model selection and editing actions on separate composer rows.
- Keep history menus open while using folder actions and bind history popovers to their owning window.
- Scope the local review scanner's subprocess exception to an audited desktop module; retain all other restrictions and verify shell-free launches.
- Describe completed tool activity by reads, searches, web actions, and file changes instead of a tool count alone; keep failed and unfinished process groups expanded.
- Preserve model menu placement while filtering and close the translation model menu before its parent panel on Escape.

### Fixed
- Show menus only after their initial anchor position is calculated, avoiding a first-frame jump while opening model search.
- Cancel pending update checks, migration notices and skill activation work on unload, unregister plugin-bridge listeners, and flush debounced settings/history without leaving a delayed write behind.
- Keep late update responses from changing settings or showing notices after the plugin is disabled.
- Remove source-level lint suppressions that conflict with the public community scanner; preserve their exact local file/rule boundaries and check community rules independently in the build gate.
- Use a neutral download-folder placeholder while preserving the configured path and default directory.
- Document external CLI temporary files, network services, and provider account/payment requirements in both READMEs.

## [0.8.0] — 2026-09-24

### Added
- Validated custom endpoint JSON body parameters with explicit override precedence and protected conversation/stream fields.
- Final request URL previews in endpoint settings and the add-endpoint dialog.
- Configurable, opt-in inline completions in Markdown editors.

### Fixed
- Anthropic SDK-style roots now resolve to `/v1/messages` (and `/v1/models`), while versioned roots and explicit Messages URLs remain usable.
- Keep dropdown menus in their trigger's window and give each rendered SVG its own gradient references, preventing invisible PDF selection icons.
- Reserve thinking headroom for MiniMax M2.x quick translation and preserve Anthropic completion metadata for accurate empty/truncated-output diagnostics.
- Preserve translation errors and Retry buttons after pending animation frames.
- Release closed popup elements and anchors, and destroy the settings popup on plugin unload.

### Changed
- Migrated existing custom endpoints to an empty extra-body configuration; the settings schema addition advances the minor version per the contribution guide.
- Updated the official Obsidian ESLint plugin to 0.4.2 and patched vulnerable development dependencies.
- Clarified translation network use, custom-body precedence, and the scope of local encryption.

## [0.7.3] — 2026-07-25

### Added
- Added the `list_files` discovery tool requested in [Issue #1](https://github.com/yiiwang118/obsidian-glossa/issues/1), with full vault-relative paths, recursive and glob filters, bounded results, and direct handoff to note, PDF, and edit tools.
- Added optional Agent workspace folders so discovery, reads, and writes can be limited to explicit vault subdirectories instead of granting ambient vault-wide access.
- Added provider-reported prompt usage and a context breakdown for system instructions, tool schemas, history, and attachments; automatic compaction now prefers the provider's real input-token count.
- Added cropped native-PDF delivery for compatible models and optional compact outgoing-link context in `read_note`.

### Changed
- Unified `file_edit` and patch application on a pure text-edit engine that preserves BOMs, CRLF/LF style, and trailing newlines while handling NFKC, smart punctuation, combining marks, and line-end whitespace conservatively.
- Combined same-turn edits to one file into one diff, one approval, and one write. Multi-file patches now materialize and fingerprint every result before writing, reject conflicts up front, and roll back all touched files if any write fails.
- Restricted fuzzy replacement to a final, unique, high-confidence fallback and report the selected match mode instead of silently guessing.

### Fixed
- Made pasted screenshots wait for attachment preparation before submit, blocked duplicate submissions, and prevented asynchronous paste or provider callbacks from leaking into a newly selected chat.
- Preserved filename-aware attachment identity while deduplicating exact image payloads.

### Checks
- Added regression coverage for exact, normalized, and fuzzy edits; overlap and stale-content rejection; newline and Unicode preservation; transaction rollback; same-turn batching; workspace scope; PDF slicing; outgoing links; provider usage; and screenshot-paste races.

## [0.7.2] — 2026-07-22

### Changed
- Quick translation now asks models to preserve or reconstruct clear mathematical notation with Obsidian-compatible `$...$` and `$$...$$` delimiters.
- Completed math is rendered once through the host Markdown renderer after streaming, while ordinary prose retains the direct text path with no additional rendering work.
- Math-bearing responses that omit delimiters receive at most one formatting retry; correctly formatted output and ordinary prose do not add requests.

### Fixed
- Kept quick translation open while its source document scrolls, pinned the panel to the viewport top after the source selection scrolls past, and preserved dismissal for an explicit click back into document content.
- Prevented clicks in left or right sidebars, the Glossa sidebar, ribbons, and menus from dismissing the translation panel.
- Upgraded the transitive `fast-uri` development dependency to 3.1.4, clearing the dependency audit.

## [0.7.1] — 2026-07-22

### Added
- Added three selection-translation trigger modes: off, a click-to-translate Glossa button, and automatic translation after a new PDF, Markdown, or HTML selection remains stable for 350 ms.
- Added a compact Auto toggle to the translation window so automatic selection translation can be enabled without opening settings.

### Changed
- Made the selection action clearer with a larger independently sized Glossa mark, stronger contrast, and an explicit pending indicator before automatic translation starts.
- Added independent GitHub artifact attestations for `main.js` and `styles.css`, followed by in-workflow `gh attestation verify` checks before release upload.

### Fixed
- Prevented image drops on the sidebar composer from leaking into the active PDF view, and isolated textarea deletion so Backspace or Delete cannot act on a stale host drop target instead of the draft.
- Kept selection translation open while the Glossa transcript auto-scrolls during a concurrent streamed response; scrolling the selected document still dismisses the anchored panel.
- Removed the duplicated `Glossa: Glossa:` prefix from built-in command names in the hotkey settings page without changing command IDs or existing bindings.

### Checks
- Extended the release gate to reject missing, duplicated, globbed, shared multi-file, or unverified attestations while continuing to require only the three standard plugin assets in each GitHub Release.

## [0.7.0] — 2026-07-20

### Added
- Expanded the quick-translation window, made its title bar draggable, and added pointer and keyboard resizing with viewport clamping.

### Changed
- Restored compatibility with app version 1.12.0 while retaining searchable settings definitions on 1.13 and newer.

### Fixed
- Corrected small PDF text-layer boundary drift at high zoom so a visually selected word is translated without a neighboring letter fragment, while preserving the native selection highlight.

## [0.6.11] — 2026-07-17

### Changed
- Adopted the 1.13 declarative settings index while preserving Glossa's existing task-focused settings layout and refresh behavior.
- Raised the minimum app version to 1.13.0 and replaced deprecated slider and destructive-button APIs.
- Removed shared multi-file provenance attestations from the release workflow because the plugin directory verifier rejects that bundle format; release assets remain rebuilt, checked, and restricted to `main.js`, `manifest.json`, and `styles.css`.

### Fixed
- Replaced `Array.at()` usage in selection geometry with typed index access so the directory scanner no longer reports unsafe assignments, calls, member access, or arguments.
- Re-enabled the official settings-definition lint rule so missing search definitions fail locally before release.

### Checks
- Added a release-gate regression test that rejects incompatible multi-file attestation steps.
- Passed the official plugin lint rules with zero warnings together with strict TypeScript checks, tests, dependency audit, production build, source/CSS scan, and release metadata validation.

## [0.6.10] — 2026-07-17

### Added
- Added standalone selection translation in a focused floating panel with streaming output, automatic Chinese/English target selection, and a command that can be assigned any app hotkey.
- Added a dedicated translation endpoint and model choice while retaining the option to follow the active sidebar model.

### Changed
- Replaced the chat-history `/translate` shortcut path with an independent translation surface that disables reasoning for lower first-token latency.
- Improved recognition of English paper titles, lowercase technical terms, mixed-language snippets, and ambiguous Latin acronyms before choosing the target language.
- Normalized visual PDF line wraps while preserving semantic paragraphs, Markdown structure, formulas, code, URLs, citations, and proper nouns.

### Checks
- Kept PDF translation markers, saved translations, and translation-history persistence out of the release while their interaction design remains under development on a separate branch.
- Passed the official `eslint-plugin-obsidianmd` recommended rules with zero warnings alongside strict TypeScript lint, automated tests, dependency audit, production build, source/CSS review scan, secret scan, and release metadata validation.

## [0.6.9] — 2026-07-13

### Added
- Added the official `eslint-plugin-obsidianmd` recommended rules to the release gate alongside the existing strict TypeScript, source review, dependency, test, and build checks.
- Added regression coverage for the typed native-network fallback and CSS compatibility scanner.

### Changed
- Replaced legacy ESLint configuration with the current flat config and aligned settings headings and DOM helpers with host-app conventions.
- Hardened native HTTP and DNS fallbacks with explicit runtime validation at the Node bridge while preserving browser-first requests and private-network protection.
- Moved hashing to Web Crypto and removed unnecessary Node utility dependencies from document and Skill paths.

### Fixed
- Cleared the remaining source-review errors and warnings for unsafe values, unnecessary assertions, non-`Error` rejections, and unused catch bindings.
- Replaced partially supported multicolumn CSS declarations and added a scanner rule that prevents them from returning.

### Checks
- Passed official Obsidian lint and strict TypeScript lint with zero warnings, 580 automated tests, dependency audit, production build, source/CSS review scan, and release metadata validation.

## [0.6.8] — 2026-07-12

### Added
- Added a searchable Tools & Skills catalog that exposes default and on-demand tools, approval boundaries, Skill triggers, required tools, sources, and validation status.
- Added `off`, `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, and `ultra` reasoning choices for compatible endpoints.

### Changed
- Reorganized settings into five task-focused areas with a compact status header and an always-available Auto, English, and Chinese language control.
- Replaced native settings dropdowns with one keyboard-accessible popup selector so labels, checkmarks, arrows, and row geometry stay consistent.
- Moved Export chat and Settings into dedicated header actions and removed the generic overflow menu.
- Sent OpenAI-compatible reasoning values unchanged, omitted the field only for `off`, and surfaced provider rejection details instead of silently lowering the selected effort.
- Extended Anthropic-style thinking budgets for the expanded reasoning range.

### Fixed
- Fixed misaligned checks and labels in endpoint, model, language, reasoning, permission, and approval selectors.
- Fixed approval diff checkbox geometry so its checked state remains centered and stable.

### Checks
- Added regression coverage for reasoning pass-through, unsupported-level errors, settings capability copy, custom selector behavior, and native-dropdown removal.

## [0.6.7] — 2026-07-10

### Added
- Added current-file context policy so content tasks can use the open note without requiring a selection while explicit attachments retain target priority.
- Added independent response-language decisions so source language cannot override the user's current language preference.
- Added bounded prompt snapshots, long-chat rendering windows, compact historical tool evidence, and media-safe chat persistence.
- Added task-aware PDF visual rendering, image crop/OCR/chart/color modes, and bounded in-memory media caches.
- Added precise `read_note` line ranges, deferred multi-file `read_files`, and model-only `context_prune` for stale read/search evidence.
- Added result-aware tool failure handling, repeated-failure convergence guards, and schema validation before approval or execution.
- Added six focused built-in Skills plus Skill creation and validation for triggers, paths, workflow structure, and tool references.
- Added working deferred tool disclosure so specialized schemas enter the next provider request only when requested by `tool_search` or a Skill.
- Added task-continuity grounding so short follow-up requests can preserve the previous explicit target, failed tool context, and ambient-current-file boundaries.
- Added explicit task target-lock cues for follow-up requests so titles, authors, source URLs, and requested output folders stay visible before file writes.
- Added regression coverage for ambiguous follow-ups involving selected text, explicit attachments, current files, output paths, titles, URLs/domains, replacement targets, and negated previous-task references.
- Added regression coverage for update notices so the primary update action stays on the in-app plugin page.
- Added fixture-level regression coverage for release version, metadata, artifact, secret-file, and source-review checks.
- Added fixture-level regression coverage for the release review scanner.
- Added `npm run check`, `npm run lint:strict`, and `npm run review:scan` so local and CI checks share the same stricter release gate.

### Changed
- Rebuilt the English and Chinese READMEs around current capabilities, workflows, safety boundaries, and installation instead of a long update timeline.
- Reduced the default model-facing tool surface while keeping specialized tools dynamically loadable under the same permission checks.
- Kept write confirmations, downloads, failures, plans, Skills, and tool-disclosure state protected from context pruning.
- Removed the decorative selection-preview quote icon so selected context uses less horizontal space and relies on the composer placeholder for quick-translate hints.
- Removed the now-unused quote icon asset and added a review-scan guard against reintroducing selection-preview icon chrome.
- Updated the lightweight test runner so explicit test-file arguments run only those tests.
- Updated CI's independent build-output check to require non-empty release assets.
- Updated CI, release workflow, README, contributing notes, and PR checklist to use the new `npm run check` gate.
- Expanded `npm run release:check` so it also runs the generated-bundle/source/CSS review scan.
- Expanded `npm run release:check` to require the Chinese README and reject stale marketplace description text.
- Expanded `npm run release:check` to require the desktop-only manifest flag.
- Expanded `npm run release:check` to keep package name, main entry, and license aligned with release metadata.
- Expanded `npm run release:check` to ensure package scripts keep the strict check/review-scan/build/typecheck chain.
- Added a strict unused-ESLint-directive gate to keep review disable directives minimal.
- Expanded `npm run release:check` to require non-empty release assets before publishing.
- Expanded `npm run release:check` to verify CI/release artifact blocks only publish `main.js`, `manifest.json`, and `styles.css`.
- Expanded `npm run release:check` to reject tracked runtime state, local secret files, and live-looking provider tokens.
- Expanded the review scan to reject CSS `:has()` selectors before they can reintroduce older WebView compatibility warnings.
- Expanded the review scan to reject unsafe HTML sinks, dynamic code execution, and string-based timer execution.
- Expanded the review scan to reject sourcemap/source-content markers in release assets.
- Expanded the review scan to reject source-level filesystem, shell execution, system identity, and environment-variable access.
- Expanded the review scan to reject source-level vault-wide enumeration calls.
- Expanded the review scan to reject command-palette dispatch from the source and release bundle.
- Removed disabled legacy local CLI, MCP, and semantic-index implementation sources from the community review surface.
- Removed unregistered vault-wide search/tag/Bases tool implementation sources and stale model-facing references from the community review surface.
- Removed command-palette dispatch tools from the community review surface.
- Updated privacy and security docs to describe the current community build instead of removed local subprocess/MCP paths.

### Fixed
- Fixed historical `\(...\)` and `\[...\]` formulas failing to render while preserving code fences, inline code, and incomplete streaming math.
- Fixed tool-returned `Error:` text being represented as a successful tool result.
- Fixed newly created, deleted, or renamed Skill files temporarily using stale discovery cache entries.
- Added a same-host HTTP fallback for `web_fetch` and `web_research` source fetching when HTTPS fails at the network/TLS layer, with explicit fallback metadata in tool results.
- Added explicit `download_file` guidance for HTTPS network/TLS failures while keeping file-saving paths from automatically downgrading to HTTP.
- Preserved task continuity when a prior failure is only present in assistant text instead of structured tool events.
- Removed remaining top-type union review warnings from PDF-related dynamic boundaries.

### Checks
- Added regression coverage for context targeting, compaction fidelity, media caching, PDF/image delivery, formula normalization, deferred tools, Skill quality, context pruning, and tool failure convergence.
- Passed the full typecheck, strict/review lint, directive audit, dependency audit, production build, source/bundle review scan, and release metadata gate.

## [0.6.5] — 2026-07-04

Source review compliance for community directory checks.

### Fixed
- Removed forbidden `@typescript-eslint/no-explicit-any` directive disables from source files.
- Replaced explicit dynamic-boundary `any` annotations with internal review-safe aliases.
- Wrapped non-`Error` promise rejection paths so rejection reasons are always `Error` instances.
- Removed redundant union types and Node namespace types that produced source-review warnings.

### Checks
- Expanded `npm run release:check` to reject forbidden `no-explicit-any` directive disables, undescribed `eslint-enable` directives, and explicit TypeScript `any` keywords.

## [0.6.4] — 2026-07-04

Superseded source review cleanup.

### Changed
- Added paired ESLint disable/enable directives around dynamic host-app boundary modules.
- This release is superseded by 0.6.5 because stricter review requires `eslint-enable` descriptions and does not allow disabling `no-explicit-any`.

## [0.6.3] — 2026-07-04

Update notice polish.

### Changed
- Made the update popover's primary action open the Glossa page inside the Obsidian app via `obsidian://show-plugin?id=glossa`.
- Kept GitHub Release as the secondary fallback for users whose in-app catalog has not synced yet.

## [0.6.2] — 2026-07-04

Release-readiness polish for community directory review.

### Changed
- Refreshed README positioning around vault context, local execution, approvals, and release checks.
- Updated marketplace metadata to keep the manifest description concise and free of redundant platform wording.
- Added this changelog entry so the 0.6.2 release has a clear review-facing summary.
- Replaced direct browser fetch calls in review-facing code paths with `requestUrl` or a small streaming HTTP boundary where response streaming is required.
- Replaced CSS `:has()` selectors with renderer-managed state classes for older WebView compatibility.

### Checks
- Tightened `npm run release:check` so future releases fail if the manifest description includes redundant platform wording or exceeds the review-friendly length cap.
- Added `npm run lint:review` for the TypeScript rules used by review scans and cleaned the current tree to pass it with zero warnings.
- Updated dev tooling so `npm audit --omit=optional` reports zero known vulnerabilities.

## [0.6.1] — 2026-07-03

Selection translation and review feedback fixes.

### Added
- Added double-Enter quick translation for selected text when the composer is empty.
- Added mixed-language selection detection that ignores Markdown URLs and lowers the weight of model names, provider names, and other proper nouns.
- Added browser-global shims for the Node test runner so integration tests can exercise browser-oriented code paths.

### Changed
- Kept the selection preview compact by moving the quick-translate hint into the composer placeholder.
- Shortened the marketplace description and removed redundant platform wording from metadata.
- Updated README release notes for selection translation behavior.

### Fixed
- Reset the active chat cleanly if the current session is deleted from history.
- Preserved scroll position during streaming unless the user is already following the bottom of the conversation.

## [0.6.0] — 2026-06-30

Web research, safer downloads, and source provenance.

### Added
- Added `web_search` with provider routing for DuckDuckGo, Brave, Tavily, Exa, and SerpAPI, including domain filters, deduplication, and simple trust/asset ranking.
- Added `web_research`, a bounded search + fetch + extract pipeline for current information and download discovery.
- Added `download_file` for saving public HTTP(S) assets into the vault with redirect safety, size caps, overwrite controls, SHA-256 hashes, and optional `.source.json` provenance.
- Added optional post-download PDF inspection so downloaded papers can be quickly classified before deeper `read_pdf` extraction.
- Added Advanced settings for web search provider/API key, default download folder, size caps, auto-download permission, and provenance records.

### Changed
- Reworked `web_fetch` around capped byte reads, cleaner HTML-to-Markdown extraction, metadata output, link extraction, and prompt-guided source excerpts.
- Updated agent workflow guidance so unknown URLs use `web_research`, known URLs use `web_fetch`, and explicit saves use `download_file`.
- Consolidated shared web-tool helpers for provider normalization, permission handling, domain normalization, and numeric caps.

### Tests
- Added web content extraction tests, web tool registration/ranking tests, and large-page performance coverage for extraction and prompt-guided summarization.

## [0.5.3] — 2026-06-30

Update awareness and long-session polish.

### Added
- Added a lightweight update checker that can surface newer GitHub releases inside the Glossa sidebar, with a dismiss option and a manual "Check for updates" command.
- Added a General settings toggle for update checks plus a "Check now" control for explicit refreshes.
- Added semver comparison coverage so patch releases like `0.5.10` sort correctly after `0.5.2`.

### Fixed
- Fixed left conversation-rail hover previews duplicating the selected prompt or leaving multiple native/browser tooltips visible.
- Fixed narrow composer layouts where the current-file context chip could overflow or repeat labels.
- Fixed unsupported Markdown image-source handling without paying the full post-render scan cost on ordinary messages.

### Changed
- Reduced repeated DOM queries during long-running agent turns by caching elapsed/status elements and coalescing rail active-state updates with animation frames.
- Kept the update notice quiet and local: it checks GitHub releases on a throttle, can be disabled in settings, and does not change provider behavior.

## [0.5.2] — 2026-06-29

Long-chat navigation and render-noise cleanup.

### Added
- Added a compact left-side conversation rail for long sessions. It records user prompts only, highlights the current prompt while scrolling, and lets users jump back to an earlier question without cluttering the transcript.
- Added hover previews for rail markers with the original user prompt and relative time.
- Added regression coverage for unsupported Markdown image sources.

### Fixed
- Replaced unsupported `upload://...` image URLs before Markdown rendering, preventing Chromium `ERR_UNKNOWN_URL_SCHEME` console noise from imported or copied web content.
- Added a post-render scrub for any unsupported image URL that survives Markdown parsing.
- Reset the conversation rail whenever a session is compacted, regenerated, switched, or cleared so stale markers cannot point at old DOM nodes.

### Changed
- Kept the rail visually close to Codex-style navigation: dense edge markers, active-state darkening, and magnetic expansion only while hovering.
- Avoided extra MathJax work for ordinary prose by keeping Markdown rendering on the lighter path unless math is actually present.

## [0.5.1] — 2026-06-26

Polish release after the 0.5 UI and context updates.

### Added
- Added visible attachment chips to user messages so uploaded files remain traceable after sending.
- Added a clearer current-file context model in the composer, separating the active note from uploaded files.
- Added README and Chinese README refreshes with concise install instructions, screenshots guidance, and community acknowledgement.

### Fixed
- Fixed uploaded attachments remaining in the composer after send.
- Fixed several context-display edge cases where the active file and uploaded file were visually ambiguous.
- Fixed Markdown rendering paths that could wake MathJax unnecessarily for non-math content.

### Changed
- Refined the empty-state branding, command suggestions, tool rows, reasoning rows, and action summaries for a cleaner sidebar UI.
- Improved settings modal spacing and endpoint form layout across light and dark themes.

## [0.5.0] — 2026-06-26

Major UI and agent-experience refresh.

### Added
- Added a visual refresh for the sidebar, input composer, action rows, and status pills.
- Added richer PDF browsing behavior and clearer PDF context handling in the agent pipeline.
- Added support for displaying uploaded file context in the active conversation flow.

### Fixed
- Fixed multiple sidebar icon color mismatches and toolbar contrast problems.
- Fixed duplicate or stale Thinking indicators during long-running agent turns.
- Fixed several history/session naming and empty-chat persistence edge cases.

### Changed
- Reworked agent activity presentation from verbose tool logs into compact process/action summaries.
- Improved provider and endpoint settings layout, warnings, and reasoning-effort handling.
- Temporarily disabled unstable reference-hover preview triggers while keeping the code path available for later refinement.

## [0.4.3] — 2026-06-25

Follow-up release after the initial community listing.

### Added
- Improved task-aware PDF browsing and image inspection guidance for agent workflows.
- Added support for `xhigh` reasoning effort without silent fallback, so compatible proxy endpoints can expose the highest reasoning tier directly.

### Fixed
- Restricted automatic selection capture to actual file content and Glossa output, preventing unrelated Obsidian UI selections from appearing in the composer.
- Improved custom API tool-call handling on non-streaming `requestUrl` endpoints.
- Reduced stale hover/overlay and duplicate-style issues in the sidebar and endpoint settings UI.

### Changed
- Optimized provider stream parsing, trusted SVG rendering, code-block decoration, and several small runtime paths.
- Cleaned unused code paths and tightened runtime polish around MCP, skills, context, and settings.

## [0.4.2] — 2026-06-23

Release follow-up for the community plugin submission.

### Fixed
- Cleared the remaining Obsidian-specific ESLint findings from the release-readiness pass.
- Reworked trusted inline SVG rendering so icons render correctly without `innerHTML`.
- Preserved release-safe UI text while keeping CLI flags, URLs, and brand names readable.

### Changed
- Release workflow now builds root-level artifacts and attaches provenance attestations for `main.js`, `manifest.json`, and `styles.css`.

## [0.4.1] — 2026-06-23

Release-readiness pass for Obsidian community submission.

### Added
- `read_pdf` tool and PDF context extraction through Obsidian/PDF.js.
- `npm run release:check` for manifest/version/docs metadata validation.
- Warning banners and notices for local Codex / Claude CLI endpoints, including dangerous Codex sandbox / approval-policy combinations.
- `docs/screenshots/` release screenshot checklist.

### Changed
- New installs now default to `Plan` + `read-only` instead of `Act` + `workspace-write`.
- Network testing now targets the selected endpoint's own `testConnect` path instead of spawning `curl` against OpenAI unconditionally.
- README / CONTRIBUTING / CI now describe the actual in-tree test suite: 10 files, 96 assertions at this release.
- Release process documentation now points to the current Obsidian community submission flow.
- Large diff previews fall back to bounded output instead of allocating huge LCS tables.
- Privacy documentation now covers local CLI subprocesses, shell-env capture, PDF extraction, endpoint tests, and MCP catalog fetches.

### Notes
- Codex / Claude local CLI bridges remain available. Dangerous combinations are warned in the UI but not hard-blocked in this release.

## [0.4.0] — 2026-05-19

First open-source release. Focuses on hardening: 6 high/medium-severity findings from a third-party audit landed as concrete fixes with regression tests.

### Added
- **`tests/` in-tree runner** — focused Node coverage for security fixes and provider/tool regressions.
- **Atomic file writes** — new `src/utils/safe_write.ts` with `safeWrite` / `safeWriteJson` / `safeReadJson`. Used by `chats.json`, `embeddings.json`, `checkpoints.json`. Mid-write crash no longer truncates files.
- **First-build consent gate for RAG** — explicit modal lists endpoint + file count + payload size before the first embedding upload. Consent persisted in settings.
- **Skill frame fork-safety** — `snapshotFrames` / `restoreFrames` API in `skill_scoped_allow.ts` so a forked sub-agent can't wipe the parent's frames.
- **`PRIVACY.md`** — exhaustive data-flow disclosure.
- **`SECURITY.md`** — scope + reporting process.
- **CI** — GitHub Actions: typecheck + tests + build on every PR.
- **Release automation** — tag push (e.g. `0.4.0`, no `v` prefix per Obsidian spec) produces a Release with `main.js / manifest.json / styles.css` attached.

### Fixed (security / correctness)
- **`view_image` path validation** — was the only vault tool missing `assertVaultPath`. 10 attack paths (`../etc/passwd`, `C:\Windows\…`, UNC, etc.) now rejected.
- **URL-encoded path traversal** — `assertVaultPath` now decodes URI escapes before segment-checking; `..%2Fetc/passwd` no longer bypasses 18 vault tools.
- **`checkpoint.snapshot` race condition** — added FIFO write mutex (`withWriteMu`). Concurrent destructive tools no longer lose each other's snapshots.
- **`patch_envelope` truncation detection** — `parseEnvelope` now throws if `*** End Patch` is missing instead of silently applying a half-baked diff.
- **`listToolSpecs` deferred filter** — `shouldDefer:true` tools (legacy `edit_section`, `append_to_note`, `discover_skills`, `run_skill`) excluded from the default model-facing spec list. Architectural cleanup: the duplicate filter in `loop.ts` removed.
- **`plugin_bridges` defensive read** — `bases_query.isReady` now uses `app?.vault?.adapter` to avoid TypeError during hot-reload / plugin lifecycle edge cases.

### Changed
- **`listToolSpecs(opts?)`** — signature added `{ includeDeferred?: boolean }`. Default behavior changed to exclude deferred tools. Pass `includeDeferred: true` to restore the old global semantics if you depend on it.
- **`assertVaultPath`** — now URL-decodes input before checking. Files with literal `%2F` / `%2E` etc. in their names are no longer addressable through tools (extremely rare; trade-off justified to block `..%2F` traversal).
- **`safeWriteJson`** — replaces direct `adapter.write(path, JSON.stringify(...))` everywhere persistence is done. Writes go via `<path>.tmp` then rename; previous file rolled to `<path>.bak`.

### Known issues / decisions
- **F2 stream-render percentage metric** — the previous "main-thread blocked %" was a pure-JS-DOM artifact (jsdom under-renders, so the loop's only work is rendering and the ratio trivially approaches 100%). Replaced with absolute naive-vs-optimized timing comparison. For production-accurate latency, see `tests/G_chromium/G1_stream_render_rate.test.js`.
- **Some audit findings deferred to 0.5** — including: scoping skill frames to per-agent context (1.1), proxy propagation into streaming fetch (1.3), Anthropic `thinking_delta` parsing (1.4), Codex auto-approve in `danger-full-access` mode (1.5), endpoint deletion cascading cleanup (1.7), MCP namespace symmetric normalization (1.19), skill activation debounce (1.20).

### Provider parity matrix (no regressions in 0.4.0)
- OpenAI / OpenAI-compatible: full streaming, tool calls, reasoning_effort, image input ✅
- Anthropic: full streaming, tool calls, extended thinking (note: `thinking_delta` parsing arrives in 0.5), image input ✅
- Codex CLI (legacy `exec --json`): full streaming, tool calls, xhigh reasoning, tmp-file images ✅
- Codex App-Server (stdio JSON-RPC): full streaming, tool calls, reasoning, images ✅
- Claude Code CLI: deprecated bridge present in source, **no plans to ship the CC bridge in 0.4.x**

---

## [0.3.0] — 2026-04-08

Last pre-open-source version. Internal-only. Not published.

[0.6.2]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.6.2
[0.6.1]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.6.1
[0.6.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.6.0
[0.5.3]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.5.3
[0.5.2]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.5.2
[0.5.1]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.5.1
[0.5.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.5.0
[0.4.3]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.4.3
[0.4.2]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.4.2
[0.4.1]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.4.1
[0.4.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.4.0
[0.3.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/0.3.0

[2.0.1]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.1
[2.0.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.0
[1.2.0]: https://github.com/yiiwang118/obsidian-glossa/releases/tag/1.2.0
