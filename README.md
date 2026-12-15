<h1 align="center"><img src="docs/assets/glossa-2.0-cover.webp" width="760" alt="Glossa 2.0"></h1>
<p align="center">Compare papers at the cited page, follow up on a passage, and write a sourced finding back to your Obsidian notes.</p>

<p align="center">
  <a href="https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.1"><img src="https://img.shields.io/badge/release-2.0.1-7865ac?style=flat-square" alt="Glossa 2.0.1 release"></a>
  <a href="https://obsidian.md/plugins?id=glossa"><img src="https://img.shields.io/badge/Obsidian-1.12%2B-476d8a?style=flat-square" alt="Obsidian desktop 1.12.0 or later"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/yiiwang118/obsidian-glossa?style=flat-square&amp;color=626b78" alt="MIT license"></a>
</p>
<p align="center"><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a></p>
<p align="center"><a href="https://obsidian.md/plugins?id=glossa"><strong>Install in Obsidian</strong></a> · <a href="#quick-start">Quick start</a> · <a href="docs/guide.md">Documentation</a></p>

## What’s new in 2.0

> [!NOTE]
> **2.0.1** fixes unclickable tabs in pop-out settings windows and shortens tab labels on narrow screens.
> Update Glossa in **Settings → Community plugins** or download the [2.0.1 release](https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.1).

- **Research projects.** Turn a chat folder into a project with its own vault directory and writing conventions. Confirm a finding with its source so later chats can use it. Corrections and withdrawals keep a dated history.
- **Evidence across papers.** Compare up to six vault PDFs in one request. Expand a quoted passage and jump to its page to check a number. For a figure or formula, crop the part you need and send it to a vision-capable API model. [Watch a region capture](docs/assets/demos/region-en.gif)
- **Conclusions from side discussions.** Choose **Distill conclusions** in a temporary chat, edit the summary, then place it in the main draft, save it as a note, or confirm it as a finding in the source project.

## Highlights

<table>
  <tr><th width="220" align="center">Check the cited page</th><th width="220" align="center">Ask a side question</th></tr>
  <tr>
    <td align="center"><a href="docs/assets/demos/evidence-en.gif"><img src="docs/assets/demos/previews/evidence-en.webp" width="100%" alt="Compare results from two PDFs and follow the second excerpt to its source on page 3"></a></td>
    <td align="center"><a href="docs/assets/demos/side-chat-en.gif"><img src="docs/assets/demos/previews/side-chat-en.webp" width="100%" alt="Quote one sentence, discuss it in a separate window, and return one reply to the main draft"></a></td>
  </tr>
  <tr><td align="center">Open the source from the answer.</td><td align="center">Follow up in another window.</td></tr>
  <tr><th colspan="2" align="center">Review a note edit before it’s written</th></tr>
  <tr><td colspan="2" align="center"><a href="docs/assets/demos/review-edit-en.gif"><img src="docs/assets/demos/previews/review-edit-en.webp" width="260" alt="Inspect the proposed Markdown lines, approve the edit, and undo it to restore the original"></a></td></tr>
  <tr><td colspan="2" align="center">Review the diff, approve the edit, or undo it.</td></tr>
</table>

Click a preview for the full-size recording. The demos use a desktop test vault and scripted model replies. [Download the sample PDFs and reading note](docs/examples/search-lab.zip?raw=1)

## Features

| Feature | What you can do |
| --- | --- |
| Notes and PDFs | Ask about the active document, type `@` to add another file, or select a passage to translate or discuss. [Watch a translation](docs/assets/demos/translate-en.gif) |
| API and local CLI | Connect an OpenAI-compatible, Anthropic-compatible or local HTTP endpoint. You can also use an installed Codex, Claude Code or Grok CLI with its existing login. The 2.0.0 build adds text chat with Pi and OpenCode 2. [Watch the model picker](docs/assets/demos/models-en.gif) |
| Edits and approvals | Read in **Plan**. For an edit, switch to API **Act** with writable permissions and review the proposed lines. Local CLIs follow their own permission rules. |
| Background chats | Open another chat while a reply streams and return through history. Organize conversations in folders or export one to Markdown. [Watch a background turn](docs/assets/demos/background-en.gif) |
| Research tools | Find papers, read web pages and approve downloads into your vault. |
| Learned skills | Turn a correction into a draft skill. Compare results with and without it, including checks against the expected contents of a file. |

