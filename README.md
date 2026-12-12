# Figure Editor

工具栏的 **SAC styles** 可插入海报里的环形节点图、渐变色条、分类卡片、标题框和连接线。可以插入整组版式，也可以选一个组件单独使用。详见 [SAC 素材说明](docs/sac-styles.md)。

## 用 Codex 或 Claude Code 作图

在仓库目录运行以下命令，获取当前电脑的本地启动命令、编辑器地址和两个客户端各自的 MCP 注册命令。

```sh
python3 figure_cli.py setup
```

1. 首次使用时，运行输出中与你的客户端对应的 `register.codex` 或 `register.claude` 命令，随后重新加载客户端的 MCP 工具。若要从磁盘导入 SVG、PNG 或 JPEG，请先用 `python3 figure_cli.py --asset-root "/你的素材目录" setup` 生成带素材目录的注册命令。
2. 运行 `startServer` 中的命令，打开 `editorUrl`（默认 `http://127.0.0.1:8766/`），等到页面显示 **AI connected**。若编辑器已启动，直接使用打开的页面。运行 `python3 figure_cli.py sessions` 可查看已连接的页面和项目。
3. 告诉 agent，例如“把素材库中的两张谱图等宽并排，分别添加可编辑的 a、b 标签。先看预览再应用。” 应用后即可在画布上拖动图片、裁剪或修改标签。若要让 agent 继续调整某几个对象，选中它们，点击 **Layers → Copy AI reference**，把引用与修改要求一起粘贴到聊天中。
4. 点击 **Save** 选定文件，保存为可继续修改的 `.figure.json`。一个 agent 排版批次可以在页面里用一次 Undo 撤销。

`setup` 仅打印命令。使用自定义端口或导出目录时，把 `--port`、`--output-dir` 放在 `setup` 前。适配器使用 Python 标准库，默认导出到仓库的 `output/mcp/`。操作示例和 CLI 用法见 [Agent 作图指南](docs/agent-workflow.md)。

### 本地 AI 工具

使用 `--asset-root` 时，向 `figure_import_assets` 传入相对路径，例如 `results/Fe_K_edge.svg`。路径中的文件和子目录须为非隐藏的普通文件或目录，且不使用符号链接。磁盘素材导入支持 macOS 和 Linux。

| 工具 | 支持的操作 |
| --- | --- |
| `figure_sessions` | 列出已连接页面及项目摘要；每次明确选择 `sessionId`，不会自动猜测标签页。 |
| `figure_get_state` | 默认返回指定页的全部对象和整个素材库（含跨页引用 `usedBy`）。可用 `detail` 控制返回内容、用 `itemIds` 指定对象，或用 `offset` 和 `limit` 分页。 |
| `figure_import_assets` | 使用当前 `expectedRevision` 和 `paths` 将指定的 SVG、PNG、JPEG 导入素材库。一次最多 32 个文件、合计 24 MiB，返回每个文件的 `assetId`、SHA-256 指纹及 `imported` 或 `reused`。含新素材的一批导入可一次撤销。 |
| `figure_check_sources` | 只读比较项目记录的指纹与当前源文件。默认检查整个素材库，也可用 `assetIds` 指定素材。每项的 `usedBy` 列出引用它的页和对象，包括隐藏对象。 |
| `figure_inspect_svg` | 读取指定 `slideId`、`itemId` 对应的 SVG 元素路径、可编辑属性和直接文字片段，返回 `revision` 与 `assetId`。用 `offset`、`limit` 分页，默认 50、最多 100 个节点。 |
| `figure_batch_edit` | 放置／换图、几何与文字设置、对齐／分布；也支持对象复制／删除、图层顺序、隐藏／锁定、保留裁剪的批量换图及 SVG 内部编辑。具体操作见下文；整批成功后可一次撤销。 |
| `figure_duplicate_slide` | 按指定的 `slideId` 复制整页，可用 `name` 命名。副本插在原页之后并成为当前页。返回 `newSlideId` 和原对象到新对象的 `itemIdMap`。 |
| `figure_preview` | 当前或指定 slide 的 PNG 预览，最长边可设 256–1600 px；返回图片与渲染时的 revision。 |
| `figure_preview_batch` | 在临时副本上试跑与 `figure_batch_edit` 相同的操作，返回指定页的 PNG 和起始版本 `baseRevision`。每次调用可查看一个方案。 |
| `figure_apply_preview` | 看过预览后，传入同一 `sessionId`、`previewId` 和 `expectedRevision=baseRevision`，即可应用该方案的全部操作，包括其他页的修改。支持一次 Undo。 |
| `figure_check_export` | 按导出格式和最终印刷宽度检查位图有效 DPI、对象越界和缺失的 HTML 快照。返回页与对象 ID、测量值和告警，供导出前核对。 |
| `figure_export` | PNG／SVG／PDF 导出一页，PPTX／HTML 导出全部页；写入导出目录中的新文件，返回绝对路径、大小和 SHA-256，不覆盖已有文件。 |
| `figure_history` | 一次 Undo 或 Redo，使用编辑器原有历史。 |
| `figure_save` | `destination=file` 保存到已授权项目文件；`destination=draft` 只保存浏览器恢复草稿。 |

