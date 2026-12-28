import { practicalGuides } from "./guide-cases.mjs";

const published = "2026-10-19";

function figure(name, alt, caption) {
  return `<figure class="guide-figure"><img src="/guides/images/${name}.jpg" width="1280" height="${name === "json-format" ? 1400 : 900}" alt="${alt}" loading="lazy" decoding="async"><figcaption>${caption}</figcaption></figure>`;
}

export function screenshot(name, width, height, alt, caption) {
  return `<figure class="guide-figure"><img src="/guides/images/${name}.png" width="${width}" height="${height}" alt="${alt}" loading="lazy" decoding="async"><figcaption>${caption}</figcaption></figure>`;
}

function faq(items) {
  return `<div class="guide-faq">${items.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>`;
}

export const guides = [
  {
    slug: "image-format-conversion",
    finding: "同一张图转成 WebP 留住了透明区域，转成 JPG 后四角变白。",
    modified: "2026-12-23",
    relatedTools: {"convert:image": "透明图片该选哪种格式？"},
    title: "JPG、PNG、WebP 怎么选？图片格式转换指南",
    shortTitle: "把图片转成合适的格式",
    category: "图片转换",
    description: "把同一张透明 PNG 分别转为 WebP 和 JPG，比较下载文件的字节数、尺寸和透明像素，排查白底、体积变大和尺寸不符。",
    question: "图片转成 JPG，透明的地方怎么变色了？",
    summary: "JPG 存不下透明度。给网页做图标，可以用透明 PNG 样例转一次 WebP，把结果分别放在深色和浅色背景上，检查边缘有没有一圈白边。",
    searchTerms: ["透明背景变黑", "图片透明背景", "JPG 背景变白", "PNG 转 JPG 背景变黑"],
    tool: "十三月格式转换",
    toolUrl: "https://convert.afeiii.com/image/",
    contents: [["choose", "选哪种格式"], ["steps", "转换步骤"], ["quality", "照片和小字对比"], ["check", "检查下载结果"], ["faq", "常见问题"]],
    body: `
<section id="choose"><h2>先按用途选格式</h2><p>格式转换适合解决“接收方不支持这个格式”一类问题。先查看对方要求的扩展名、尺寸和文件大小，再决定目标格式。</p><div class="guide-table"><table><caption>三种常见静态图片格式</caption><thead><tr><th scope="col">格式</th><th scope="col">适合什么</th><th scope="col">需要留意</th></tr></thead><tbody><tr><th scope="row">JPG / JPEG</th><td>照片，以及要求 JPG 的提交页面</td><td>有损压缩，不支持透明背景</td></tr><tr><th scope="row">PNG</th><td>透明图标、界面截图、文字边缘</td><td>无损编码；照片类内容的文件可能较大</td></tr><tr><th scope="row">WebP</th><td>支持 WebP 的网页与应用</td><td>支持透明、有损与无损编码；先确认接收方兼容</td></tr></tbody></table></div><p>这些是格式本身的特点。本站具体可转换的范围见<a href="https://convert.afeiii.com/formats/">支持范围与实测结果</a>；列表中的每一种格式组合并未全部验证。</p></section>
<section id="steps"><h2>跟着样例：PNG 转 WebP</h2><p>可以先下载这张 <a href="/guides/examples/sample-transparent.png" download>480 × 320 透明 PNG 样例</a>。它只含演示图形与文字，不含个人信息。</p><ol class="guide-steps"><li>打开<a href="https://convert.afeiii.com/image/">图片格式转换</a>，点“PNG → WebP”再选样例。文件卡片会预选 <code>.webp</code>。</li>
<li>点“全部转换”。第一次需要加载转换引擎。顶部的“全部设置为”有时会显示 N/A，单张图的目标格式看文件名下方的下拉框。</li>
<li>完成后点卡片右下角的向下箭头“下载此文件”。旁边的圆形箭头会重新转换。</li>
<li>回到图片转换页，点“PNG → JPG”，重新选择原始 PNG。这样两个结果都来自同一张原图。</li></ol>
${screenshot("image-done", 810, 370, "样例卡片显示 .webp，右下角下载箭头位于圆形箭头右侧", "上方批量设置显示 N/A 时，这个文件的输出格式仍然是 WebP。")}
<h3>同一张透明图，JPG 的体积是原图的 3.34 倍</h3>
<p>用桌面 Chrome 下载两份结果后，我逐个打开文件，读取尺寸和像素的透明度。三张图都是 480 × 320 像素。下面只统计完全透明的像素，半透明的边缘没有算进去。</p>
<div class="guide-table"><table><caption>sample-transparent.png 的两次转换</caption><thead><tr><th scope="col">文件</th><th scope="col">字节数</th><th scope="col">完全透明像素</th><th scope="col">左上角</th></tr></thead><tbody>
<tr><th scope="row">PNG 原图</th><td>2,675</td><td>57,655</td><td>透明</td></tr>
<tr><th scope="row">WebP</th><td>1,658</td><td>57,655</td><td>透明</td></tr>
<tr><th scope="row">JPG</th><td>8,922</td><td>0</td><td>白色</td></tr>
</tbody></table></div>
<p>这张图只有大块纯色和少量文字，WebP 比原图小约 38%。换成相机拍的照片，大小排序完全可能不同。若上传框要求宽度不超过 400 像素，这三份文件都过不了，需要先缩放尺寸。</p>
<h3>白底和透明底怎么看出来？</h3><p>把图放到一张深色幻灯片上。左上角能透出幻灯片底色，才说明那里是透明的。若已经得到一张白底 JPG，把它转回 PNG 也只会留下白底。重新找出透明原图，再按接收方支持的格式导出。</p>
${screenshot("image-background", 960, 370, "同一张样例放在深蓝色背景上，透明 PNG 的四角透出底色，铺白导出的 JPG 四周为白色", "用同一份 PNG 在浏览器模拟铺白导出。看矩形外的四个角，深色底上差别最明显。")}</section>
<section id="quality"><h2>照片能压到 20 KB，小字表格也值得这样压吗？</h2>
<p>假设上传上限是 20,000 字节。我把<a href="https://science.nasa.gov/resource/the-blue-marble/">NASA 阿波罗 17 号拍摄的地球照片</a>等比缩到 320 像素高，两侧补黑；又画了一张含 8 行金额和状态的表格，字号 13 像素。两块画布都是 480 × 320。</p>
<div class="guide-table"><table><caption>同一画布分别导出三次，单位为字节</caption><thead><tr><th scope="col">画面</th><th scope="col">PNG</th><th scope="col">JPG 0.65</th><th scope="col">JPG 0.92</th></tr></thead><tbody>
<tr><th scope="row">地球照片</th><td>117,637</td><td>13,592</td><td>25,707</td></tr>
<tr><th scope="row">小字表格</th><td>43,021</td><td>19,559</td><td>35,286</td></tr></tbody></table></div>
${screenshot("image-compare", 960, 564, "第一行对比地球照片，第二行对比小字表格，从左至右为 PNG 和两档 JPG", "桌面 Chrome 的对照截图。左列是重新导出的 PNG，字节数不代表 NASA 原始照片的大小。")}
<p>两张图都只有 0.65 档满足这个上限。照片用于小缩略图时，先看云层和海岸线；表格要拿去核对金额，我会先看第一行的 12.08 和最后一行的 19.08，尤其是小数点。如果字边发虚，宁可裁掉无关区域再试，也别把同一份 JPG 反复转存。</p>
<p>这组对照单独用了 Chrome 的 <code>canvas.toBlob</code>。从同一画布分别导出 PNG 和 JPG，给 JPG 传入 0.65、0.92 两个质量参数。它们不是站内转换页的档位，也不表示文件会缩小相应的百分比。浏览器版本、字体和画面都会影响结果。</p></section>
<section id="check"><h2>下载后检查三个地方</h2><ul><li><strong>像素尺寸：</strong>上方透明图样例应仍为 480 × 320。改变格式不等于改变分辨率，也不会自动满足证件照或平台尺寸要求。</li><li><strong>背景：</strong>转 WebP 后检查透明区域；转 JPG 后透明区域会变成不透明背景。底色是否符合要求，需要打开输出文件确认。</li><li><strong>体积与细节：</strong>比较字边、细线、颜色和文件大小。转换后可能变大；已经丢失的细节不会因为转成 PNG 而恢复。</li></ul><aside class="guide-note"><strong>文件在哪处理？</strong><p>图片在当前浏览器中转换，本站不提供文件上传或远程转换后端。网页和引擎资源仍需联网下载；大图与批量处理会占用设备内存。</p></aside></section>
<section id="faq"><h2>常见问题</h2>${faq([
      ["把 .png 后缀改成 .jpg 就可以了吗？", "不可以。修改文件名不会改变内部编码。请使用转换工具生成新文件，再检查能否打开。"],
      ["为什么转成 JPG 后背景变了？", "JPG 不支持透明通道。透明部分需要被填成不透明颜色，转换后的底色不一定符合你的用途；需要透明时优先保留 PNG，或使用支持透明的 WebP。"],
      ["为什么转换后没有明显变小？", "体积取决于原图内容、原有压缩和输出编码。转换并不保证压缩比例；想满足某个平台的上限，需要以下载文件的实际字节数为准。"],
      ["转换失败或一直等待怎么办？", "先用本页的小样例重试，确认网络能加载引擎；再尝试较小的单张图片或更新的桌面浏览器。若仍失败，记录输入与目标格式、浏览器和错误提示，通过页面底部邮箱反馈。"],
    ])}</section><section class="guide-sources"><h2>参考与验证范围</h2><p>格式特点参考 <a href="https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types">MDN 图片格式指南</a>。本页步骤基于当前正式工具与演示样例核对；不能推断所有图片、色彩配置、浏览器或设备都兼容。</p></section>`,
  },
  {
    slug: "merge-compress-pdf",
    finding: "两页文字从 1,145 字节涨到 26,798 字节，文字也选不中了。",
    relatedTools: {"pdf:merge-pdf": "合并前怎么调整页序？", "pdf:compress-pdf": "为什么压缩后反而变大？"},
    modified: "2026-12-28",
    title: "PDF 怎么合并和压缩？顺序、清晰度与下载检查",
    shortTitle: "把 PDF 合好，再按需压缩",
    category: "PDF 文档",
    description: "合并 PDF 时怎样只取附件的第 1、2、5 页？用两组样例核对页序，对比压缩前后的文件大小、文字和纸张尺寸，判断上传时该交哪一份。",
    question: "两页 PDF，为什么越压越大？",
    summary: "两份只有几行字的 PDF 合并后很小。用 Photon 压缩这份样例，文件反而变成原来的约 23 倍。除了对照体积，还可以试试能否选中文字。",
    searchTerms: ["PDF 压缩后变大", "PDF 越压越大", "PDF 压缩变大", "PDF 压缩后无法复制", "合并 PDF 并压缩", "合并 PDF 后压缩", "合并 PDF 再压缩", "PDF 合并后压缩", "PDF 合并压缩", "先合并再压缩 PDF", "PDF 合并并压缩", "合并压缩 PDF"],
    tool: "十三月 PDF 工具",
    toolUrl: "https://pdf.afeiii.com/zh/merge-pdf",
    contents: [["merge", "合并与页序"], ["compress", "选择压缩方式"], ["size-test", "压缩后变大了？"], ["check", "检查输出"], ["faq", "常见问题"]],
    body: `
<section id="merge"><h2>先合并：顺序以列表为准</h2><p>准备两份不含隐私的样例：<a href="/guides/examples/chapter-a.pdf" download>第一份 Chapter A（1 页）</a>和<a href="/guides/examples/chapter-b.pdf" download>第二份 Chapter B（1 页）</a>。按 A、B 顺序合并，预期得到 2 页文档。</p><ol class="guide-steps"><li><strong>选择文件。</strong>打开<a href="https://pdf.afeiii.com/zh/merge-pdf">合并 PDF</a>，添加两份 PDF。请以列表显示顺序为准，必要时拖动文件调整。</li><li><strong>确认页码范围。</strong>“文件模式”适合整份拼接；页码范围留空表示保留全部页面。只要部分页面时可填写 <code>1-3, 5</code>，页码从 1 开始。</li><li><strong>需要交错页面时再切换模式。</strong>“页面模式”按缩略图顺序合并，不套用文件模式的页码框。只想抽页时，请留在文件模式。</li><li><strong>合并并保存。</strong>点击“合并 PDF”，保存下载的文件。先打开检查 A 在前、B 在后，再继续压缩。</li></ol>${screenshot("pdf-order", 998, 647, "PDF 合并工具中已按 Chapter A 和 Chapter B 顺序添加两份单页样例", "如果 B 排到了 A 前面，拖动文件名右侧的六个点调整顺序。两份样例各只有一页，页码框都留空。")}
<h3>附件有六页，只交第 1、2、5 页怎么办？</h3>
<p>在合并工具的示例区下载 <code>bulletin.pdf</code> 和 <code>walk.pdf</code>。把一页通知放在前面，页码留空。第二份路线图填 <code>1-2, 5</code>。打开合并结果，应该是 4 页，依次为 Station notes、STOP 01、STOP 02、STOP 05。如果得到 7 页，先检查是否切到了页面模式。</p>
<p>如果附件还是手机照片，先把照片做成 PDF。打印要统一纸张和页边距时，用<a href="https://tools.afeiii.com/image-to-pdf">图片转 PDF 与 A4 排版</a>。需要调整图片质量时，用<a href="https://pdf.afeiii.com/zh/image-to-pdf">图片转 PDF</a>。先打开生成的文件检查横竖方向，再把它加到合并列表。</p></section>
<section id="compress"><h2>再压缩：先看文档里装的是什么</h2><p>合并只是把页面放到一起，不会自动让体积大幅减小。确有大小限制时，再把合并结果添加到<a href="https://pdf.afeiii.com/zh/compress-pdf">压缩 PDF</a>。</p><div class="guide-table"><table><caption>压缩页面的两种方式</caption><thead><tr><th scope="col">方式</th><th scope="col">适用情形</th><th scope="col">代价或条件</th></tr></thead><tbody><tr><th scope="row">Condense</th><td>希望优化结构和图片，并保留文字层的文档</td><td>依赖 PyMuPDF 与 Ghostscript 引擎；未配置时会提示设置</td></tr><tr><th scope="row">Photon</th><td>可以接受页面变成图片的扫描件、图片类 PDF</td><td>不保留可选择的文字和可点击链接；体积也可能增加</td></tr></tbody></table></div><p>简历需要复制邮箱、报告需要搜索正文时，先保留合并原件。下面用两页文字做一次对照实验，选 <strong>Photon</strong> 和“平衡（推荐）”，不勾选“转换为灰度”，点“压缩 PDF”。</p><aside class="guide-note"><strong>出现引擎配置提示时</strong><p>Condense 需要的引擎可能尚未在当前浏览器配置。不要把这个提示当作文件损坏；可以返回工具设置了解要求。若不能接受文字和链接丢失，请保留原文档，勿仅为完成操作而改用 Photon。</p></aside></section>
<section id="size-test"><h2>为什么 PDF 压缩后反而变大了？</h2>
<p>用上面的 Chapter A 和 B 做一次对照。合并后的两页只有几行字，文件共 1,145 字节。选择 Photon 的平衡档后，页面会提示文件没有变小，不会自动下载。点“仍要下载”做对照，文件变成了 26,798 字节，约为原来的 <strong>23.4 倍</strong>。如果你的文件已经满足上传限制，到合并这一步就可以停了。</p>
<figure class="guide-figure"><img src="/guides/images/pdf-photon-result.png" width="420" height="312" alt="Photon 将 1.1 KB 处理成 26.2 KB，提示保留原件，可点仍要下载或确定" loading="lazy" decoding="async"><figcaption>点“确定”关闭提示。只有想对比输出时才需要点“仍要下载”。倍数按下载文件的字节数计算。</figcaption></figure>
<p>原文件只需记录写什么字、写在哪里。Photon 会把整页画成图片，连纸上的空白也在图片里。用阅读器分别打开这两个文件，搜索 <code>CHAPTER</code>，再试着选中标题。两份看起来很像，里面存的内容却变了。</p>
<div class="guide-table"><table><caption>同一份两页样例在处理前后的变化</caption><thead><tr><th scope="col">检查项</th><th scope="col">合并后</th><th scope="col">Photon 平衡档</th><th scope="col">Photon 强力档</th></tr></thead><tbody>
<tr><th scope="row">文件大小（字节）</th><td>1,145</td><td>26,798</td><td>17,250</td></tr>
<tr><th scope="row">每页可提取的文字</th><td>标题和一行小字</td><td>无</td><td>无</td></tr>
<tr><th scope="row">每页图片数</th><td>0</td><td>1</td><td>1</td></tr>
<tr><th scope="row">页面尺寸（PDF 点）</th><td>595 × 842</td><td>892.5 × 1263</td><td>714 × 1010.4</td></tr>
</tbody></table></div>
<p>平衡档输出的页面宽高都变成了原来的 1.5 倍。阅读器按窗口宽度显示时很难察觉，打印前记得检查纸张和缩放比例。这组数据只适用于本次文字样例，不能据此估算扫描件的压缩率。</p>
<h3>换成强力档，能比原件小吗？</h3>
<p>我重新打开合并后的 1,145 字节文件，保持彩色，只把压缩级别改成“强力（文件更小）”。如果拿平衡档的结果继续压，比较的就成了二次压缩。</p>
${screenshot("pdf-strong", 916, 455, "Photon 强力档，转换为灰度未勾选", "两次都用原始合并文件，保留默认自定义设置。")}
<p>这次下载得到 <strong>17,250 字节</strong>，比平衡档少 9,548 字节，仍有合并原件的约 15 倍。两页的尺寸都变成了 714 × 1010.4 点，每页各有一张图片，提取不到原来的标题文字。</p>
<p>假如上传框限制为 20 KB，强力档能通过，平衡档超限。但在这三份文件中，我会交最小的合并原件。它还可以搜到 CHAPTER A 和 CHAPTER B。已经转成图片时，重新调高画质也恢复不了原文字层，最好回到合并前保存的文件。</p>
<h3>超过上传限制，先改哪里？</h3>
<ul><li><strong>简历或报告：</strong>先在源文档里缩小占空间的照片，重新导出，再按<a href="/guides/resume-create-export/#export">简历导出检查步骤</a>核对文字和分页。照片需要换格式时，先看<a href="/guides/image-format-conversion/#choose">照片和透明图片的格式选择</a>。</li>
<li><strong>拍照扫描件：</strong>先挑一张小字多、光线差的页面试压，放大核对日期和金额。整份仍超限且接收方允许分开提交时，可以回到<a href="#merge">文件模式</a>，按页码范围分批导出。</li></ul></section>
<section id="check"><h2>大小合格以后，还要检查内容</h2><ul><li><strong>页数和页序：</strong>两份单页样例合并后应有 2 页，Chapter A 在前，Chapter B 在后。</li><li><strong>文字与图片：</strong>放大检查小字、表格、印章和线条；屏幕上可读不代表打印后仍满足要求。</li><li><strong>可用功能：</strong>如果需要搜索、复制文字、点击链接或保留表单交互，请逐项测试。Photon 输出不保留原文字层及链接。</li><li><strong>实际体积：</strong>按目标平台要求检查下载文件，而不是只看压缩等级。已经很小的文字 PDF，变成图片后反而可能更大。</li></ul><p>合并和压缩会重新生成 PDF，可能影响原文件的<a href="https://helpx.adobe.com/acrobat/desktop/e-sign-documents/learn-about-signatures/signed-pdf-limitations.html">数字签名</a>。需要验证签名的文件，请保留原件并按接收方要求处理。</p></section>
<section id="faq"><h2>常见问题</h2>${faq([
      ["能保证压到 200 KB 或 1 MB 以下吗？", "不能保证。页数、图片内容和可接受的清晰度都会影响结果。文件太大时，可调整等级、按需拆分页，或询问接收方是否允许其他提交方式。"],
      ["为什么压缩后不能复制文字了？", "如果使用 Photon，页面已被渲染为图片，原有文字层不会保留。这是该算法的处理方式。需要复制和搜索文字时，应保留原文件或选择适合的结构优化方式，并检查输出。"],
      ["合并后的纸张尺寸为什么不一致？", "不同尺寸或方向的原页面可以合并在同一个文档中。合并并不自动统一纸张；下载后检查每页，确有需要再使用页面尺寸或旋转工具。"],
      ["PDF 会传到服务器吗？", "本站合并与压缩在浏览器中运行；网页、字体和必要引擎需要通过网络加载。文件较大时受设备内存限制。演示样例可以先帮助你确认当前浏览器能完成操作。"],
    ])}</section><section class="guide-sources"><h2>验证说明</h2><p>本页使用本站提供的两份单页演示 PDF，实测文件拖动、页码范围与 Page Mode 排列，下载后逐页渲染核对顺序；本次在桌面 Chrome 中重新合并，分别下载 Photon 平衡档和强力档结果，用 PDF.js 核对页数、页面尺寸和可提取文字。引擎与算法说明对应<a href="https://github.com/bigzhihui/afeiii-pdf/blob/main/src/js/logic/compress-pdf-page.ts">本站压缩实现</a>。Condense 与外部引擎配置未在本页实测；验证也不覆盖所有字体、加密文件、表单与数字签名。</p></section>`,
  },
  {
    slug: "json-formatting",
    finding: "同一个编号写了三遍，只有指数写法的末位从 3 变成了 2。",
    modified: "2026-12-28",
    relatedTools: {"tools:json-prettify": "JSON 格式错误怎么查？"},
    title: "JSON 怎么格式化？缩进、语法排查与数据注意事项",
    shortTitle: "把一行 JSON 整理清楚",
    category: "开发工具",
    description: "JSON 格式化报错时，按行列号找到缺少的逗号。用同一笔订单对比整数、字符串和指数写法，查出长整数在哪一步丢失精度。",
    question: "JSON 格式化后，订单号为什么差了 1？",
    summary: "没有输出时，先看报错位置的上一行。已经有输出却查不到订单时，把原始编号和结果逐位对照。下面两组样例可以直接复制到工具里试。",
    searchTerms: ["JSON 报错", "JSON 格式错误", "JSON 解析失败", "JSON 语法错误", "JSON 缺逗号", "JSON 解析报错", "JSON 格式化报错", "长整数精度丢失", "JSON 订单号变了", "JSON 解析错误", "JSON 长整数", "JSON 能展开，为什么提交还报错？"],
    tool: "JSON 美化与格式化",
    toolUrl: "https://tools.afeiii.com/json-prettify",
    contents: [["steps", "格式化步骤"], ["example", "输入与输出"], ["numbers", "订单号差 1"], ["errors", "语法排查"], ["faq", "常见问题"]],
    body: `
<section id="steps"><h2>粘贴后实时得到结果</h2><p>查看接口返回或配置文件时，一整行 JSON 很难阅读。格式化能把对象与数组展开，让字段关系更清楚，但不会替你判断业务数据是否正确。</p><ol class="guide-steps"><li><strong>打开工具。</strong>进入<a href="https://tools.afeiii.com/json-prettify">JSON 美化与格式化</a>，把下方样例粘贴到“原始 JSON 内容”。</li><li><strong>设置缩进。</strong>将“缩进空格数”设为 <strong>2</strong>，右侧或下方会实时显示“格式化后的 JSON 结果”，无需点击提交。</li><li><strong>决定是否排序。</strong>本页示例关闭“按键名排序”，便于按输入顺序核对。开启后会调整对象键名的顺序，数组元素顺序保持原样。</li><li><strong>检查并复制。</strong>确认文字、数值与数组后，使用结果区的复制按钮；粘贴回目标系统前再次检查。</li></ol>${figure("json-format", "JSON 格式化工具显示中文样例，缩进为两个空格，键名排序已关闭", "实际操作截图：输入变化后自动更新结果。样例中的订单编号作为字符串保留。")}</section>
<section id="example"><h2>可以直接使用的样例</h2><p>下面只有演示字段。订单编号使用字符串，避免它被当作超出安全范围的数值处理。也可<a href="/guides/examples/sample.json" download>下载样例 JSON</a>。</p><h3>原始输入</h3><pre><code>{"site":"十三月","orderId":"9007199254740993","items":[{"name":"图片转换","enabled":true},{"name":"PDF 合并","enabled":false}]}</code></pre><h3>2 空格缩进，关闭排序后的结果</h3><pre><code>{
  "site": "十三月",
  "orderId": "9007199254740993",
  "items": [
    {
      "name": "图片转换",
      "enabled": true
    },
    {
      "name": "PDF 合并",
      "enabled": false
    }
  ]
}</code></pre><p>格式化前后核对字段、数组顺序和数值，不能只看排版。带重复键的对象可能在解析时覆盖早先的值，不适合用格式化来保留原始文本证据。</p>
</section>
<section id="numbers"><h2>同一个订单号，哪种写法会差 1？</h2>
<p>我把同一个编号写成三个字段，打开排序，用默认的 3 个空格缩进。可以直接复制下面这一行，对照输出时按字段名找，排序后 exp 会排在最前面。</p>
<pre><code>{"order":9007199254740993,"text":"9007199254740993","exp":9.007199254740993e15}</code></pre>
${screenshot("json-integers", 640, 715, "格式化结果中 exp 末位为 2，order 和 text 末位为 3", "比较最后一位数字。三个字段中，只有指数写法发生了变化。")}
<ul><li><code>order</code> 是十进制整数字面量。本站对长整数做了单独处理，本次输出仍为 <code>9007199254740993</code>。</li>
<li><code>text</code> 带引号，保留为字符串。订单号只用来匹配时，建议在接口约定允许的情况下从源头使用字符串，还能保留开头的零。</li>
<li><code>exp</code> 的数学值和 order 相同，但指数写法走普通浮点数解析，结果是 <code>9007199254740992</code>。换缩进、关闭排序都无法找回已经丢失的数字。</li></ul>
<p>如果复制到别处才发生变化，依次比对原始响应、格式化结果和接收端读出的值。先找出哪一步变了，再从原始记录重新取值。给已经变错的数字补引号，只会把错误的编号固定下来。</p></section>
<section id="errors"><h2>提示第 3 行有错，为什么要改第 2 行？</h2>
<p>把下面四行一起粘贴进去，保留换行和行首的两个空格。</p>
<pre><code>{
  "city": "上海"
  "n": 2
}</code></pre>
<p>输入框下方提示“第 3 行第 3 列附近无法继续解析”。这个位置是 <code>"n"</code> 的左引号。解析器读完“上海”后，等的是分隔字段的英文逗号或结束对象的右花括号，直到读到下一个键才发现问题。在第 2 行末尾的引号后面补一个 <code>,</code> 就行。</p>
${screenshot("json-error", 624, 492, "两行字段之间缺少逗号，工具提示第 3 行第 3 列附近无法继续解析", "行列号指向读不下去的位置。单行 JSON 粘贴进去时，列号会不同。")}
<p>改成 <code>{"city":"上海","n":2}</code>，结果区就会重新显示两个字段。另一个容易混淆的例子是 <code>{name:'上海',list:[3,1],}</code>。本站能读入这段 JSON5，排序后输出的第一个键是 list，数组仍为 <code>[3,1]</code>。严格的 JSON 接口可能会拒绝原文，提交前应复制结果区里的标准写法。</p>
<h3>还没找到问题时，逐项排查</h3><ol><li><strong>括号是否成对：</strong>对象用 <code>{ }</code>，数组用 <code>[ ]</code>，字符串的引号也需要闭合。</li><li><strong>键和值之间是否有冒号：</strong><code>"name": "demo"</code>。</li><li><strong>字段之间是否缺少逗号：</strong><code>{"a": 1 "b": 2}</code> 缺少逗号，应为 <code>{"a": 1, "b": 2}</code>。</li><li><strong>是否混入其他内容：</strong>去掉代码围栏、HTTP 响应头或日志前缀。HTML 错误页不能通过调整缩进变成 JSON。</li></ol><aside class="guide-note"><strong>解析成功，不等于输入符合严格 JSON</strong><p>本站使用 JSON5 解析器，可以接受注释、单引号和末尾逗号等写法；普通 JSON 接口未必接受。标准 JSON 要求字符串与对象键使用双引号，并且不含注释和末尾逗号。复制格式化后的结果后，仍需按接收系统要求校验。</p></aside></section>
<section id="faq"><h2>常见问题</h2>${faq([
      ["会把我输入的数据上传吗？", "格式化在浏览器中完成，不需要向服务器提交内容。但当前工具会把输入和选项保存在浏览器本地存储，刷新后可能恢复。共享设备用完请清空输入；需要彻底移除时，在浏览器中清除此站点数据。"],
      ["为什么排序后看起来与原文不同？", "排序会递归调整对象键名的顺序，数组内元素的先后不变。若你需要按接口返回顺序阅读，可以关闭“按键名排序”。这不是逐字保留原文的工具。"],
      ["大整数可以直接格式化吗？", "本站会保留本例中的长整数字面量，但指数和小数写法仍可能舍入。下游程序也可能再次解析数字。对不参与计算的编号，优先按接口约定传字符串。"],
      ["注释为什么消失了？", "输入允许 JSON5，但输出通过 JSON 序列化生成，注释不会保留。只用于排版、需要完整保留注释的配置文件，应使用对应格式的编辑器。"],
    ])}</section><section class="guide-sources"><h2>参考与验证范围</h2><p>标准语法参考 <a href="https://www.rfc-editor.org/rfc/rfc8259">RFC 8259</a>；本站解析、排序与输出方式见<a href="https://github.com/bigzhihui/afeiii-tools/blob/main/src/tools/json-viewer/json.models.ts">JSON 格式化实现</a>和<a href="https://github.com/bigzhihui/afeiii-tools/blob/main/src/utils/json-integers.ts">长整数处理逻辑</a>。本页以演示样例核对实时输出、复制、键名排序、数组顺序、无效输入提示和本地保存；大文件、所有 JSON5 扩展及业务规则不在本页验证范围。</p></section>`,
  },
  {
    slug: "resume-create-export",
    finding: "先检查分页，再用文字版和图片版对照，看哪些经历能被读出来。",
    relatedTools: {"resume:editor": "导出简历后要检查什么？", "resume:ats-checker": "怎样核对 ATS 识别出的文字和关键词？"},
    modified: "2026-12-28",
    title: "在线简历怎么制作并导出 PDF？从建档到分享",
    shortTitle: "做好简历，检查后再投递",
    category: "求职简历",
    description: "从创建简历到导出 PDF，检查中文、分页和分享权限。用同一份中文简历的文字版与图片版对照 ATS 提取结果，定位岗位关键词遗漏。",
    question: "简历导出后，最后一页只剩一行字？",
    summary: "先在下载的 PDF 里找到换页的位置。长网址、项目名称多占一行，都可能把下一段挤出去。回到编辑器缩短那一行，再导出检查，先别急着缩小全文字号。",
    searchTerms: ["简历多一页", "简历分页", "简历导出错位", "简历 PDF 排版", "ATS 简历检查", "简历识别不到文字", "简历关键词匹配"],
    tool: "十三月简历",
    toolUrl: "https://resume.afeiii.com/",
    contents: [["start", "创建第一份简历"], ["write", "填写与排版"], ["export", "导出与分享"], ["ats", "ATS 识别对照"], ["faq", "常见问题"]],
    body: `
<section id="start"><h2>先创建一份可继续编辑的简历</h2><p>准备好目标岗位、联系方式、教育与项目经历。第一次使用可以先用虚构内容熟悉编辑器，确认保存和导出正常后，再整理正式版本。</p><ol class="guide-steps"><li><strong>进入简历站。</strong>打开<a href="https://resume.afeiii.com/">十三月简历</a>，点击“开始制作简历”。创建和保存文档需要登录。若手头已有 PDF，只想检查能否读出文字，可以直接跳到<a href="#ats">ATS 检查</a>，不用注册。</li><li><strong>创建文档。</strong>首次进入文档页，点击“新建空白简历”进入编辑器。想先看排版，可以选“使用示例简历”。已有文档时，点击侧栏的“新的”，在“新文件”对话框中选择“新建空白简历”。已有材料也可查看导入选项；导入后仍需逐项校对。</li><li><strong>命名并区分用途。</strong>点击编辑器顶部的文档名，选择“重命名...”，输入例如“前端开发—通用版”，保存更改。这里修改的是文档名称；正文中的真实姓名在“撰写”区域单独填写。针对不同职位修改时，保留一份通用版本。</li><li><strong>确认保存状态。</strong>编辑器会显示保存进度。准备离开页面前，确认状态已保存；若显示离线或未保存，先恢复网络、重试并核对内容。</li></ol>${figure("resume-editor", "十三月简历实际编辑器，虚构样例已命名并保存，显示撰写、设计和下载入口", "使用虚构资料的实际编辑器。图中的姓名与邮箱仅供演示；文档名、保存状态和下载入口位于顶部。")}<aside class="guide-note"><strong>简历保存在哪里？</strong><p>账号和保存的简历会存储在本站服务器，方便登录后继续编辑。请先了解<a href="https://resume.afeiii.com/privacy">简历站隐私说明</a>，根据实际用途填写必要信息。</p></aside></section>
<section id="write"><h2>先把内容写清楚，再调整版式</h2><p>可以从联系方式、教育、工作或项目经历、技能这几部分开始。学生也可以用课程项目、实习和社团任务描述自己实际做过的工作。</p><h3>用具体动作和可核实的结果描述经历</h3><p>以下是虚构的写法示例，只演示表达结构：</p><pre><code>项目：课程资料整理工具
职责：设计文件分类与搜索页面，编写使用说明
做法：将资料按课程与日期整理，并邀请 5 位同学试用
结果：根据反馈补充空结果提示和操作说明</code></pre><p>把“做了什么、如何完成、带来什么结果”说清楚。数字和项目事实应来自自己的经历；没有可靠统计时，用具体交付物描述结果。</p><ol><li>先在“撰写”区域补齐主要经历，统一日期和职位写法。</li><li>到“设计”区域选择模板，调整字体、颜色、字号和间距。</li><li>如果末页只剩一行，先找上一页被挤成两行的项目描述。例如把“负责参与站内工具搜索功能的相关测试工作”改为“测试站内工具搜索”，再导出检查。只有确实做过的工作才写进简历。</li><li>再次检查姓名、邮箱、电话、作品链接及目标岗位，移除演示占位内容。</li></ol><p>优先保证正文可读。模板适配和自动检查可以辅助排版，接收方的要求仍需逐项确认。</p></section>
<section id="export"><h2>导出 PDF 后，再检查一次</h2><p>编辑器提供“下载为 PDF 文档”入口；也可打开“分享和导出”的下载区域，选择 PDF。手机上的部分操作会显示为图标，可打开相应菜单查看。</p><ul><li><strong>打开实际下载文件：</strong>不要只看编辑预览，确认下载的 PDF 能正常打开。</li><li><strong>检查中文与分页：</strong>确认没有方块、问号、文字截断、意外空白页或错位。</li><li><strong>试着选择文字：</strong>如果接收方需要文本解析，确认姓名和正文能被选择、复制，检查阅读顺序。</li><li><strong>核对投递信息：</strong>检查联系方式、文件名和职位版本。对方要求 Word 等其他格式时，按其要求选择并单独检查排版。</li></ul><h3>简历超过上传限制怎么办？</h3><p>先检查照片大小。比如招聘网站限 2 MB，简历有 2.3 MB，可以缩小证件照后重新导出，搜索姓名并点击作品集链接，确认两者仍可用。整页转成图片可能让文字无法提取，详见<a href="/guides/merge-compress-pdf/#size-test">两页文字 PDF 的压缩实测</a>。</p><h3>下载文件与公开链接分别设置</h3><p>如果通过邮箱或招聘平台发送文件，可以保持在线简历私密。需要链接分享时，再到“分享”区域开启公共链接，按需要设置密码和访客下载权限，并用未登录窗口验证访问效果。</p>${figure("resume-download", "十三月简历实际分享和导出窗口，下载区域提供 PDF 等格式", "实际编辑器的“分享和导出”窗口。下载文件与开启公共链接分别设置，请按接收方要求检查输出。")}<p>关闭在线链接后，已经被接收方下载的文件仍由对方持有。分享前请检查正文、备注和链接中是否包含不打算公开的信息。</p></section>
<section id="ats"><h2>两份简历看起来一样，为什么一份找不到 SQL？</h2>
<p>我在<a href="https://resume.afeiii.com/ats-checker">ATS 简历检查器</a>里用了同一份虚构的数据分析师简历。先在“职位描述”里粘贴下面这句话，特意多放了一个简历里没有的词 Tableau。</p>
<blockquote>要求熟练使用 SQL、Python、Tableau，熟悉用户增长和数据分析。</blockquote>
<ol class="guide-steps"><li>点“检测文字版示例”，展开“岗位关键词匹配”。可读性是 <strong>99 分</strong>，匹配 <strong>4/5</strong>，只缺 Tableau。打开“提取的文字”，第一份工作的描述里能找到 SQL 和 Python。</li>
<li>点“检查另一个文件”，确认岗位要求与上次相同，再点“检测图片版示例”。展开同一栏，可读性降到 <strong>10 分</strong>，匹配 <strong>0/5</strong>。右边的简历上仍然看得见 SQL 和 Python。</li></ol>
${screenshot("resume-text", 1180, 530, "虚构文字版简历得 99 分，五个关键词仅缺 Tableau", "文字版能读出工作经历。这里少一个词，符合样例内容。")}
${screenshot("resume-scan", 1180, 530, "同一份简历的图片版得 10 分，五个关键词全部未找到", "图片版的字肉眼可读，检查器却提取不到这些词。")}
<h3>先查提取结果，再决定改什么</h3>
<p>如果文字区为空，回到编辑器直接导出 PDF，避免把整页截图再合成 PDF。能读出字但公司和日期错行时，先试单栏模板，再按提取顺序重读一遍。只有个别技能缺失时，核对真实项目经历，别为提高分数填入不会的技能。</p>
<p>可读性和岗位匹配分开计算。这组结果只反映本站检查器读取这两个样例的情况，不能预测招聘方是否会邀请面试。</p>
<aside class="guide-note"><strong>只想检测，到这里就可以停了</strong><p>选择不超过 25 MB 的 PDF 时，文字提取和岗位比对在浏览器中完成。“导入简历并编辑”会进入账号保存流程。未登录时原文件可能留在浏览器中，详见<a href="/privacy/#resume">待导入文件如何清除</a>。</p></aside></section>
<section id="faq"><h2>常见问题</h2>${faq([
      ["一定需要账号才能制作和保存简历吗？", "创建、保存和继续编辑自己的简历需要登录。首页的功能展示可以直接查看；若只是查看公开工具的说明，无需创建账号。"],
      ["编辑后可以马上关闭页面吗？", "先看保存状态。显示已保存后再离开；离线或保存失败时，恢复网络并重试，必要时保留一份自己的内容备份。不同设备同步以服务器成功保存的版本为准。"],
      ["导出的 PDF 中文异常或分页不合适怎么办？", "先尝试能覆盖所需中文的字体，并适当调整字号、间距和页面布局；等待字体资源加载后重新导出。打开新文件检查，避免继续投递旧版本。仍有问题可提供浏览器、操作步骤和脱敏截图反馈。"],
      ["需要把简历设成公开才能下载 PDF 吗？", "自己的下载操作与链接分享是独立用途。可以保持私密并下载文件；需要给别人访问在线链接时，再确认公共链接、密码和下载权限的设置。"],
    ])}</section><section class="guide-sources"><h2>继续了解</h2><p>账号、云端保存与公开分享的数据处理方式见<a href="https://resume.afeiii.com/privacy">简历站隐私说明</a>。本次在公开检查器中测试了两份内置示例。编辑器与下载截图沿用此前同镜像独立实例的验证记录，当时用虚构账号测试了创建、重命名、编辑保存、刷新恢复、PDF 下载与链接分享。这不覆盖全部模板、导入格式或设备。</p></section>`,
  },
  {
    slug: "website-check-report",
    finding: "同一篇指南，带 www 返回 301，去掉 www 返回 200。",
    modified: "2026-12-22",
    relatedTools: {
      "check:website": "怎么看 DNS 和证书结果？",
      "check:dns": "域名解析失败，先查哪里？",
      "check:ssl": "证书有效，为什么浏览器仍然报警？",
      "check:status": "网页能打开，为什么检测结果是 301？",
      "check:redirects": "重定向后，怎么确认访问的是原来的页面？",
    },
    title: "网站检测报告怎么看？DNS、SSL、HTTP 与配置提醒",
    shortTitle: "看懂网站检测，找到排查顺序",
    category: "网站检测",
    description: "用十三月指南页实测 301 跳转与 200 最终响应，核对状态码、响应时间和 JSON 报告，再按 DNS、证书和 HTTP 顺序定位访问问题。",
    question: "网站打不开，报告里先看哪一项？",
    summary: "浏览器访问的是 www.example.com，就先查这个完整主机名。域名解析失败时，后面的证书和 HTTP 检测也可能拿不到结果。修好解析后再测一次。",
    searchTerms: ["网站打不开", "网站访问失败", "网站检测报告怎么看", "DNS 解析失败", "301 跳转", "网站重定向", "HTTP 状态码怎么看"],
    tool: "十三月网站检测",
    toolUrl: "https://check.afeiii.com/",
    contents: [["start", "开始检测"], ["read", "读懂结果"], ["redirect", "301 跳转实测"], ["order", "安排排查顺序"], ["faq", "常见问题"]],
    body: `
<section id="start"><h2>从一个你管理的公开网址开始</h2><p>打开<a href="https://check.afeiii.com/">十三月网站检测</a>，输入域名或完整 HTTP/HTTPS 网址，点击“开始检测”。例如，本页用自有工具站 <code>https://tools.afeiii.com/</code> 演示。</p><ol class="guide-steps"><li><strong>核对地址。</strong>确认拼写、子域名和协议正确。主站、www 和工具子域名可能有不同的记录与页面。</li><li><strong>等待结果。</strong>各项检测会陆续显示。通过“查看检测进度”了解成功、失败或跳过的项目。</li><li><strong>查看配置建议。</strong>展开“待核对项”“提醒”“参考信息”和“已通过”，再结合下方具体结果阅读。</li><li><strong>保存和复测。</strong>需要留档时点击“下载 JSON”；修改配置后，可单项重试或点击“重新检测当前网站”。</li></ol><aside class="guide-note"><strong>检测从哪里发出？</strong><p>网址会发送到检测服务器，由服务器查询 DNS、证书并访问公开网页。请使用你有权检测的公开地址，输入时避免带上登录令牌或其他秘密参数。内网和部分保留地址不在支持范围内。</p></aside></section>
<section id="read"><h2>先区分进度状态与配置建议</h2><p>“检测成功”表示该项成功取得了数据；配置是否合适，需要继续查看建议与结果卡片。例如，成功取得 HTTP 响应头后，仍可能发现某个策略头尚未设置。</p><div class="guide-table"><table><caption>报告中几类常见提示</caption><thead><tr><th scope="col">提示</th><th scope="col">说明</th><th scope="col">接下来怎么做</th></tr></thead><tbody><tr><th scope="row">待核对项</th><td>值得进一步确认的配置或响应</td><td>打开对应卡片，结合实际业务检查</td></tr><tr><th scope="row">提醒</th><td>可能有优化空间，或需要按用途选择</td><td>确认适用条件，评估修改影响</td></tr><tr><th scope="row">参考信息</th><td>供了解公开配置与服务特征</td><td>按需记录，结合其他信息判断</td></tr><tr><th scope="row">已通过</th><td>符合当前检测规则的项目</td><td>保留配置，变更后再复测</td></tr><tr><th scope="row">跳过 / 失败</th><td>没有完成该项，或没有取得可用数据</td><td>查看具体原因，再决定是否重试</td></tr></tbody></table></div>${figure("website-report", "十三月网站检测对自有工具站展示检测进度、配置建议及结果卡片", "实际报告示例。检测时间、网络位置、缓存和网站配置会影响结果，数值以你本次查询为准。")}<p>缺少某个安全响应头通常需要按页面依赖和业务用途评估。以 Content-Security-Policy 为例，它控制页面能加载哪些资源；配置前要了解脚本、字体等来源，并在变更后检查页面功能。相关含义可参考 <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy">MDN 的 CSP 说明</a>。</p></section>
<section id="redirect"><h2>同一篇指南，为什么浏览器能打开，报告却显示 301？</h2>
<p>我把指南目录的网址加上 www，浏览器仍然打开了目录。为了看清中间发生了什么，我分别测了两个完整地址，下载各自的 JSON 文件，核对其中的 <code>responseCode</code> 和 <code>responseTime</code>。</p>
<div class="guide-table"><table><caption>2026 年 12 月 22 日，网站响应状态与耗时检测</caption><thead><tr><th scope="col">输入的网址</th><th scope="col">首次响应</th><th scope="col">本次耗时</th></tr></thead><tbody>
<tr><th scope="row">https://www.afeiii.com/guides/</th><td>301</td><td>125 ms</td></tr>
<tr><th scope="row">https://afeiii.com/guides/</th><td>200</td><td>140 ms</td></tr></tbody></table></div>
<p><a href="https://check.afeiii.com/status">响应状态检测</a>只看第一跳。第一行的 125 毫秒用来拿到跳转响应，第二行来自另一次独立请求。两次耗时不能相加当作浏览器打开整页的时间。</p>
<p>再把带 www 的地址交给<a href="https://check.afeiii.com/redirects">HTTP 跳转链检测</a>。下载的报告中，<code>statuses</code> 是 <code>[301, 200]</code>，共跳转一次。主机名去掉了 www，路径仍是 /guides/。</p>
${screenshot("report", 600, 427, "带 www 的指南网址返回 301，跳转一次后主域名同一路径返回 200", "先比对两行地址的路径，再看最终状态码。下方的“下载 JSON”可以保留这次结果。")}
<p>这个例子里，收藏最终地址就能少一次跳转。如果文章被送到了首页，即使最后也是 200，读者依然找不到原文。此时要检查路径映射。若最后是 404，先核对文章是否搬迁，再决定要不要改跳转规则。</p>
<aside class="guide-note"><strong>留档前看清按钮</strong><p>“下载 JSON”会保存到本机。“在线查看”会将报告内容提交给第三方 JSON Hero。报告可能含网址，转发前请先检查。需要在本机展开字段时，可参考<a href="/guides/json-formatting/#steps">JSON 格式化步骤</a>。</p></aside></section>
<section id="order"><h2>按访问链路安排排查顺序</h2><ol class="guide-steps"><li><strong>先看<a href="https://check.afeiii.com/dns">DNS 解析</a>。</strong>出现找不到域名或 <code>ENOTFOUND</code> 时，先核对输入拼写、域名状态与解析记录，再继续看网页内容。CDN 或代理的公网地址可能与源站 IP 不同。</li><li><strong>再看<a href="https://check.afeiii.com/ssl">SSL 证书</a>。</strong>核对是否受信任、证书覆盖的域名和到期日期。子域名不匹配、证书过期等问题，需要在对应服务或代理层处理。</li><li><strong>查看 HTTP 状态和跳转。</strong>200 表示本次请求得到成功响应，还要查看是否是预期页面；HTTP 转 HTTPS、www 转主域名可能是有意设置的跳转。</li><li><strong>查看标题、canonical、robots 与 sitemap。</strong>确认网页描述和规范网址符合用途，抓取规则允许访问需要公开的页面，站点地图使用实际存在的地址。</li><li><strong>最后评估安全头和其他建议。</strong>按实际需要逐项修改、测试和复测。HSTS 的子域名或预加载选项等设置，需先确认整个相关范围都支持 HTTPS。</li></ol><p>允许抓取、能读取 sitemap，只说明提供了访问和发现入口。搜索引擎的实际收录与展示还需要在相应站长平台查看。<a href="https://developers.google.com/search/docs/crawling-indexing/robots/intro?hl=zh-cn">Google 的 robots.txt 说明</a>也区分了抓取控制与搜索结果处理。</p></section>
<section id="faq"><h2>常见问题</h2>${faq([
      ["我的浏览器能打开，为什么检测端失败？", "你的设备与检测服务器可能处在不同网络位置。DNS、访问限制、超时或站点防护都可能影响结果。记录网址、时间和失败项目，再结合服务日志或其他网络位置检查。"],
      ["提醒很多，是否说明网站已经被入侵？", "报告基于公开响应和规则生成配置建议。确认入侵需要其他证据；本工具也不覆盖源码审计、登录后的权限或全部漏洞检查。先看每条说明，再按实际情况排查。"],
      ["为什么修改后看到的记录还没变化？", "DNS、CDN、服务器和浏览器都可能有缓存。先确认配置保存到正确的域名与环境，再等待对应缓存更新并重新检测。保留前后结果，便于对照。"],
      ["下载 JSON、在线查看和第三方工具有什么区别？", "下载 JSON 是把本次检测数据保存到本地；在线查看使用第三方 JSON Hero。下方工具卡片也会打开其他网站，部分会带入当前域名。选择外部服务前，请了解它的数据处理方式。"],
    ])}</section><section class="guide-sources"><h2>继续排查</h2><p>可查看<a href="https://check.afeiii.com/faq">检测站使用说明</a>，或在自己的环境修改后再次检测。本次实测的是两次状态检测和一次跳转链检测，均核对了下载的 JSON。综合报告截图沿用早前工具站测试。本次没有把报告发送给第三方。记录本次目标、检测时间、改动与复测结果，更容易确认问题发生在哪一步。</p></section>`,
  },
  ...practicalGuides(screenshot, faq),
].map((guide) => ({ published, modified: published, ...guide, path: `/guides/${guide.slug}/` }));

