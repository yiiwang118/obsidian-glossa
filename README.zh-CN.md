<h1 align="center"><img src="docs/assets/glossa-2.0-cover.webp" width="760" alt="Glossa 2.0"></h1>
<p align="center">在 Obsidian 里对照论文原页，单独追问一段话，把有出处的结论写回笔记。</p>

<p align="center">
  <a href="https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.1"><img src="https://img.shields.io/badge/release-2.0.1-7865ac?style=flat-square" alt="Glossa 2.0.1 正式版"></a>
  <a href="https://obsidian.md/plugins?id=glossa"><img src="https://img.shields.io/badge/Obsidian-1.12%2B-476d8a?style=flat-square" alt="Obsidian 桌面版 1.12.0 及以上"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/yiiwang118/obsidian-glossa?style=flat-square&amp;color=626b78" alt="MIT 许可证"></a>
</p>
<p align="center"><a href="README.md">English</a> · <strong>简体中文</strong></p>
<p align="center"><a href="https://obsidian.md/plugins?id=glossa"><strong>安装插件</strong></a> · <a href="#快速开始">快速开始</a> · <a href="docs/guide.zh-CN.md">使用文档</a></p>

## 2.0 更新

> [!NOTE]
> **2.0.1** 修复了独立设置窗口顶部标签无法点击的问题，窄窗口会自动显示短标签。
> 在 Obsidian 的**设置 → 第三方插件**中更新 Glossa，或手动下载 [2.0.1 正式版](https://github.com/yiiwang118/obsidian-glossa/releases/tag/2.0.1)。

- **研究项目** · 在历史记录里把对话文件夹设为项目，指定资料目录和写作约定。给结论附上来源并确认，后续对话就能引用它。更正或撤回结论时，旧版本仍可追溯。
- **论文证据** · 一次比较最多六份库内 PDF。从回答展开原文摘录，点击页码核对数字。遇到依赖排版的公式或图表，可以框选局部，交给支持图像的 API 模型。[框选演示](docs/assets/demos/region-zh.gif)
- **临时讨论** · 在临时窗口选择「提炼结论」，先审阅、修改摘要，再放回主聊草稿、另存笔记，或在所属研究项目中确认为结论。

## 亮点演示

<table>
  <tr><th width="220" align="center">跨论文核对原页</th><th width="220" align="center">临时追问</th></tr>
  <tr>
    <td align="center"><a href="docs/assets/demos/evidence-zh.gif"><img src="docs/assets/demos/previews/evidence-zh.webp" width="100%" alt="核对两份 PDF 的检索结果，展开第二条摘录并打开第 3 页"></a></td>
    <td align="center"><a href="docs/assets/demos/side-chat-zh.gif"><img src="docs/assets/demos/previews/side-chat-zh.webp" width="100%" alt="从回答中引用一句话，打开独立窗口追问，再将结论放回草稿"></a></td>
  </tr>
  <tr><td align="center">从回答跳回引文所在页。</td><td align="center">单独追问，再把回复放回主聊。</td></tr>
  <tr><th colspan="2" align="center">改笔记前，先看哪一行会变</th></tr>
  <tr><td colspan="2" align="center"><a href="docs/assets/demos/review-edit-zh.gif"><img src="docs/assets/demos/previews/review-edit-zh.webp" width="260" alt="核对要替换的 Markdown 行，批准修改，再撤销以恢复原文"></a></td></tr>
  <tr><td colspan="2" align="center">核对差异，批准写入，或从修改记录撤销。</td></tr>
</table>

点击预览可看原尺寸。演示录自桌面测试库，模型使用预设回复。[下载演示里的 PDF 和阅读笔记](docs/examples/search-lab.zip?raw=1)

## 功能

| 功能 | 在 Glossa 里怎么用 |
| --- | --- |
| 笔记与 PDF | 直接询问当前文档，输入 `@` 再引用其他文件。划选一段文字即可翻译或追问。[划词翻译动图](docs/assets/demos/translate-zh.gif) |
| API 与本机 CLI | 接入兼容 OpenAI 或 Anthropic 的端点、本地 HTTP 模型，或选择已登录的 Codex、Claude Code、Grok。2.0.0 还可用 Pi 和 OpenCode 2 进行文字对话。[切换模型动图](docs/assets/demos/models-zh.gif) |
| 编辑与审批 | 用 **Plan** 读资料。要写笔记时，在 API 模式切到 **Act** 并选择可写权限，核对差异后批准。CLI 使用自身的权限机制。 |
| 后台聊天 | 生成时可以切到另一段对话，从历史列表回来继续读。对话可以归入文件夹或导出为 Markdown。[后台运行演示](docs/assets/demos/background-zh.gif) |
| 网页与论文检索 | 查找论文、读取网页，经批准后将资料下载到库里。 |
| 技能学习 | 把一次纠正整理成技能草稿，用样例对照启用前后的结果，还能检查改完的文件是否符合预期。 |

## 安装与更新

在桌面版 Obsidian **1.12.0 及以上**，打开**设置 → 第三方插件 → 浏览**，搜索 **Glossa**，安装并启用。后续更新也在第三方插件页面完成。

手动安装时，从同一个 Release 下载 `main.js`、`manifest.json` 和 `styles.css`，放入库内的 `.obsidian/plugins/glossa/`，重新加载 Obsidian 并启用插件。[GitHub Releases](https://github.com/yiiwang118/obsidian-glossa/releases/latest)

### 快速开始

1. 在 Glossa 设置里添加模型端点并选择模型。想用本机 CLI，可以先在终端登录对应软件，再在侧栏选择 **CLI**。
2. 打开一篇笔记，运行 **Glossa: Open sidebar**。试着问「这篇笔记还有哪些结论需要核实？」。

## 2.0.0 更新明细

<details>
<summary><strong>阅读与引用</strong> · PDF 选区、翻译弹窗、长笔记</summary>

- 点侧栏时保留 PDF 高亮，点回 PDF 即可清除。主聊和临时聊天的引文都能定位原页。框选图像还会记录选区位置。
- 松开鼠标即可看到翻译入口。弹窗会根据选中文字占用的行和窗口边缘选择位置。自动翻译仍需自行开启。
- 阅读长笔记时，Agent 可以先看带行号的大纲，再按标题读取某一节及其子节。查找关联笔记时，会综合路径、标题和双向链接，再读取相关段落。

</details>

<details>
<summary><strong>模型与聊天界面</strong> · 本机 CLI、推理强度、权限和输入框</summary>

- 打开本机 CLI 菜单即在后台检查安装情况，就地增减条目，并刷新所选 CLI 的模型和推理档位。macOS 也会查找 ChatGPT 应用内的 Codex。Pi 和 OpenCode 2 在 Glossa 中仅接收文字上下文。
- 文件旁依次选择运行方式、厂商或 CLI、具体模型。支持的官方端点会匹配图标，其他端点也可自选图案和颜色。推理强度可按模型档位滑动，兼容的端点支持自填。权限菜单说明每档可执行的操作。
- 设置里的端点默认收起，分类导航固定在顶部。空白聊天提供图标快捷操作，上下方向键可连续翻阅输入历史。输入框底部的上下文与费用统计行已移除。顶部计数仍可查看上下文构成。
- 独立窗口中的菜单、引文与输入框使用所在窗口定位和接收键盘操作。API 收到流结束标记时即结束本轮显示。工具进度可折叠，审批和错误保持可见。

</details>

<details>
<summary><strong>Agent 与技能</strong> · 执行限额、中断恢复、回归测试</summary>

- 一轮 API 任务和它的子任务共享模型请求与工具调用限额。重复搜到相同证据时会提示调整方法，达到限额时保留已完成的部分，供手动继续。
- Glossa 在受管理的文件写入前记录目标。发生中断后，再发送消息会提示核对文件。支持核对内容的操作会检查结果，其他操作提供文件信息。
- 生成技能草稿时会一并生成复现用例与相近反例。重新生成会保留已有样例，还可以测试引号里的指令是否误触发技能，查看修复项、新回归和仍然失败的用例。

</details>

[研究项目与 Agent 细节](docs/guide.zh-CN.md#200-功能) · [完整更新记录](CHANGELOG.md)

## 使用文档

| 想了解什么 | 去哪里看 |
| --- | --- |
| 模型、推理强度、CLI 如何配置 | [模型与本机 CLI](docs/guide.zh-CN.md#模型思考强度与本机-cli) |
| 临时聊天能看到哪些上下文 | [引文范围、保存与恢复](docs/guide.zh-CN.md#临时聊天) |
| 怎样管理多个任务、验证技能 | [后台会话](docs/guide.zh-CN.md#会话整理与后台运行) · [技能学习](docs/guide.zh-CN.md#技能学习) |
| 哪些数据会离开设备 | [隐私与联网](PRIVACY.md) · [账号与本地文件](docs/guide.zh-CN.md#账号联网与本地文件) |

Glossa 无需注册，也不收集遥测。模型会收到你发送的问题和随附上下文，服务商可能收费。已保存的聊天记录以明文存放在库内。本机 CLI 模式会在库外查找并启动已安装的程序。网页工具会访问你请求的服务。自动更新检查最多每 12 小时访问一次 GitHub，可在设置中关闭。

## 反馈与贡献

遇到问题时，请附上 Obsidian 与 Glossa 版本、操作系统和复现步骤。[报告问题](https://github.com/yiiwang118/obsidian-glossa/issues/new?template=bug_report.yml) · [提出建议](https://github.com/yiiwang118/obsidian-glossa/issues/new?template=feature_request.yml) · [参与开发](CONTRIBUTING.md)

## 致谢与许可

感谢 [LINUX DO 社区](https://linux.do/)。Glossa 以 [MIT 许可证](LICENSE) 开源。