**大项目建议按需读取。** 只查版本、页列表或保存状态用 `detail="summary"`，需要页内对象用 `detail="slide"`，需要素材路径、指纹及全项目引用用 `detail="full"`。批量编辑、应用预览、复制页面、撤销重做和保存也可传 `detail="summary"` 缩小回执。详见[按需读取和应用预览](docs/agent-workflow.md#大项目按需读取和应用预览)。

用 `figure_sessions` 选择页面，再用 `figure_get_state` 读取素材、对象和 `revision`。调用 `figure_batch_edit`、`figure_history` 或 `figure_save` 时，把该版本传入 `expectedRevision`。每个操作都要指定 `slideId`。修改已有对象用 `itemIds`，从素材库放置图用 `assets[].id` 作为 `assetId`。位置和尺寸以 **CSS px（96 px = 1 inch）** 计。放置时省略 `properties` 会使用页面 Place 按钮的默认尺寸和位置。只指定宽或高会保持比例，同时指定两者允许拉伸。对齐和分布适用于未旋转的对象，旋转对象可用 `set` 定位。指定 `gap` 时从最前面的对象起等距排列，省略时保留整体两端位置。

例如，先把四张 SVG 导入 Assets，然后告诉 AI：“按指定顺序排成 2×2，保持比例，在左上角分别标上 a–d，给我看预览。” 同一批次中，每张图用一个 `place_asset` 指定 `assetId` 和 `properties: {x, y, width}`，标签用 `add_text` 放在对应图层上方。用 `figure_preview` 查看结果，一次 Undo 可撤销全部八个对象。

改稿时，可以问“第 2 页的 b 面板用的是哪个文件？” `figure_get_state` 返回的 `assets[].usedBy` 列出引用它的页和对象，也包括隐藏对象。用已记录的 `relativePath` 或 `fingerprint` 区分同名文件。如果项目缺少这些信息，直接按 `assetId` 指定素材。

分析脚本重新生成谱图后，可以问“哪些面板用的还是旧图？” 在 `figure_check_sources` 的结果中查找 `changed` 并查看其 `usedBy`。文件缺失、浏览器需要读权限、项目只有嵌入副本时，会分别报告 `missing`、`permission_required`、`embedded`。要更新其中一个面板，用 `figure_import_assets` 导入同一路径。内容变化会得到新的素材 ID，原面板仍引用旧版；相同目录、路径和内容会复用已有 ID。接着把返回的 `revision` 和新 `assetId` 用于 `figure_preview_batch` 的 `swap_asset` 操作，确认预览后再用 `figure_batch_edit` 应用。

要把某一幅图换成已导入的新版，在同一批次传入 `{op: "swap_asset", slideId, itemId, assetId}`，其中 `itemId` 是旧图的画布对象，`assetId` 是新版素材。支持 SVG 和位图之间的替换。新图完整、等比地居中放入原图框，比例不同时两侧或上下留白。旧图的裁剪会清除。图框位置、旋转、叠放顺序、独立的面板标签及其他位置的副本均保留。用 `figure_preview` 检查结果，或用一次 Undo 还原原图和旧裁剪。

**保留裁剪更新原图。** 分析脚本重新输出图片后，先用 `figure_check_sources` 找到变化的原图及其 `usedBy`，再用 `figure_import_assets` 导入新版。使用 `{op: "replace_asset", slideId, itemIds: ["panel-a", "panel-b"], assetId: "新版素材ID"}` 更新明确指定的对象；跨页时在同一批次添加各页的操作。此操作原样保留图框、旋转、图层、样式、`imageFit` 和归一化裁剪，只替换素材引用。未指定的副本仍用旧版。结果 `assetReplacements` 列出新旧素材及尺寸，源图比例变化会返回 `source_aspect_changed` 告警。新版坐标轴或布局改变后，同一相对裁剪范围可能对应不同内容，应先用 `figure_preview_batch` 检查。导入和整批换图分别可撤销；已经使用新版的对象不应再次纳入操作。

**对象与图层操作。** 以下操作都放在 `figure_batch_edit.operations` 中，并指定 `slideId`、`itemIds`：

| `op` | 参数和行为 |
| --- | --- |
| `duplicate` | 可选 `offsetX`、`offsetY`，各默认为 20 px。按原图层顺序复制到最上方；返回 `duplicatedItems` 中的 `sourceItemId` → `itemId` 映射。 |
| `delete` | 删除画布对象，保留素材库及磁盘源文件；返回 `deletedItemIds`。 |
| `reorder` | `direction` 为 `front`／`back`（置顶／置底）或 `forward`／`backward`（前移／后移一层）。保持所选对象之间的相对顺序。 |
| `set_hidden` | `hidden: true/false` 隐藏或显示对象。 |
| `set_locked` | `locked: true/false` 锁定或解锁对象。只有此操作可以修改锁定对象；可在同一批次先明确解锁，再编辑。 |

**编辑 SVG 内部元素。** 例如“把选中谱图的坐标轴字号统一到 18”。先调用 `figure_inspect_svg`，根据返回的 `path`、`editableAttributes` 和 `textSegments` 构建：

```json
{
  "op": "edit_svg", "slideId": "当前页ID", "itemId": "对象ID", "assetId": "检查时的素材ID",
  "patches": [
    { "path": [2], "attributes": { "font-size": "18", "font-family": "Arial", "fill": "#222222" } },
    { "path": [2], "textIndex": 0, "text": "Energy (eV)" }
  ]
}
```

示例路径须换成实际检查结果。`path` 是 SVG 原始 `children` 数组的索引，包含文字节点占位；`textIndex` 指向该元素的直接文字片段，不会扁平化嵌套的 `tspan`。属性使用字符串；空字符串删除本地属性并恢复继承。检查返回本地属性／行内样式，空值不代表没有来自 CSS 或父元素的样式。每个属性／文字片段最多显示 2000 字符，截断会标记；每个节点最多显示前 20 个文字片段，并返回总数。文字已转为路径时只能作为路径编辑。

SVG 修改会先校验和解码，再为选中对象创建独立素材，返回 `createdAssetIds`。原素材、其他副本和磁盘文件保持原样，派生素材不会沿用原文件链接或指纹。节点结构保持不变；只允许界面 SVG 编辑器已有的属性与文字修改，不能提交任意 XML、脚本、外部链接或整段 CSS。共享渐变／滤镜的修改仍会影响同一 SVG 内引用它们的元素。可先用 `figure_preview_batch` 查看效果；预览不会增加素材或历史。应用、Undo／Redo 和保存重开均保留矢量内容。

- **投稿前检查。** “按 PDF 最终宽 85 mm、位图至少 300 DPI 检查第 2 页。” 在 `figure_check_export` 中指定 `format`、`finalWidthMm` 和 `minRasterDpi`。阈值默认为 300。有效 DPI 按裁切后可见的源像素和实际印刷尺寸计算，横纵两个方向取较低值。矢量对象单独列出。省略 `slideId` 时，PNG、SVG、PDF 检查当前页，PPTX 和 HTML 检查整份项目。
- **制作修订版。** “复制 Figure 3，命名为 Reviewer 2，只替换副本的 b 面板。” 用项目当前版本调用 `figure_duplicate_slide`，再用它返回的 `newSlideId`、`itemIdMap[原对象ID]` 和新 `revision` 做 `swap_asset`。两页共享素材库，各自保留独立的布局和参考线。复制和换图分别可撤销。
- **比较排版。** “分别预览 2×2 和横排方案。” 对同一 `expectedRevision` 分别调用 `figure_preview_batch`，每个方案提交自己的 `operations` 并指定要看的 `slideId`。试排不写草稿或历史。选定后，用该方案的 `previewId` 调用 `figure_apply_preview`，或将原始操作和同一版本传给 `figure_batch_edit`。版本已变化时，重新读取状态后再试排。

除明确的 `set_locked` 操作外，锁定对象会拒绝整批修改；过期 revision、正在拖拽／输入文字／绘图／执行文件操作或打开的模态窗口也会拒绝冲突操作。先完成当前编辑，再读取最新状态。刷新、暂停和重新打开页面会产生新的 session；若命令超时且已投递，其结果可能未知，应先查询状态，避免重复执行。

MCP 不会打开原生文件选择器或请求新的文件权限。首次保存项目需要在页面点击一次 **Save** 并授权；已有文件保存继续检查外部修改冲突。AutoSave 开关保持用户设置。`destination=draft`、静态导出和真正写回 `.figure.json` 是不同结果，工具会明确区分。

预览／导出复用现有渲染器和格式限制：HTML 图表使用已保存快照，视频使用封面；PDF 文字仍需 macOS 本地轮廓服务。AI 桥单次导出最多 **24 MiB**，更大的文件使用页面 Export。桥仅监听 loopback，复用同源、Host 与随机 token 检查，不提供远程公网端点。

验证可运行 `npm test`、`python3 -m unittest discover -s tests -p 'test_automation.py'`、`python3 -m unittest discover -s tests -p 'test_figure_cli.py'` 和 `npm run test:automation`。浏览器测试需要 Playwright 和 Chrome（可用 `PLAYWRIGHT_MODULE` 指定已安装模块），会自动启动随机测试端口，使用隔离浏览器、合成项目和临时导出目录，不连接你的日常编辑页面。

运行 `npm run test:automation -- --benchmark` 可单独测速。脚本用 40 页、6,000 个对象、100 个合成素材预热 2 轮，再测 11 轮，报告从发送 stdio 请求到解析返回值的耗时中位数及 MCP 结果的 JSON 字节数。另测 150 个对象同时拖动时的事件处理耗时，不含浏览器绘制时间。

### 精确排版与辅助线

工具栏的 **px / mm / pt** 切换同时用于画布尺寸、对象位置／尺寸、字号、间距和辅助线坐标。内部仍保存原始 CSS px（96 px = 25.4 mm = 72 pt），切换显示单位不改变项目、不增加 Undo。阴影等效果保留各自明确标出的单位。

**Align** 支持左／中／右和上／中／底对齐，单个对象相对画布，多选对象相对选择范围；旋转对象按旋转后外接矩形对齐，不计算阴影或描边。横向／纵向等距保留两端对象，需要至少三个对象。**Size & spacing** 提供等宽、等高和指定横／纵间距（至少两个对象，间距允许为零）。等宽／等高以第一个选中的对象为准，图片、视频和 HTML 图表保持比例，文本和形状只改变框尺寸。选中隐藏或锁定对象时排版命令不可用，避免部分修改。

**Guides** 可新增水平／垂直辅助线，在画布拖动或输入距左／上边缘的精确坐标；选中后按 Delete 或点击 **Delete guide** 删除。支持显示／隐藏和吸附，移动对象时将整体选择的边缘／中心吸附到辅助线，按住 **Alt** 临时跳过。每条辅助线的拖动可单步 Undo／Redo；Escape 取消当前拖动。辅助线按页保存，复制页面或跨项目粘贴页面时保留，普通对象复制不包含辅助线。所有导出和缩略图均不显示辅助线；单位、显示和吸附偏好仅保存在当前浏览器。

回归验证：`npm test`、`node tests/precision-layout-browser.mjs`、`node tests/precision-guides-browser.mjs`。浏览器检查需要 Playwright 和 Chrome，可通过 `PLAYWRIGHT_MODULE` 指定模块；使用随机本地端口、隔离浏览器与合成项目，不修改日常打开的项目。

### 完整 HTML / ZIP 组图导入

在 **Assets → Import HTML / ZIP figures** 选择 `.html`、`.htm` 或 `.zip`，也可以把单个文件拖到画布。预览会识别页面中的顶层 `<figure>`，默认每张 Figure 单独生成一个新 slide；切换 **Full pages** 可以导入整页。没有 `<figure>` 的 HTML 默认按整页导入。可调整页面宽度（320–2400 px）和捕获分辨率（150／300／600 DPI）。导入所选 Figure 是一个完整的 Undo 步骤，取消不会更改项目。

完整 HTML 使用独立 Chrome／Chromium／Edge 进程渲染，保留普通 HTML 文字、表格、CSS 背景及 SVG／canvas 的实际外观。支持的 Figure 同时保存原生 HTML 文档和高分辨率 PNG；含 canvas、视频或嵌套 frame 等暂不支持原生编辑的区域仍保留图像，并显示原因。PNG、SVG、PDF、PPTX 和 HTML report 均复用已保存的图像，因此导出不依赖原网页再次运行；其中 SVG／PDF／PPTX 内的导入图仍是栅格图像。提高导出 DPI 不会增加原始捕获的细节。

双击导入图，或在属性面板选择 **Edit HTML Figure**，即可在原生预览或元素列表里选择文字、卡片和 SVG 图形。支持文本分段编辑、字号、文字／背景／SVG 填充和描边颜色，以及拖动或输入位置偏移。HTML 偏移使用 CSS px，SVG 子元素使用 SVG 单位；偏移保留原来的排版空间和已有变换，移出 Figure 边界的内容会被裁剪。编辑器保留原页面的祖先结构、CSS 变量和 Flex/Grid 排版，不将它们转换为普通文字框。脚本不会在编辑预览中运行。

编辑期间修改只存在于草稿，可使用 **Undo edit / Redo edit** 或 **Cancel**。**Apply** 会重新渲染完整 Figure，并把修改后的 HTML 和匹配图像作为一次项目 Undo 一起保存；失败或取消不会更新项目。保存 `.figure.json` 后重新打开，可以继续编辑；同一资产的其他放置实例保持原样。**Download edited HTML** 下载包含修改的自包含原生页面（保留完整页面上下文）；原始 HTML／ZIP 下载仍返回导入时的字节。旧版本导入的 Figure 可从内嵌原文件恢复编辑；不能唯一确定来源或页面宽度时会要求重新导入。

原始 HTML／ZIP 字节随 `.figure.json` 保存，保存重开和复制 slide 都会保留。选中图后，属性面板中的 **Download original HTML / ZIP** 可以取回原文件。ZIP 内的相对路径样式、图片、字体、脚本及数据由隔离渲染器读取，不解压到工作目录。单文件 HTML 需要内嵌依赖；此入口不访问外网。缺失资源和脚本错误会显示在 **Import notes**。渲染器使用临时配置，不读取日常浏览器的登录状态。

每个文件最多 25 MB；ZIP 最多 512 个条目、100 MB 解压后数据和 32 个 HTML 页面；预览最多 100 个 Figure／页面选项。捕获区域最大 8000 × 8000 CSS px，且面积不超过 2500 万 CSS 像素；输出受 3900 万像素和 25 MB 图像上限约束，必要时降低捕获 DPI 并提示。Figure 按其元素边框范围截取；边框外的阴影或溢出内容需选择整页。异步或动画页面请先检查预览；需交互调整视角时使用下面的独立交互入口。

需要本机安装 **Node.js 和 Chrome／Chromium／Edge**，然后使用更新后的 `start.command`／`npm start` 启动；可通过 `FIGURE_CHROME_PATH` 指定浏览器程序。无需 npm 运行时依赖。Samantha 的五版本 ZIP 和其单文件 `pages[]` HTML 合集均可识别为 10 张 Figure；合集与 ZIP 内相同页面会去重。

验证：`npm test`、`python3 -m unittest discover -s tests -p 'test_html_import.py'`；`python3 tests/html-import-renderer.py` 检查离线依赖、网络隔离及合集去重。独立端口启动 `python3 server.py --port 18796` 后运行 `node tests/html-import-browser.mjs`（测试需要 Playwright，可用 `PLAYWRIGHT_MODULE` 指定模块）。设置 `SAMANTHA_ZIP=/path/to/Samantha_HTML_Figures_5_versions.zip` 可额外验收真实包的十张图、源文件保留和五种导出；该包不进入仓库。测试产物写入系统临时目录。

原生编辑验收：在同一隔离测试端口运行 `node tests/html-figure-editor-browser.mjs`。覆盖 HTML／SVG 文字、颜色、位置、嵌套结构、草稿与项目撤销、取消、保存重开和五种导出；设置 `SAMANTHA_ZIP` 后逐一验证十张真实 Figure 的冻结文档像素及修改后的重新打开。

### 交互式 HTML 图表

使用 **Import interactive HTML chart** 选择 `.html` / `.htm`。文件夹导入也会保留 HTML 素材；点击 **Place** 放置。HTML 原文嵌入 `.figure.json` 项目，保存、重新打开、复制对象和复制 slide 都会保留。

在画布中导入一张 HTML 图后，可以直接使用原图的交互功能，例如拖动旋转 3D 结构。**Save snapshot** 保存当前角度供导出，保存后可以继续转。点 **Done**、按 **Escape** 或选中其他对象会回到排版模式，这时拖动会移动整张图。

要继续旋转，**双击图表**，或选中图表后点击画布上方的 **Resume interaction**。若有文字或其他对象叠在图上，可以从 **Layers** 选中图表再恢复交互。交互时，图表范围内的拖动交给原图，叠加的标注仍然可见；点 **Done** 后可以移动标注。移动图表、调整编辑器缩放或编辑其他对象后，恢复交互会接着刚才的视角。切换 slide、打开另一张交互图表、隐藏或删除图表、替换原 HTML 或重新打开项目后，点击 **Interact with chart** 会重新加载原 HTML；临时视角不会写回原文件。

首次交互会尝试生成 PNG 快照，也可点击 **Save snapshot** 保存当前视图。快照对该素材的所有副本生效，用于缩略图以及 PNG、SVG、PDF、PPTX 和只读 HTML report；这些导出不保留 HTML 交互。没有成功快照时，静态导出会给出提示。Plotly、ECharts、SVG 和 canvas 图表可生成快照；普通 HTML 布局仍可交互，但不会自动截图其 DOM 文本或 CSS 装饰。

建议使用 UTF-8 的单文件图表（内嵌脚本、数据、图片）；Plotly 的 `full_html=True, include_plotlyjs=True` 导出可离线使用。也接受以 `<div>` / `<script>` 开头的 HTML 片段。支持从 `cdn.plot.ly`、`cdn.jsdelivr.net`、`unpkg.com`、`cdnjs.cloudflare.com` 加载库，这类文件需要联网。相对路径脚本、数据文件和其他远程资源不会自动打包，须先内嵌。每个 HTML 文件最多 25 MB。

图表脚本仅在独立的 sandbox iframe 中执行，无法读取编辑器 DOM、项目存储或本地文件。导入素材库、保存及静态导出不会执行原 HTML。

开发验证：`npm test` 包含 HTML 格式识别、模型校验、复制粘贴和导出检查。启动独立测试服务 `python3 server.py --port 18766` 后，运行 `node tests/html-chart-browser.mjs`（需要 Playwright 和 Chrome；可用 `PLAYWRIGHT_MODULE` 指定 Playwright 模块路径），验证真实指针悬停、图表缩放、iframe 隔离、保存重开和五种导出。测试使用合成数据与独立浏览器上下文，截图和下载保存到系统临时目录。

本地论文组图编辑器：拖入图片，像在 PPT 中一样移动、缩放、添加文字，再保存项目或导出论文图。应用使用原生 HTML、CSS 和 JavaScript，无须安装 npm 依赖，不使用云端服务或上传素材。

## 启动

**桌面图标（macOS）：**运行一次 `python3 scripts/create_desktop_app.py`，会在桌面创建 **Figure Editor.app**，图标沿用编辑器的三色面板标志。双击即可后台启动服务并打开 Chrome（未安装时使用默认浏览器），无需保留终端窗口。

桌面应用绑定创建时的这个仓库文件夹，直接读取当前文件，包括最新本地 commit 和未提交修改；不复制应用源码，也不自动拉取远程仓库。源码更新后再次双击，会验证运行版本，必要时重启它管理的服务。仍使用 `http://127.0.0.1:8766/`，保留同一浏览器的草稿和布局。日志位于仓库的 `.desktop-runtime/`。如果该端口被旧的手动服务占用，请先在原终端按 `Ctrl + C`；其他程序不会被自动停止。移动仓库后需重新创建桌面图标。

**macOS：双击 [start.command](start.command)**，自动启动本地服务并打开浏览器（需要 Python 3）。已有服务的页面、脚本与本应用一致且支持本地文件定位时会直接复用；若端口被旧的静态服务或其他服务占用，则提示冲突并退出，不会停止其他服务。

也可以在本仓库根目录运行：

```sh
python3 server.py
```

打开 <http://127.0.0.1:8766/>。启动新服务后请保留终端窗口，在终端按 `Ctrl + C` 停止服务。请通过这个本地地址访问，不要直接双击 `index.html`。

推荐使用 Chrome 或 Edge，以便在浏览器支持时关联本地文件。其他浏览器可使用素材副本；具体能力以浏览器提供的权限接口为准。

也可用 `npm start` 启动。升级前若使用 `python3 -m http.server`，请先在旧服务的终端按 `Ctrl + C`，再通过新的启动方式运行并刷新页面，才能使用 **Locate**。

## 基本流程

1. 点击 **Add images / MP4**，或将 PNG、JPG、WebP、SVG、MP4 文件拖入画布。
2. 点击对象后拖动位置，拖动右下角调整大小；图片默认保持比例，按住 `Shift` 拖动可自由缩放。拖动图片左右边的中点只改变宽度，拖动上下边的中点只改变高度；旋转后的图片沿自身方向拉伸，对边保持固定。在 **Object properties** 面板输入精确位置、尺寸、旋转及透明度。
3. 点击画布上的文字，光标会落在点击处，可直接输入或拖选一段文字。`Enter` 换行，`Esc` 或点击其他位置结束编辑。直接拖动文字可移动整个文本框。点击 **Text** 添加标注后，直接输入即可替换占位文字。顶部 **Font** 可调整本机字体和字号，支持多选文字统一修改。**Object properties** 中也可修改内容、颜色和对齐。未安装的字体会使用替代字体。
4. 在画布或周围空白处按住鼠标拉框，选中完全框住的图片、文字和形状；向任意方向拖动均可，隐藏和锁定对象会跳过。按住 `Shift` 拉框可追加选择，`Shift + 点击` 可逐个增减选择。拖动任一选中对象即可整体移动，保持相对位置，一次 **Undo** 撤销整组移动。点击空白取消选择，拉框时按 `Esc` 放弃本次框选。也可使用 **Align** 工具；**Distribute horizontally** 将至少三个对象水平等距排列。在 **Layers** 中选择、隐藏或锁定对象。
5. 点击 **Save** 保存包含全部 slides 的 `.figure.json`：新项目首次选择位置，**Open** 打开的项目直接保存回原文件；**Save As…** 另选位置保存副本。点击 **Export** 可将当前 slide 导出为 PNG、SVG 或 PDF，或选择 **PPT** 导出可编辑 PowerPoint，选择 **HTML report** 导出全部 slides 的离线报告。

画布和字号的单位为 CSS px，按 **96 px / inch** 计算物理尺寸。预设为约 85 × 64 mm 单栏、180 × 120 mm 双栏和 120 × 120 mm 方形，整数像素会带来少量尺寸舍入。画布缩放只改变屏幕显示。

点击顶部 **Shapes**，按 **Custom Arrows / Lines / Rectangles / Basic Shapes / Block Arrows** 分类浏览或搜索，共 96 个可直接插入的形状，另有文本框和 5 个绘图工具。包含 9 种矩形、多边形、饼形、弦形、泪滴、框架、圆环、括号、心形、云、星形、立方体及 31 种块箭头；线条支持直线、肘形、曲线连接线，以及单向/双向箭头。拖动边缘控制点调整宽高；按住 **Shift** 拖动右下角可保持封闭形状的比例。圆仍可拉伸为椭圆。线箭头尖端随线宽调整，旋转字段可改变指向。

**Custom Arrows** 提供 **Arc arrow / Sweeping arrow / Fading curved arrow / Polyline arrow** 四种可编辑的实心矢量箭头。选择 **Draw curved arrow / Draw polyline arrow** 后，在画布逐点点击，按 **Enter** 或双击完成，**Esc** 取消；每条箭头最多 32 个节点。选中后拖动橙色节点改变路径，点击 **+** 增加节点，**Alt/Option + 点击节点** 删除（至少保留两个）。拖动节点时按 **Esc** 可取消本次修改。**Format Shape → Fill & Line → Arrow** 可以切换曲线/折线、单向/双向、三角/凹口尖端，并调整箭身、尾部及箭头尺寸；**Fade tail** 添加透明渐变，**Solid color** 恢复纯色，颜色和渐变在 **Fill** 中修改。拉伸箭头时箭身和尖端一起拉伸。节点与参数随 `.figure.json`、复制和撤销保存；PPTX 保留可编辑的封闭矢量路径，但重新导入 PPTX 不恢复此编辑器专用的节点参数。渐变或阴影的 PDF 导出沿用局部栅格化，SVG 和 PPTX 保留矢量几何。

**Curve / Freeform**：在画布依次点击控制点，双击或按 **Enter** 完成；Freeform 点击起点可闭合并填充，也可拖动绘制线段。**Scribble**：按住鼠标绘制，松开完成。**Esc** 取消，未完成的绘制不会写入项目。完成后可调整大小、旋转、样式，或撤销/重做。新增预设使用 PPT 几何生成的矢量路径，支持缩放；暂不提供 PowerPoint 的黄色几何调节手柄，连接线也不自动吸附到其他形状。

右键点击画布或 Layers 中的形状、图片，选择 **Format Shape… / Format Picture…**，可打开类似 PowerPoint 的右侧格式面板。面板按 **Fill & Line / Picture / Effects / Size & Properties** 分类，支持折叠分组；关闭按钮恢复常规布局。隐藏或浮动的属性面板会重新停靠，窄窗口下显示为右侧抽屉。右键菜单也提供复制副本、前移、后移、删除和图片裁剪；锁定对象只允许查看格式。选中对象后可用 **Shift + F10** 打开菜单，方向键选择，**Esc** 关闭。

选中形状后，**Format Shape → Fill & Line** 提供独立的 **Fill / Line** 折叠区。Fill 使用 **No fill / Solid fill / Gradient fill** 单选项；Line 提供对应的线条模式、线宽和 **Solid / Dashed / Dotted**。透明度同时提供滑块和百分比输入：**0% 完全不透明，100% 完全透明**；**Object Transparency** 控制整个对象。直线和箭头共用线条样式，虚线箭头的尖端保持实线。旧项目的透明度值继续保留；样式支持撤销、重做、复制、保存和重新打开。

这些形状在 SVG、PDF 和 HTML 报告中保留矢量，在 PPTX 中保留原生可编辑形状；PNG 和复制为图片保留透明度。PPTX 导入支持矢量预设/自定义路径，以及直线、肘形和曲线开放式箭头（连接线弯折位置使用默认中点）。PowerPoint 的原生箭头尖端和虚线间距可能与浏览器略有差异，整体透明度与半透明边框重叠处也可能因渲染器不同而略有差异。

矩形、圆角矩形、椭圆及预设/导入的矢量形状均支持 **Gradient fill**。渐变控件包括预设、**Linear / Radial** 类型、方向、线性渐变角度、2–16 个可增删/拖动的色标，以及所选色标的颜色、位置、透明度、亮度和 **Rotate with shape**。色标支持左右方向键微调，Shift 加快，Home/End 移至两端；双击色带可插入色标。**Line → Gradient line** 使用同一套控件。图片或纹理、图案、幻灯片背景填充不在此面板提供。PPTX 导入/导出保留原生可编辑的线性/径向渐变、亮度和旋转设置；SVG 与 HTML 报告保持矢量，PDF 按所选 DPI 单独渲染渐变对象。浏览器径向渐变尚未经过 PowerPoint 原生像素比对；非圆形路径渐变、区域焦点、不缩放方向及部分斜线投影仍会近似转换，并在 **Import notes** 提示。

形状菜单的数据由 `python3 scripts/build_shape_catalog.py` 从仓库内固定版本的 DrawingML 定义生成，`--check` 可检查生成结果。出处和许可证见 `resources/NOTICE-preset-shapes.txt`；生成器只在副本中修正三个环形箭头定义已知的多余操作数，不更改导入器的严格校验或上游资源。

自定义箭头检查：`node --test tests/vector-arrow.test.mjs tests/shape-catalog.test.mjs`；`node tests/vector-arrow-browser.mjs` 自动启动独立临时端口和 Chrome 上下文，验证绘图、节点拖动、撤销、复制、锁定、重新打开和导出（可用 `PLAYWRIGHT_MODULE` 指定 Playwright 路径）。

选中图片后，在 **Format Picture → Effects → Shadow** 勾选开关即可添加阴影。可以选择柔和、右下、下方或硬边预设，也可以用滑块或数值框调整颜色、透明度、大小、模糊、角度和距离。模糊与距离使用与 PPT 相同的 **pt** 单位，角度 `0°` 向右、`90°` 向下。默认效果为黑色、60% 透明、100% 大小、5 pt 模糊、0 pt 距离的居中柔和阴影；透明图片按实际轮廓投影。取消开关或选择 **No shadow** 可移除效果并保留参数。支持撤销、重做，锁定图片时无法调整。

阴影随项目、自动草稿、复制和副本保存；PNG、SVG、PDF、HTML 报告和复制为图片均保留效果，PPT 导出保留为可继续调整的原生阴影。不同渲染器的模糊边缘和半透明图片叠加效果可能略有差异。与其他内容一样，整页导出会裁掉画布外的部分。

选中图片，打开 **Format Picture → Effects → Soft Edges**。**All edges** 沿整个可见轮廓向内渐隐。**One edge** 只从一个方向渐隐，**Angle** 可用滑块或数值框调节。按图片自身的方向，**0° 为左、90° 为上、180° 为右、270° 为下**。中间角度产生斜向渐变。

需要圆弧过渡时，将 **Edges** 设为 **Radial**。在 **Fade from** 中选 **Left**，圆心位于图片左边中点，形成半圆形渐变。选 **Bottom left**，圆心移到左下角，形成四分之一圆形渐变。**Angle** 可将圆心沿图片边缘移动。**Radius** 控制圆的半径，以可见图片短边的长度为基准，范围为 **0–200%**。例如，图片短边为 200 px 时，50% 对应 100 px 半径。

单边和圆形羽化都支持 **0–300% Strength**。50% 时起点保留一半原有不透明度，100% 时起点完全透明。超过 100% 会让过渡区域内部进一步变淡。例如，强度从 100% 调到 200%，过渡中点的不透明度由原图的二分之一降到四分之一。**One edge** 的 **Size** 或 **Radial** 的 **Radius** 可独立控制范围。

宽度预设有 **1、2.5、5、10、25、50 pt**。将 **Size** 设为 **0** 可关闭羽化。形状和文字仍可使用整圈羽化。

PNG、SVG、PDF、HTML 报告及复制为图片均保留羽化。PDF 按所选 DPI 渲染带羽化的对象。PPTX 对整圈羽化使用 PowerPoint 原生 **Soft Edges**，对单边和圆形羽化使用带透明渐变的图片。保存 **.figure.json** 可在下次打开时继续调整角度、范围和强度。


PPTX 导入现在保留图片、原生形状、连接线和文字的外阴影，包括颜色、透明度、模糊、距离、大小、对齐和固定方向。形状也可在 **Format Shape → Effects → Shadow** 调整。带整组阴影的组合以可编辑 SVG 保存子图形与内部效果，外层阴影保持原生可调；不会把组阴影重复加到每个孩子。图片自身的实色或渐变描边可在 **Format Picture → Picture → Line** 编辑，并随 PNG/SVG/PDF/PPTX 导出保留。非均匀缩放、倾斜阴影及其他未支持效果会提示近似或省略；缺失的原始图片无法恢复其轮廓和阴影。

## 多页组图与面板

每个项目可包含 **1–100 个 slides**。在左侧 **Slides** 点击缩略图切换页面，用画布上方的 **Slide name** 重命名。

点击画布底部缩放控件旁的**四宫格按钮（Slide Sorter）**，或从 **View → Slide Sorter** 进入平铺视图。所有页面按项目顺序显示，单击选页，双击或按 **Enter** 回到该页编辑。用方向键可在网格中选页，按住 **Shift** 可连续多选，用鼠标拖动可跨行排序。触屏上可以上下滑动，选中一页后点 **Edit slide**。按 **Esc** 或点底部 **Normal view** 图标可返回画布。

- **New slide**：在当前页后插入空白页，沿用当前画布尺寸和背景。
- **多选**：按住 **⌘ / Ctrl** 点击缩略图可添加或取消选择，**Shift + 点击** 选择连续区间，**⌘ / Ctrl + Shift + 点击** 将区间加入已有选择。在 Slides 面板按 **⌘ / Ctrl + A** 全选；普通点击恢复单选。选中的缩略图高亮，当前画布对应页边框更深。
- **拖动排序**：拖动缩略图到插入提示线的位置；多选后拖动任一选中页会一起移动所有选中 slides，保持组内原顺序，包括不连续的选择。靠近列表边缘会自动滚动，可移动到最前或最后；按 **Esc** 或拖到列表外松开可取消。顺序调整可一次撤销/重做，保留当前页、内容和多选状态；保存项目及多页导出使用调整后的顺序。
- **Duplicate slide**：为所选的一张或多张 slide 生成副本，复制后的对象可独立编辑。
- **Copy / Paste**：复制所有选中 slides，再按原项目顺序一次插入当前页之后；也可用 **⌘ / Ctrl + C、V**。可跨项目粘贴，保留每页名称、尺寸、背景、原图、图层顺序及隐藏/锁定状态。空白页同样支持，共享素材只保留一份；一次撤销/重做处理整批 slides。
- **Delete slide**：删除选中 slides，可用 **Undo** 恢复；至少保留一页，全选时删除按钮禁用。在 Slides 面板按 **⌘ / Ctrl + D** 生成副本，按 **Delete / Backspace** 删除选中页。

**Slides、Assets、Layers、Canvas settings、Object properties** 是五个独立面板。拖动面板标题栏即可将它浮起并移动，也可点击 **Float**；浮动后拖动右下角调整面板大小。停靠时，拖动 Slides 的右边缘、Assets 的左边缘或右侧属性栏的左边缘调整栏宽；拖动 Layers、Canvas settings、Object properties 的底边调整各面板高度，内容较多时可在面板内滚动。窄屏下各栏自动堆叠，可调整面板高度。点击面板标题栏的 **Dock** 可将它放回原来的停靠位置并恢复停靠尺寸，点击 **Reset layout** 可恢复全部面板的默认位置和尺寸。用 Tab 聚焦尺寸手柄后，方向键可调整 10 px，按住 Shift 可微调 1 px；拖动时按 Esc 取消。

顶部 **View → Panels** 可分别勾选显示或隐藏这五个面板；隐藏后释放停靠空间，再次显示时保留原来的位置和大小。**Show all panels** 显示全部面板，**Reset layout** 显示全部面板并恢复默认位置和尺寸。

面板的显示状态、位置、大小和浮动状态会保存在当前浏览器中，刷新或重新打开同一本地地址时恢复；此布局不包含在 `.figure.json` 中。清理浏览器数据会清除保存的布局。面板布局只影响操作界面，不改变画布对象或导出内容。

**Assets** 是整个项目共用的素材库。点击缩略图或素材卡片会优先选中当前页已有的对应对象；如果仅其他页使用了该素材，则跳转到对应页并选中。当前页有多个副本时，保留已选副本，否则优先选中最上层的可见副本。尚未使用的素材会提示通过 **Place** 添加；只有点击 **Place** 才会从素材库向当前页插入新副本，点击或拖动卡片不会插入。**Layers** 只显示当前页的对象。每页的对象位置、文字、样式和画布设置独立；同一素材的 **Link** 或 **Refresh** 更新会反映在所有使用它的页面。

在 **Assets → Add folders** 选择本地文件夹，会递归导入其中及全部子文件夹里的 PNG、JPG、WebP、SVG 图片；也可直接把文件夹拖到 Assets 面板。可重复添加多个文件夹。素材按原目录层级显示，点击文件夹名称可折叠或展开，每层显示包含的图片数；展开后可看缩略图，点击素材选中已有对象，或点击 **Place** 添加到当前页。文件夹导入只添加素材，不会自动铺到画布上。无支持图片的空目录不会显示，其他类型文件会跳过，损坏或超限的图片会显示错误。

目录路径随项目、自动草稿和来源清单保存，同名图片在不同子目录中分别保留。浏览器支持时会关联原图；否则使用内嵌副本。文件夹导入是当次快照，不自动监控之后新增的文件。仍适用单图 25 MB、每次 100 MB / 6400 万解码像素和每项目 500 个素材的限制。

## 保存与本地文件关联

**Save** 保存的 `.figure.json` 包含全部 slides、当前页、对象、样式和一份共享的内嵌素材库，可以搬到另一台电脑重新打开。文件名、原始尺寸、格式、关联状态等来源信息保留在项目中；**Download source list** 下载整个项目的 `.sources.json`，包含跨页素材使用记录。

- **Open recent project**：列出本浏览器最近打开或保存的 10 个项目，点击读取原文件的最新内容；切换前仍会提醒尚未保存的修改。列表刷新后保留，需要时浏览器会重新请求读取权限。不能保留文件访问的条目显示 **Choose file again**，点击后重新选取文件。可逐项移除或 **Clear history**，只清除记录，不删除文件或当前草稿。
- **Save / ⌘或Ctrl+S**：通过 **Open** 选择的已有项目保存回原文件。新项目首次保存时选择文件名和位置，以后的 Save 使用同一文件；修改项目名称不会自动更换文件。
- **Save As… / ⌘或Ctrl+Shift+S**：每次选择新的保存位置，成功后后续 Save 使用新文件。取消或保存失败会保留原保存目标和当前修改。
- **AutoSave**：默认开启，顶部可关闭，设置会保留在当前浏览器中。停止编辑约 1.5 秒后，自动更新已授权写入的项目文件；首次使用先点 **Save** 选择位置。状态显示 **Saving… / Saved to file / Saved locally**；鼠标拖动完成后才写文件，保存期间新增的编辑会继续自动保存。Save As 成功后，AutoSave 也使用新的文件。
- **文件冲突保护**：Save 与 AutoSave 根据文件内容核对上次读取／保存的版本。发现外部修改时显示 **File changed — Save As**，保留当前草稿并阻止覆盖；用 Save As 保存到另一文件，或 Open 读取最新版本。Save As 选择同一个文件仍会检查冲突。刷新页面时，已保存的草稿读取文件当前内容；有未保存修改时保留草稿并核对原文件。旧版未保存草稿若没有可核对的版本记录，需要另存或重新打开文件。检查发生在写入前和提交前；浏览器接口不能与其他程序的写入做完全原子的锁定。
- 尚未选择文件或浏览器不支持直接写文件时，只自动保存浏览器草稿，不会反复下载或弹出选址窗口。恢复的文件权限需要重新授权时，显示 **Click Save to allow**；写入失败时显示 **AutoSave failed**，点击 Save 重试。关闭 AutoSave 仍保留本地草稿恢复。
- 支持直接文件访问的浏览器（如 Chrome、Edge）会在需要时请求写入权限。保存目标和草稿一起保留在当前浏览器中，刷新后可继续 Save；如果浏览器不能保留文件访问，Save 按钮提示该关联仅限本次会话。拒绝授权或写入失败时会显示错误，可重试 Save 或选择 Save As。
- 不支持文件选择与写入接口的浏览器仍可 Open，但 Save 和 Save As 只能下载副本，页面会明确提示，无法直接覆盖原文件。升级前已打开的草稿也没有原文件访问权限：首次 Save 需选择原文件位置，之后即可直接保存。

**Open** 兼容旧版单页 v1 项目：打开时将原有画布和对象迁移为第一页，保留素材与来源信息；下次 **Save** 将所选文件更新为多页 v2 格式。若要保留旧版文件，请使用 **Save As…** 保存到另一文件。

从 Finder 拖入图片或文件夹时，会自动保留浏览器提供的原文件关联。支持持久文件句柄时显示 **Local link + copy**；仅提供拖放文件条目的浏览器会保留当前页面会话内的关联，显示 **Session link + copy**，刷新页面后需重新拖入或 Link。素材卡片中的 **Refresh** 重新读取原文件，保留对象排版；**Link** 可重新选择来源。浏览器完全不提供可重复读取的关联时，只能导入副本，导入提示会说明这一点。

持久句柄保存在当前浏览器的本地存储中，不能随 JSON 项目转移；重启浏览器、切换浏览器或撤销权限后，可能需要重新授权。不支持句柄时，**Link** 通过文件选择更新素材副本。

从网页、截图工具或其他应用粘贴图片时，会自动把剪贴板提供的图片原始数据保存成应用目录下 `local-assets/pasted/` 中的独立文件，并在项目中记录相对路径与内容指纹。文件按内容指纹命名，保留 PNG、JPEG、WebP 或 SVG 格式；相同内容复用同一文件，已有文件不会被覆盖。这里保存的是剪贴板中的图片，不会重新下载网页原图。素材卡片显示 **Local file + copy**，项目仍包含可移植的内嵌副本。该目录不纳入 Git；撤销粘贴、删除画布对象或新建项目都不会删除已保存的源文件。

**Locate** 直接在 macOS Finder 中显示并选中素材的源图片，不再弹出选择原图窗口。优先使用本机已记录的位置或内容匹配的仓库路径；外部图片通过 Spotlight 在用户目录中按完整文件名及已有子目录路径查找。只有一个候选时直接显示当前源文件，即使它在导入后被修改、没有旧指纹或只是云端占位文件；不会因此更新项目中的图片副本或排版。多个候选时，在有限读取范围内用内容指纹尝试区分，无法唯一确定则显示提示，不猜测文件，也不弹出文件选择器。未找到时会提示文件可能移动、删除或尚未被 Spotlight 索引。自动识别的位置保存在本地忽略文件 `.local-locations.json` 中，不包含在项目导出中，同一 Link 的 Refresh 不会丢失位置。

粘贴图片使用自动保存到 `local-assets/pasted/` 的源文件；文件缺失时从内嵌副本恢复。明确记录为剪贴板来源但保存失败的图片，Locate 会重试保存。拖入或通过文件选择导入的图片不会被另存为粘贴副本。Locate 不更新 Link 关联；通过 Spotlight 查找外部图片时，不会为了内容校验下载云端占位文件。

自动保存图片与 Locate 需要通过新版 `start.command`、`npm start` 或 `python3 server.py` 启动本地服务；更新后需重启旧服务并刷新页面。普通静态服务器、旧服务或磁盘写入失败时，粘贴仍保留项目内嵌副本，但会明确提示本地源文件未保存；恢复服务后可点击 Locate 重试。

网页不能永久、无权限地读取任意本地路径。关联不可用时仍可使用项目中的副本，编辑和导出不会修改原图。浏览器会自动保存一份包含全部 slides 的当前草稿，但 **New project** 或 **Open** 会替换它；清理浏览器数据可能删除草稿和句柄。浏览器草稿与文件 AutoSave 分开保存；只有显示 **Saved to file** 才表示最新修改已写入项目文件。尚未保存到文件的修改仍会触发离开页面提醒。自动保存不保留历史文件版本，需要保留原版时先关闭 AutoSave，再使用 **Save As…** 另存。

## 导出

点击 **Export**，选择 **File format** 后点击 **Export file**。PNG、SVG 和 PDF 导出当前页，对话框会显示页名；**PPT** 和 **HTML report** 导出项目中的全部 slides，并显示总页数。要保留后续编辑能力，请使用 **Save** 保存项目。

| 格式 | 输出内容 |
| --- | --- |
| PNG | 整张图栅格化；可选 150、300、600 DPI，同时调整输出像素尺寸并写入对应分辨率元数据。 |
| SVG | 编辑器中的文本、形状和导入 SVG 保留为矢量，位图以栅格数据内嵌；字体不嵌入，接收方需要安装相同字体。 |
| PDF | 与画布物理尺寸一致的单页文档。文字转为矢量轮廓（不可搜索或作为文字编辑），实色形状保留矢量；图片保留源像素，SVG 资源、渐变形状和带阴影的图片按所选 150、300、600 DPI 单独栅格化。保留透明度，接收方无须安装相同字体。 |
| PPT (.pptx) | 按项目顺序导出全部 slides；文字和形状为 PowerPoint 原生可编辑对象，图片为可独立移动和缩放的内嵌图片。保留图层顺序、旋转和透明度，不导出隐藏对象。字体不嵌入。 |
| HTML report | 按项目顺序包含全部 slides、页名和目录的单个 `.html` 文件；图像和样式均已内嵌，可离线打开。文本、编辑器形状和导入 SVG 保留为矢量，位图为内嵌栅格，字体不嵌入。报告为只读，不能代替可编辑项目。 |

PNG 的栅格图宽度为 `画布宽度 × DPI / 96`，高度同理。PDF 页面按 `96 CSS px = 1 inch = 72 pt` 保留画布物理尺寸；**PDF effects resolution** 控制 SVG 资源、渐变形状和带阴影或羽化的对象的局部栅格化分辨率，不改变矢量文字、实色形状或其他图片的像素数。提高 DPI 不会补出原始图片中没有的细节；图片属性显示其当前排版下的有效分辨率。过大的阴影图像会被拒绝，请减小图片尺寸或阴影分辨率。

PDF 的文字轮廓通过本地 macOS 服务和系统 CoreText/CoreGraphics 字体框架生成，需要 macOS 与 Swift 命令行工具（Xcode Command Line Tools）。请使用 `start.command`、`npm start` 或 `python3 server.py` 启动，更新后重启旧服务。使用本机安装的字体和系统字体回退，希腊字母、中文等随字体轮廓写入 PDF。普通静态服务器、不支持的系统或文字轮廓服务不可用时，会显示导出错误，不会自动把整页转成位图。只含形状和图片、没有编辑器文字对象的页面无需文字轮廓服务；导出过程不会将项目或字体发送到远程服务。

导入的 SVG 保留为矢量文档，包括路径、文本、分组、线性/径向渐变、透明度、裁剪和静态阴影滤镜。选中后点击 **Edit SVG elements**（或双击图形），可在元素列表中修改路径、填充/描边、文字、变换、渐变色标和阴影的偏移/模糊/颜色。共享渐变或滤镜的修改会影响同一 SVG 内引用它的元素。**Apply** 只修改选中的副本，支持撤销/重做及保存重开；源 SVG 的内部元素在专用编辑窗口中编辑，不会自动拆成主画布上的独立对象。旧项目若保留了原始 SVG，可点击 **Restore editable SVG** 恢复。文本若已转为路径，则仍按路径编辑。

PPT 导出在浏览器中本地完成，无须安装 PowerPoint 或联网。所有页面使用第一页的尺寸；尺寸不同的页面会等比缩放、居中，空白区域为白色。超出 PowerPoint 1–56 英寸范围的第一页会连同内容等比缩放到支持的范围，极端长宽比会提示错误。导出窗口会显示实际尺寸和缩放说明。编辑器中文字按原有换行保留；接收方需安装相同字体，否则排版可能变化。位图内部的曲线、坐标轴和文字仍是图片内容；SVG 以 SVG 源文件和 PNG 兼容预览一同嵌入 PPTX，重新导入本编辑器时优先恢复 SVG。PPTX 中保留为 SVG 图形，不自动拆成 PowerPoint 原生形状；PowerPoint 对复杂 SVG 滤镜的显示取决于其版本。WebP 在导出时转成 PNG。若要回到本编辑器继续编辑，请保留 `.figure.json`。专用 PDF 导出目前会按所选 DPI 渲染导入 SVG（含渐变/阴影）；需要保持这些元素为矢量时，请导出 SVG。

HTML 报告下载后可以直接在浏览器中打开，无须启动编辑器或联网；它不加载外部图像、字体或脚本。用目录跳转到各页，使用浏览器的 **Print** 打印，或在浏览器支持时保存为 PDF。打印版会调整页面排版和缩放，浏览器也可能将部分内容栅格化；需要确定的论文图尺寸或 DPI 时，请使用单页 SVG、PNG 或专用 PDF 导出。继续排版和编辑请保留 `.figure.json`。

## MP4 视频

使用 **Add images / MP4**、拖放或 **Add folders** 导入 MP4。单文件上限 25 MB，每次导入上限 100 MB；视频原始字节与封面一起保存在 `.figure.json`，重新打开不依赖原始文件路径。建议使用 H.264 视频与 AAC 音频；不重新编码，无法在当前浏览器解码或没有视频画面的文件会提示错误。

画布和页面缩略图显示视频第一帧及播放标识。在 Assets 点击 **Preview**，或选中视频后在属性面板点击 **Preview video**，可播放、暂停、拖动进度。视频可移动、缩放、旋转、隐藏、复制和跨页粘贴；暂不提供视频裁切、剪辑或阴影。

选择 **Export → PPT** 后，原始 MP4 与封面嵌入 `.pptx`，无需随 PPT 另带视频文件。在桌面 PowerPoint 的幻灯片放映中点击视频播放。隐藏或未放置的视频不会进入 PPT，重复放置同一视频只嵌入一份原始文件。播放兼容性取决于 PowerPoint 和系统支持的编码。

PNG、SVG、PDF、HTML 报告及复制为图片使用封面帧；这些静态输出不包含可播放视频。

## 图片裁切

选中一张图片，在 **Format Picture → Picture → Fit, Crop & Source** 中调整。**Fit proportionally** 将内容等比居中，适合已有固定面板尺寸的谱图。**Stretch to frame** 把内容拉伸到整个图框。切换时会保留当前图框、裁剪范围和旋转角度。

点击 **Crop**（已裁切时为 **Edit crop**）。在完整原图预览上拖动四边、四角调整范围，拖动框内移动选区，然后点击 **Apply crop**。**Cancel** 或 `Esc` 放弃本次调整。**Full image** 将预览选区恢复为完整图片，仍需点击 Apply。

点击 **Restore original** 可恢复完整图片。裁切和恢复均支持撤销与重做。原图保存在共享素材中，每个图片对象有独立裁切范围，复制对象或页面、保存再打开均保留范围。等比居中时，裁切和恢复都使用现有外框。拉伸填满时，裁切和恢复会按源图片当前的缩放和旋转调整图框。锁定图片需先解锁。

PNG、SVG、PDF、HTML 报告、页面缩略图和跨应用复制均显示裁切后的区域。PPT 导出使用原生可编辑裁切并保留完整嵌入图片。SVG、HTML、PPT 和项目文件仍包含完整源图，裁切只控制可见范围。刷新或重新链接素材后，沿用原有的相对裁切范围。

## 快捷键

`⌘` 用于 macOS，其他系统使用 `Ctrl`。除保存外，下列快捷键在未编辑输入框时生效。

| 操作 | 快捷键 |
| --- | --- |
| 保存项目 | `⌘ / Ctrl + S` |
| 另存项目 | `⌘ / Ctrl + Shift + S` |
| 撤销 / 重做 | `⌘ / Ctrl + Z` / `⌘ / Ctrl + Shift + Z`；也可 `Ctrl + Y` |
| 复制所选 / 粘贴 | `⌘ / Ctrl + C` / `⌘ / Ctrl + V` |
| 复制 / 粘贴所选 slides（先点击缩略图） | `⌘ / Ctrl + C` / `⌘ / Ctrl + V` |
| 全选 slides（焦点在 Slides 面板时） | `⌘ / Ctrl + A` |
| 剪切所选 | `⌘ / Ctrl + X` |
| 直接生成副本 / 全选可见对象 | `⌘ / Ctrl + D` / `⌘ / Ctrl + A` |
| 删除所选 / 取消选择 | `Delete` 或 `Backspace` / `Esc` |
| 移动 1 px / 10 px | 方向键 / `Shift + 方向键` |

先点击画布上的图片、文字或形状，再用 **Cmd+C → Cmd+V** 复制粘贴；支持多选、跨 slide，以及在编辑器项目之间粘贴。副本保留尺寸、样式、图层顺序和图片副本，可独立移动与编辑；每次粘贴略微偏移，支持撤销/重做。复制的对象数据通过系统剪贴板传递，后续复制外部内容会替换它。

使用 **Cmd+X → Cmd+V** 可剪切并移动所选对象，也可粘贴到支持图片的其他应用。剪贴板写入成功后才移除原对象，一次撤销可恢复；写入失败或等待期间原对象发生变化时保留原对象。锁定对象不会被剪切。在文字输入框内，Cmd+X 仍剪切选中的文字。

从截图工具或其他应用复制的 PNG、JPG、WebP、SVG 图片，也可点击画布后直接 **Cmd+V** 导入；来源应用需要向剪贴板提供图片数据，仅有文件路径或网页链接时请使用 **Add local images**。在文字输入框内，复制粘贴仍编辑文本。

浏览器支持系统图片剪贴板时，**Cmd+C** 同时复制透明背景 PNG，随后可在 PowerPoint、微信等支持图片粘贴的应用中按 **Cmd+V**。多选对象会合成为一张图片，保留排版、旋转和透明度；粘回本编辑器仍保持各对象可编辑。PNG 和可编辑对象共同写入成功后，底部显示 **Copied**，再进行粘贴；若写入失败，会显示 **Copy failed**，此时不能认为对象已经复制，可重试或使用 **Export**。不支持系统图片写入的旧浏览器仅复制编辑器对象，并会明确提示。复制图片会按原图分辨率和文字清晰度生成，并受输出像素上限保护；图片内部文字和曲线仍是图片内容。

## 示例与本地素材

**Load example** 优先打开本机可选的 `examples/local-demo.figure.json`。没有该文件时，应用使用代码生成的合成示例；新克隆的仓库可以直接运行，无须论文或外部素材。

本地的 `examples/`、`evidence/`、`chat_history.md`、`.local-backups/` 和用户保存的图稿不纳入 Git。已有的论文示例、PPTX、原始图片、派生图片、来源清单与报告保留在本机。通过 **Open** 可以直接打开保存在其他位置的 `.figure.json`，无须复制到仓库。

### 从 PowerPoint 直接粘贴整页

在 PowerPoint 左侧选择**一张幻灯片缩略图**，按 **⌘C**。回到本机 Figure Editor，点击顶部 **Paste PowerPoint**，会在当前页后插入新 slide；文字、图片、支持的形状分别可编辑。支持撤销、重做、保存和重新打开。形状可调整位置、大小、旋转、填充及线条；混合格式文字可能拆成多个文字对象。**Paste notes** 会列出近似转换及未保留内容。

在画布或 Slides 面板按 **⌘V** 时，浏览器若提供 Office 的 `ppt/slides` 数据会直接转换；若只提供 PNG，则在本机辅助程序就绪且 PNG 字节指纹完全匹配时读取同一份 PowerPoint 数据。若只粘贴成图片，可撤销后用 **Paste PowerPoint**。普通截图仍按图片粘贴，Figure Editor 自身对象和 slide 的剪贴板优先。

系统剪贴板入口需要 macOS、本地服务和 Apple Command Line Tools。服务启动只预编译读取工具，不读取剪贴板；仅用户触发粘贴时读取 allowlist 内的 Office 数据，不上传或修改剪贴板。网页静态托管及其他系统可使用 **Import PPTX**。一次只能复制一页；多页复制会提示使用 PPTX 选页导入。新版本需重启本地服务并刷新编辑器。

支持常见预设形状和有界自定义路径，复杂图表、SmartArt、OLE、部分连接线箭头、阴影和文字特效仍有限制，字体和浏览器文字测量也可能带来细微排版差异。导出 PPTX 时形状路径保持可编辑。

### 整份 PowerPoint 作为新项目打开

在 **Import PPTX** 中选择文件，点 **Open all as new project**，按源文件顺序导入全部页（最多 100 页）。新项目的画布对象可以编辑，**Save** 将它们与完整原始 PPTX 一起保存。项目可能包含原演示文稿的备注、隐藏内容和未使用的母版；分享项目时也会分享这些原始内容。

未改动的整份项目导出 **PPT** 时保留原始 PPTX 字节，包括母版、主题、占位符和备注。选 **PDF · Original PowerPoint layout · All slides** 时，本机安装的 Microsoft PowerPoint 负责排版，所有页面一起导出。修改内容后，**PPT** 使用当前可编辑对象生成文件；打印修改后的某一页使用 **PDF · Vector text + shapes**。单页插入不嵌入其他页或完整原文件。

### 从 PowerPoint 导入一页

点击顶部 **Import PPTX**，选择 `.pptx` 文件，然后在 **Choose a slide** 中选择页码。窗口显示转换后的预览、独立对象数量和 **Import notes**；点击 **Insert as new slide**，在当前页之后插入该页，自动切换到新页。一次 Undo 可撤销整页导入，Redo 可恢复；导入不会替换现有页面或改写原 PPTX。

图片与文字分别可编辑，保留画布尺寸、对象位置、尺寸、旋转、图层顺序及常见主题/母版样式。PNG、JPEG、WebP 图片保留源数据，普通裁剪保留完整原图，可用 **Restore original** 恢复。SVG 保留为可编辑矢量文档；PowerPoint 同时存储 SVG 和 PNG 预览时优先读取 SVG，缺失或不受支持时保留 PNG 预览并提示。分组展开为独立对象；文本按本机字体测量换行，混合样式、特殊行距可能拆成多个可编辑文字对象。编辑后的内容随 `.figure.json`、保存/重开及现有导出一起保留。

这是支持常见科研排图元素的导入器，不是完整 PowerPoint 渲染器。矩形、直线和支持的预设/自定义形状保持独立可编辑；椭圆、圆角矩形、直箭头和弯箭头使用矢量路径，线性渐变保留颜色、透明度和方向。如果 PPTX 保存了兼容的 SmartArt 布局，导入器会将其转换为可编辑的形状和文字。缺少兼容布局的 SmartArt、图表、表格、OLE、未支持的复杂形状或 EMF/WMF 等图片会跳过并在预览中说明。部分连接线箭头样式、文字装饰和特效不保留。字体替换和 PowerPoint/浏览器的文字测量差异可能影响排版，请检查预览。图内已有曲线和坐标轴仍然是图片内容。

需要通过 **start.command** 或 **npm start** 运行本地服务；旧服务需重启后刷新页面。PPTX 在本机读取，不上传到云端，不需安装 PowerPoint。单个 PPTX 上限 100 MB、1–500 页，单页最多 2,000 个转换后对象，图片仍受现有素材限制。`.ppt` 请先在 PowerPoint 中另存为 `.pptx`。

旧的 `scripts/extract_pptx_example.py` 仍是针对已检查的第 4 页布局编写的示例转换工具，不保证适用于其他 PPT；必须显式提供本地 PPTX 路径：

```sh
python3 scripts/extract_pptx_example.py /path/to/source.pptx
```

该脚本会在本地 `examples/` 中写入转换结果；已有结果请先备份。可选的本地素材验证使用现有转换清单和 PPTX 副本，不是运行应用的前提：

```sh
python3 scripts/verify_pptx_example.py
```

默认只输出检查结果，不改写素材或报告。追加 `--check-original` 可读取清单记录的原始文件路径并核对哈希；追加 `--report /path/to/report.json` 可保存报告。私人图稿及转换清单始终保持本地。

图片内部已有的曲线、坐标轴和公式仍是图片内容。编辑器没有持续自动重排的富文本框或组合对象；PPTX 导入时将换行和分组转换为普通对象。旧转换示例中预先烘焙到派生图片的裁剪，只能恢复到该派生图片自身的完整范围；原始 PPT 图片另行保留。

## 开发

应用使用原生 JavaScript 模块，无 npm 依赖。界面使用本地 Figtree 字体和 Magma 配色；字体许可证位于 `assets/fonts/OFL-Figtree.txt`。

在本仓库根目录运行单元测试（需要 Node.js）：

```sh
npm test
python3 -m unittest discover -s tests -p 'test_server.py'
```

文件冲突、异步素材更新与尺寸有效性的回归检查使用独立服务 `python3 server.py --port 18766`，然后运行 `npm run test:integrity`（需要 Playwright 与 Chrome；可用 `PLAYWRIGHT_MODULE` 指定已安装的模块路径）。每个场景使用新的浏览器 context 和合成 OPFS 文件，覆盖干净／脏草稿恢复、外部修改、旧版草稿、Save As 恢复、Refresh / Link 乱序与项目切换，以及尺寸编辑后的保存、撤销、重做和刷新。不要改用正常编辑器的端口。

启动本地服务器后，打开 <http://127.0.0.1:8766/tests/browser.html>，点击 **Run checks**，验证实际图片解码、SVG 安全检查和 PNG/SVG 导出。所有自动测试均使用合成数据，无须私人论文素材。

面板布局检查使用独立端口：`python3 -m http.server 18768 --bind 127.0.0.1`，打开 <http://127.0.0.1:18768/tests/windows.html>，点击 **Run panel layout checks**。验证停靠尺寸调整、取消、浮动与停靠、刷新恢复、重置及窄屏布局；检查完成后恢复测试端口原有的布局设置。

PPT 导出的浏览器集成检查使用 <http://127.0.0.1:18766/tests/pptx.html>，点击 **Run PPT checks**，验证实际 Export 窗口、多页下载、WebP 转 PNG、出错后恢复及其他格式切换。它仅使用合成素材并替换测试端口下的草稿。

PPTX 导入检查需运行本地 API：`python3 server.py --port 18767`，打开 <http://127.0.0.1:18767/tests/pptx-import.html>，点击 **Run PPTX import checks**。覆盖选页/预览、独立文字编辑、裁剪素材、保存/重开、撤销/重做、取消与无效文件；只使用合成 PPTX，并替换该测试端口的草稿。解析器及 API 测试：`python3 -m unittest discover -s tests -p 'test_pptx_import*.py' -v`。

PDF 导出的浏览器集成检查须使用 macOS 上新版 `server.py` 的独立测试端口 `18766`，打开 <http://127.0.0.1:18766/tests/pdf.html>，点击 **Run PDF checks**，验证当前页下载、物理尺寸、矢量形状和希腊/中文文字轮廓、图片源像素、阴影 DPI、透明度、格式切换及导出错误后的恢复；页面也提供合成 PDF 和 PNG 对照文件。它同样仅替换测试端口下的草稿。

图片阴影检查使用独立端口：`python3 -m http.server 18767 --bind 127.0.0.1`，打开 <http://127.0.0.1:18767/tests/shadow.html>，点击 **Run image shadow checks**。验证实时控件、撤销重做、保存重开、锁定、副本独立性及透明/裁剪图片的实际导出像素；仅使用合成素材和测试端口草稿，不写系统剪贴板。

文件夹导入的浏览器集成检查使用独立端口，避免覆盖平时的草稿：在仓库根目录运行 `python3 -m http.server 18766 --bind 127.0.0.1`，打开 <http://127.0.0.1:18766/tests/folders.html>，点击 **Run folder checks**。检查目录选择和拖放、预览、撤销/重做、Refresh、Save/Open、来源清单及并发导入取消；仅替换该测试端口下的草稿。

Locate 的浏览器检查使用同一独立测试端口的 `/tests/locate.html`，通过模拟本地服务验证按钮、兼容旧服务的取消结果和失败恢复；不打开 Finder。Python 检查覆盖本地服务的来源校验、路径限制和 Finder 调用参数。

保存项目的浏览器检查使用 `/tests/project-save.html`，验证 Open 后 Save 回原文件、首次选址、Save As 切换目标、快捷键、取消与失败恢复、保存期间编辑，以及刷新后的文件关联。选择器使用测试句柄模拟，持久化检查只写浏览器测试来源的私有文件，不触碰用户项目。

AutoSave 专项检查使用同一独立端口 `18766` 的 `/tests/autosave.html`，点击 **Run autosave checks**。验证连续输入合并保存、拖动与撤销/重做、权限失效、写入失败、保存期间继续编辑、开关持久化、切换项目与 Save As 目标，以及真实浏览器私有文件的自动写入和刷新恢复；只使用合成项目和测试端口草稿。

最近项目检查：在独立端口 `18766` 启动服务后运行 `node tests/recent-projects-browser.mjs`（需要 Playwright 与 Chrome，可用 `PLAYWRIGHT_MODULE` 指定模块路径）。验证列表顺序、刷新恢复、读取最新文件、未保存修改提示、Save As、文件丢失、清空/移除记录和文件选择回退；使用隔离浏览器中的合成项目。

复制粘贴的浏览器检查使用 `/tests/clipboard.html`，通过合成剪贴板事件、模拟系统写入与 PNG 解码验证同页/跨页粘贴、撤销重做、外部图片导入、文本输入保护和图像输出；**Run Clipboard checks** 不修改系统剪贴板。单独点击 **Copy test selection to system clipboard** 会把测试素材写入系统剪贴板，可切换到其他应用粘贴验证；也可在测试画布实际按 Cmd/Ctrl+C、Cmd/Ctrl+V 检查。

图片裁切的浏览器检查使用独立测试端口的 `/tests/crop.html`，点击 **Run crop checks**，验证八个裁切手柄、移动选区、取消、撤销/重做、恢复原图、保存重开和像素级导出结果；仅使用合成图片。

图片拉伸检查使用 `python3 server.py --port 18767`，打开 <http://127.0.0.1:18767/tests/resize.html>，点击 **Run stretch checks**，验证四边独立拉伸、等比例缩放、撤销/重做、保存重开及 PNG/SVG 输出；仅替换此测试端口的合成草稿。

画布框选检查使用独立端口：`python3 -m http.server 18769 --bind 127.0.0.1`，打开 <http://127.0.0.1:18769/tests/marquee.html>，点击 **Run marquee checks**，验证双向框选、追加选择、旋转和锁定对象、缩放与滚动、取消、整组移动及撤销重做；仅替换该测试端口的合成草稿。

`.gitignore` 仅允许应用代码、测试、文档、启动配置和字体进入仓库。添加新代码文件时请同步更新允许列表；不要强制添加用户图稿、凭据、运行数据或生成包。

迁移时保持了 `http://127.0.0.1:8766/` 地址和浏览器存储键。使用同一浏览器访问同一地址，可以继续使用原有草稿和布局；仍请定期使用 **Save** 保存独立项目文件。

MP4 集成检查使用独立测试端口 `18766`：打开 `/tests/video.html`，点击 **Run video checks**。测试合成 H.264/AAC 视频的导入、文件夹导入、保存/重开、预览、PPTX 内嵌字节、封面及静态输出，不使用私人素材。测试源为 `tests/fixtures/video.mp4`（6 秒、320 × 180 的 FFmpeg testsrc2 与低音量合成正弦音）。

Slide 拖动回归：`node --test tests/slide-order.test.mjs`；独立测试地址打开 `tests/slide-order.html`，验证拖动、多选排序、取消、撤销和保存后重开。

素材选择回归：在独立测试端口 18766 或 18768 打开 `tests/asset-selection.html`，验证跨页选择、多副本选择、未使用素材、Place 和禁止拖入插入。

面板回归：`node --test tests/windows.test.mjs`，并在独立端口 18768 打开 `tests/windows.html`，检查隐藏、再次显示、浮动窗口位置、刷新恢复和 Reset layout。

渐变描边检查：在隔离端口运行 `python3 server.py --port 18768`，打开 `http://127.0.0.1:18768/tests/gradient-stroke.html`，点击 **Run gradient stroke checks**。合成样例覆盖 PPTX 导入、零宽/零高线段的实际像素、半透明箭头、边框编辑/复制/撤销、保存重开及 PNG/PDF/PPTX 导出。

SVG 编辑检查：在隔离测试端口运行 `python3 server.py --port 18768`，打开 `http://127.0.0.1:18768/tests/svg-editor.html`，点击 **Run SVG editing checks**。测试只使用合成数据，验证原貌像素比较、内部编辑、撤销、保存重开、旧 SVG 恢复及 PPTX 矢量往返。

原生阴影检查：在隔离测试服务打开 `tests/native-shadow.html`，点击 **Run shadow checks**。覆盖旋转对象的固定方向阴影、超框文字、图片渐变边框、PPTX 往返、PDF 和包含嵌套 SVG 的组合阴影。页面提供合成 PDF 样张供独立渲染核对。

PowerPoint 粘贴验证：在隔离测试服务中打开 `tests/pptx-paste.html`，验证 Office 数据导入、独立对象编辑、保存重开、撤销重做、取消，以及普通 PNG 回退。测试使用合成 PPTX，不读取系统剪贴板。

羽化开发验证：`node --test tests/soft-edge.test.mjs`、`python3 -m unittest discover -s tests -p 'test_soft_edge.py'`。启动 `python3 server.py --port 18792` 后运行 `node tests/soft-edge-browser.mjs`（可用 `PLAYWRIGHT_MODULE` 指定 Playwright 路径）；使用独立 Chrome 上下文和合成图片检查控件、保存重开、撤销、透明/裁剪图片像素及导出，产物保存在系统临时目录。