function guideCards() {
  return `<div class="guide-cards">${guides.map((g, i) => `
    <section class="guide-card">
      <span class="guide-category">${g.category}<span aria-hidden="true">${String(i + 1).padStart(2, "0")}</span></span>
      <h2><a href="${g.path}">${g.question}</a></h2>
      <p>${g.summary}</p>
      <div class="guide-card-end">${g.contents.filter(([id]) => id !== "faq").map(([id, label]) =>
        `<a href="${g.path}#${id}">${label}</a>`).join("")}</div>
    </section>`).join("")}</div>`;
}

export function guideHomeSection() {
  const featured = ["merge-compress-pdf", "json-formatting", "pdf-text-ocr", "image-under-200kb", "excel-csv-encoding"];
  const cards = items => items.map(g => `<a href="${g.path}"><strong>${g.question}</strong><span>${g.finding}</span></a>`).join("");
  return `<section class="guide-home" aria-labelledby="case-title">
    <div class="case-heading"><h2 id="case-title">常见问题，实测解答</h2><a href="/guides/">全部指南 →</a></div>
    <div class="case-list">${cards(guides.filter(g => featured.includes(g.slug)))}</div>
    <details><summary>更多案例 · 图片透明背景、视频无声、Word 排版、简历和网站检测</summary>
      <div class="case-list">${cards(guides.filter(g => !featured.includes(g.slug)))}</div>
    </details>
  </section>`;
}