## Installation and updates

In desktop Obsidian **1.12.0 or later**, open **Settings → Community plugins → Browse**, search for **Glossa**, then install and enable it. Updates are available from the same Community plugins settings page.

To install manually, download `main.js`, `manifest.json` and `styles.css` from the same release. Place them in `.obsidian/plugins/glossa/` inside your vault, reload Obsidian and enable Glossa. [GitHub Releases](https://github.com/yiiwang118/obsidian-glossa/releases/latest)

### Quick start

1. Add an endpoint and select a model in Glossa settings. For a local CLI, sign in from your terminal first, then choose **CLI** in the sidebar.
2. Open a note and run **Glossa: Open sidebar**. Try asking “Which findings in this note still need a source?”

## More in 2.0.0

<details>
<summary><strong>Reading and citations</strong> · PDF selections, translation and long notes</summary>

- A PDF selection stays highlighted while you use the sidebar and clears when you click the PDF. Quotes in either chat link back to the page. A figure attachment also records the selected region.
- The translation shortcut appears on pointer release. Its position follows the selected lines and the edge of the window. Automatic translation is opt-in.
- For a long note, the agent can read a line-numbered outline first, then one heading and its subsections. Related-note lookup uses paths, headings and links in both directions to find sections worth opening.

</details>

<details>
<summary><strong>Models and the chat interface</strong> · Local CLIs, reasoning, permissions and the composer</summary>

- Opening the CLI picker checks installed apps in the background, updates the visible list in place, and refreshes models and effort levels for the selected CLI. On macOS, discovery also checks for Codex inside the ChatGPT app. Pi and OpenCode 2 receive text context only.
- Beside the active file, choose the runtime, provider or CLI, then the model. Recognized official endpoints get a provider icon. Other endpoints can have a custom symbol and color. The effort slider follows the model’s supported levels, with custom input on compatible endpoints. The permission menu explains each level.
- Endpoint settings start collapsed, with category navigation pinned at the top. An empty chat offers icon shortcuts. The arrow keys step through earlier prompts. The usage and cost row below the composer has been removed. The header token count still opens the context breakdown.
- Pop-out menus, quoted passages and keyboard controls use their own window. API replies finish on the stream’s completion signal. Tool steps fold together while approvals and errors stay visible.

</details>

<details>
<summary><strong>Agent runs and skills</strong> · Shared limits, interrupted writes and regression tests</summary>

- Each API turn shares its model-request and tool-call limits with its subtasks. Repeated search results prompt a change of approach. A limit stop preserves partial results for manual continuation.
- Glossa records the intended target before a managed file write. After an interruption, the next send asks you to review the affected files. Supported operations can check contents, while other writes show file metadata for review.
- Skill drafts include a reproduction case and nearby counterexamples. Regeneration keeps existing cases. Test a quoted instruction for accidental activation, then inspect fixes, new regressions and cases that still fail.

</details>

[Project and agent details](docs/guide.md#features-in-200) · [Full changelog](CHANGELOG.md)

## Documentation

| Question | Guide |
| --- | --- |
| How do I configure a model, reasoning level or CLI? | [Models and local CLI](docs/guide.md#models-reasoning-and-local-cli) |
| What context does a side question receive? | [Temporary chat, quotes and saving](docs/guide.md#temporary-chat) |
| How do I manage tasks or test a skill? | [Background conversations](docs/guide.md#conversations-and-background-work) · [Learned skills](docs/guide.md#learned-skills) |
| What data leaves my device? | [Privacy and network use](PRIVACY.md) · [Accounts and local storage](docs/guide.md#accounts-network-use-and-local-files) |

Glossa requires no account and collects no telemetry. Your chosen provider receives the prompt and attached context and may charge for requests. Saved chat history is plain text in your vault. Local CLI mode discovers and launches installed executables outside the vault. Web tools contact the services you request. Automatic update checks contact GitHub at most once every 12 hours and can be disabled.

## Feedback and contributing

For a bug report, include your Obsidian and Glossa versions, operating system and steps to reproduce it. [Report a bug](https://github.com/yiiwang118/obsidian-glossa/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/yiiwang118/obsidian-glossa/issues/new?template=feature_request.yml) · [Contributing guide](CONTRIBUTING.md)

## Acknowledgments and license

Thanks to the [LINUX DO community](https://linux.do/). Glossa is released under the [MIT license](LICENSE).