export function guideIndex() {
  return `<main id="main" class="wrap"><section class="guide-index">
    <nav class="breadcrumbs" aria-label="面包屑"><a href="/">首页</a><span aria-hidden="true">/</span><span aria-current="page">使用指南</span></nav>
    <h1>工具使用指南</h1>
    <p class="guide-intro">点问题标题读完整教程，或直接跳到卡住的那一步。只想找操作入口？<a href="/#tools">返回工具目录</a>。</p>
    ${guideCards()}
    <aside class="guide-note"><strong>试用时，先给自己留一份原件</strong><p>图片、PDF、CSV、视频和 Word 教程都提供了可下载的样例。换成自己的文件时，把结果另存为新文件，重新打开核对后再替换原件。调试 JSON 时请先移除令牌和个人信息。简历会保存在账号中，网站检测只填写有权检测的公开网址。<a href="/privacy/">查看数据处理说明</a></p></aside>
  </section></main>`;
}

export function guideArticle(g) {
  return `<main id="main" class="wrap"><article class="article guide-article"><nav class="breadcrumbs" aria-label="面包屑"><a href="/">首页</a><span aria-hidden="true">/</span><a href="/guides/">使用指南</a><span aria-hidden="true">/</span><span aria-current="page">${g.category}</span></nav><span class="eyebrow">${g.category} · 使用指南</span><h1>${g.title}</h1><p class="guide-intro">${g.description}</p><p class="guide-meta">十三月维护者 · 更新于 <time datetime="${g.modified}">${g.modified}</time></p><a class="guide-cta" href="${g.toolUrl}">打开${g.tool} <span aria-hidden="true">↗</span></a><nav class="guide-toc" aria-label="本页目录"><strong>本页内容</strong>${g.contents.map(([id, title]) => `<a href="#${id}">${title}</a>`).join("")}</nav>${g.body}<section class="guide-next"><h2>继续使用</h2><a class="guide-cta" href="${g.toolUrl}">打开${g.tool} <span aria-hidden="true">↗</span></a><nav aria-label="其他指南">${guides.filter((other) => other.slug !== g.slug).map((other) => `<a href="${other.path}">${other.shortTitle} →</a>`).join("")}<a href="/guides/">查看全部使用指南 →</a></nav></section></article></main>`;
}
