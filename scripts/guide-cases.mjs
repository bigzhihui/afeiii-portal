// Case studies use the same article, screenshot and FAQ markup as the first five guides.
export function practicalGuides(screenshot, faq) {
  return [
    {
      slug: "pdf-text-ocr",
      title: "PDF 能看却无法复制？用两份相同版面的文件检查文字层",
      shortTitle: "找回扫描件里的文字",
      category: "PDF 识别",
      question: "明明看得到订单号，为什么 PDF 里搜不到？",
      finding: "两份清单外观相同。扫描版识别后，重新打开也能搜到 48273。",
      summary: "给你两份只有一页的清单。先在阅读器里搜索同一个数字，再给其中一份做 OCR，最后检查下载文件里能不能选中原来那一行。",
      description: "下载文字版和扫描版 PDF，比较搜索、复制和文字提取结果。实际用 OCR 识别订单号，检查可搜索 PDF 的文字层与识别错误。",
      searchTerms: ["PDF 无法复制", "PDF 不能复制文字", "扫描件提取文字", "PDF 搜不到字", "PDF 没有文字层"],
      relatedTools: {"pdf:ocr-pdf": "扫描件怎么变成可搜索的 PDF？", "pdf:pdf-to-text": "为什么提取出来是空白？"},
      tool: "PDF 文字识别（OCR）",
      toolUrl: "https://pdf.afeiii.com/zh/ocr-pdf",
      contents: [["check", "先搜订单号"], ["recognize", "识别扫描件"], ["verify", "检查下载文件"], ["faq", "异常处理"]],
      body: `
<section id="check"><h2>先在两份清单里找 48273</h2>
<p>仓库发来一页盘点单，你想把订单号复制到表格里。鼠标一拖，整页变蓝。换个阅读器试试，还是选不中那个数字。</p>
<p>分别打开<a href="/guides/examples/text-layer.pdf" download>文字版清单</a>和<a href="/guides/examples/scan-layer.pdf" download>模拟扫描件</a>。我把第一份按三倍尺寸渲染成图片，再原样放回同样大的 PDF 页面。字的位置没变，第二份文件里只剩一张图。</p>
<ol class="guide-steps"><li>在阅读器里按 Ctrl + F，Mac 上用 Command + F，输入 <code>48273</code>。别把文件名或浏览器历史里的命中当成页内结果。</li><li>只选中货架号 <code>B12</code>，试着粘贴进纯文本编辑器。能选到准确的字符，可以用<a href="https://pdf.afeiii.com/zh/pdf-to-text">PDF 转文本</a>提取整份清单，跳过 OCR。</li><li>如果能框选，粘贴后却全是乱码，换一个阅读器对照。文字编码映射异常和整页只有图片，表现可能很像。</li></ol>
<aside class="guide-note"><strong>先确认文件权限</strong><p>阅读器明确提示禁止复制或要求密码时，请向文档所有者索取允许使用的版本。这里用的是自己制作的未加密清单。</p></aside></section>
<section id="recognize"><h2>让 OCR 读这一页</h2>
<p>在识别页选择 <code>scan-layer.pdf</code>。样例印的是英文，所以在“文档中的语言”里勾选英语，保留默认高级设置，点“开始 OCR”。界面是中文也不影响语言选择。第一次使用要等识别组件和语言数据加载完。</p>
${screenshot("ocr-read",1082,409,"识别结果显示订单号 48273、货架 B12 和数量 36，下方可下载文本或可搜索 PDF","先把识别框里的三项和原件逐个核对。货架号中第一个字符是字母 B。")}
<p>只要几行内容时可以复制或下载 TXT。还要把原版清单交给同事检索，就选“下载可搜索 PDF”。后者保留页面图像，并在对应位置加入一层可以搜索的文字。</p></section>
<section id="verify"><h2>关掉识别页，再查一次</h2>
<div class="guide-table"><table><caption>同一页盘点单，逐份读取下载文件里的文字</caption><thead><tr><th scope="col">文件</th><th scope="col">字节</th><th scope="col">读出的三个字段</th></tr></thead><tbody>
<tr><th scope="row">原生文字</th><td>41,377</td><td>48273、B12、36</td></tr>
<tr><th scope="row">只有图像</th><td>41,207</td><td>空</td></tr>
<tr><th scope="row">扫描件经 OCR</th><td>42,349</td><td>48273、B12、36</td></tr></tbody></table></div>
<p>可以下载<a href="/guides/examples/ocr-result.pdf" download>本次识别结果</a>重复搜索。用 PDFium 和 pypdf 复查时，三个字段都能取出，但两种读取方式处理单词间换行的方式不同。要导入表格，还得先核对列的位置。三份文件大小接近，单看体积猜不出哪份能复制。</p></section>
<section id="faq"><h2>识别后仍有问题</h2>${faq([
["开始按钮点不动怎么办？","检查文件名是否已出现，以及已选择的语言是否仍为“无”。本次只选了英语。"],
["识别出 812，原图却是 B12，怎么办？","把原图放大，按货架编码的规则逐位比对。拍摄件先摆正、去掉阴影再试。这里只用了清晰的模拟扫描件，不能据此推断手机照片的识别率。"],
["能搜索，复制一整行却串到下一列？","多栏文字的提取顺序可能和视觉顺序不同。分列复制，或用订单号对照原图逐行校对，特别留意金额和数量。"]
])}</section>`,
    },
    {
      slug: "image-under-200kb",
      title: "图片怎么压到 200 KB 以内？同一张照片试了五档 JPG 质量",
      shortTitle: "把照片压到 200 KB 以内",
      category: "图片大小",
      question: "照片超过 200 KB，先降质量还是改尺寸？",
      finding: "保留 1280 像素边长，把 JPG 质量从 90 调到 80，文件降到 185,013 字节。",
      summary: "上传框同时要求 1280 像素和 200 KB，先别急着缩图。用同一张地球照片做五次导出，看看从哪一档开始满足限制。",
      description: "用可下载的 1280 像素照片实测 JPG 质量 98、90、80、70、60 的文件大小，核对像素、细节和 200 KB 上传限制。",
      searchTerms: ["图片压到200KB", "图片压缩到200k", "照片太大无法上传", "图片超过200KB", "JPG 控制大小"],
      relatedTools: {"convert:image": "图片超过 200 KB，怎么调 JPG 质量？"},
      tool: "图片格式转换",
      toolUrl: "https://convert.afeiii.com/image/",
      contents: [["limit", "核对限制"], ["settings", "设置质量"], ["sizes", "五档结果"], ["faq", "上传失败"]],
      body: `
<section id="limit"><h2>先把上传框里的三个要求抄下来</h2>
<p>假设接收方只收 JPG，图片至少 1280 × 1280 像素，大小不超过 200 KB。手里的图恰好就是 1280 × 1280，再缩小一步，像素这一项就不合格了。</p>
<p>下载<a href="/guides/examples/earth-1280.png" download>地球照片练习文件（PNG，约 1.55 MB）</a>。它来自 <a href="https://science.nasa.gov/resource/the-blue-marble/">NASA 阿波罗 17 号的地球照片</a>。我把 1280 像素版本在浏览器里解码后存为 PNG，方便每次从同一份像素数据开始。它不含透明区域，原照片曾有的压缩损失也不会因转成 PNG 而消失。</p>
<p>这里把上限定为 200,000 字节。这比按 200 × 1024 算的 204,800 字节更严格。文件管理器显示的“200 KB”可能经过四舍五入，临界值附近要打开属性看实际字节数。</p></section>
<section id="settings"><h2>先只动一个参数</h2>
<ol class="guide-steps"><li>进入图片转换，选 PNG 转 JPG，添加样例。在文件卡片上确认目标是 <code>.jpg</code>。上方“全部设置为”是批量操作入口。</li><li>再点一次该文件的目标格式，在下拉面板底部点“设置”。核对弹窗中正在编辑的文件名。</li><li>质量填 <strong>80</strong>，分辨率和色深留空，点“应用”。关闭格式面板后点“全部转换”，完成后点卡片上的下载箭头。</li></ol>
${screenshot("image-limit",1180,830,"文件转换设置中，地球样例的图片质量为 80，分辨率和色深留空","这次用的是文件卡片里的设置。最上方导航栏也有“设置”，注意看弹窗里有没有你的文件名。")}
</section>
<section id="sizes"><h2>为什么停在 80？</h2>
<div class="guide-table"><table><caption>从 1,549,052 字节的 PNG 分别导出，五份 JPG 均为 1280 × 1280</caption><thead><tr><th scope="col">质量</th><th scope="col">文件字节数</th><th scope="col">与 200,000 字节比较</th></tr></thead><tbody>
<tr><th scope="row">98</th><td>388,145</td><td>超过 188,145</td></tr>
<tr><th scope="row">90</th><td>252,834</td><td>超过 52,834</td></tr>
<tr><th scope="row">80</th><td>185,013</td><td>余 14,987</td></tr>
<tr><th scope="row">70</th><td>171,844</td><td>余 28,156</td></tr>
<tr><th scope="row">60</th><td>155,659</td><td>余 44,341</td></tr></tbody></table></div>
<p>80 是这五次里质量设定最高且达到上限要求的一档。还想多留些细节，可以从原图再试 85。<a href="/guides/examples/earth-q80.jpg" download>下载质量 80 的实际结果</a>，按原始大小对照云层、海岸线和地球边缘。若提交的是文字截图，换成检查细笔画和小数点。</p>
<p>这组数来自桌面 Chrome 中的十三月转换工具。质量 80 不代表体积剩下 80%。照片里大片黑色背景很容易压缩，换成树叶密集的风景照，达到同样体积所需的参数可能完全不同。</p></section>
<section id="faq"><h2>文件小了，还是交不上去</h2>${faq([
["降到 60 仍太大怎么办？","若有多余的背景且允许裁切，先裁掉再检查最低尺寸。允许降低分辨率时，保留比例缩小长边。接收方限定像素时，先不要缩。"],
["为什么改完比上一份更糊？","核对选中的文件名。每次都从原图导出，避免把刚下载的 JPG 再压一次。收到的原件若已经模糊，调高质量也找不回细节。"],
["格式、尺寸和字节都符合，还是提示无效？","确认真正导出了 JPEG，单改扩展名不会转换文件。再逐项核对长宽比例、背景颜色和接收方的其他要求。"]
])}</section>`,
    },
    {
      slug: "excel-csv-encoding",
      title: "Excel 打开 CSV 中文乱码，编号前面的 0 也没了，怎么恢复？",
      shortTitle: "把 CSV 的中文和编号一起读对",
      category: "表格导入",
      question: "CSV 中文正常了，为什么 00127 还是变成 127？",
      finding: "加 BOM 能帮助 Excel 识别中文。要保留开头的两个零，还得把编号列按文本读入。",
      summary: "两份订单表相差三个字节。分别打开，再按文本导入原文件，对照同一格的城市、订单编号和日期。",
      description: "对照 UTF-8、带 BOM 的 CSV 和指定文本列导入的真实 Excel 结果，解决中文乱码、编号丢零、日期改写和备注错列。",
      searchTerms: ["CSV 乱码", "Excel乱码", "Excel中文乱码", "Excel 打开 CSV 乱码", "CSV 中文乱码", "前导零丢失", "Excel 编号变数字", "CSV BOM"],
      relatedTools: {"tools:json-to-csv": "生成 CSV 后，Excel 为什么显示乱码？"},
      tool: "JSON 转 CSV",
      toolUrl: "https://tools.afeiii.com/json-to-csv",
      contents: [["files", "两份订单表"], ["open", "直接打开"], ["import", "指定文本列"], ["faq", "异常处理"]],
      body: `
<section id="files"><h2>先保留一份没被 Excel 保存过的文件</h2>
<p>我准备了两笔虚构订单。第一笔的编号是 <code>00127</code>，城市是杭州，备注里故意留了一个英文逗号。先用纯文本编辑器看第一条记录，确认两个零还在。</p>
<pre><code>编号,城市,日期,备注
00127,杭州,2026-12-03,"到货,待签收"
00384,苏州,2026-12-04,已归档</code></pre>
<p>下载<a href="/guides/examples/orders-utf8.csv" download>普通 UTF-8 文件（108 字节）</a>和<a href="/guides/examples/orders-bom.csv" download>带 BOM 的文件（111 字节）</a>。第二份只在开头多了 <code>EF BB BF</code> 三个字节，用来提示读取软件这是 UTF-8。去掉这三个字节，两个文件逐字节相同。</p>
<p>如果手头数据原本是 JSON，可以先用上面的转换工具生成 CSV。已经有 CSV 就直接做下面的导入实验。</p></section>
<section id="open"><h2>同一份数据，直接打开会发生什么？</h2>
<p>我在这台 Windows 电脑的 Excel 16.0 中直接打开第一份。标题和城市出现乱码，第二条订单还挤到了第一条的备注里。换成带 BOM 的那份就能看到杭州和苏州，但编号依然少了两个零。</p>
${screenshot("csv-default",1050,305,"Excel 直接打开未带 BOM 的文件后，标题出现乱码，第二条订单混入 D2","Excel 工作表导出为 PDF 后的预览。留意 D 列里多出来的 00384，它本该是下一行的编号。")}
${screenshot("csv-bom",1050,305,"带 BOM 的表格可读出杭州、苏州，但第一列显示 127 和 384","加上 BOM 后，四列、两笔订单都能分开。A2 仍然是 127，C2 也换了显示格式。")}
<p>不同版本和地区设置可能让第一份也能正常显示。你只要检查 B2 是否是杭州、A2 是否是五位、D2 是否完整，再决定要改哪一步。</p></section>
<section id="import"><h2>从原始 CSV 重来，先决定每列怎么读</h2>
<ol class="guide-steps"><li>打开空白工作簿，从“数据”里选择“从文本/CSV”。选原始文件，把编码设为 <strong>65001（UTF-8）</strong>，分隔符设为逗号。先看预览有几列。</li><li>需要保留前导零时，选择“转换数据”。如果查询中已有自动添加的“更改的类型”步骤，先删除自动转换类型的步骤，确认编号恢复为 00127，再把编号列设为文本。旧版导入向导可在最后一步选中该列并指定“文本”。</li><li>这次为了原样对账，日期也按文本导入。实际要计算天数时，可以保留原始列，另建一列转换为日期。载入后另存工作簿，保留原始 CSV。</li></ol>
${screenshot("csv-text",1050,305,"文本导入后编号保留 00127 和 00384，日期保留短横线，备注中的逗号仍在同一格","本次通过 Excel 文本导入接口指定 UTF-8、逗号、双引号和四列文本。图中是导出为 PDF 后的工作表预览。")}
<p>最容易漏掉的是顺序。先让 Excel 把 00127 读成 127，再把单元格改成文本，这时能留下的也只有三个字符。</p></section>
<section id="faq"><h2>还有一列看着不对</h2>${faq([
["整行都在 A 列怎么办？","用文本编辑器确认实际分隔符。有的文件用分号或制表符。按原文件选分隔符，预览出正确列数再载入。"],
["备注里的逗号把数据挤成五列怎么办？","看原文件是否把整段备注包在英文双引号内，并检查导入时的文本限定符。不要直接把全文逗号替换掉。"],
["已经保存了只剩 127 的文件，能补回去吗？","先回到导出系统或原始备份。只有确认编号固定为五位时才有依据补零。若原始编号长短不一，单凭 127 无法推断前面有几个零。"]
])}</section><section class="guide-sources"><h2>版本差异</h2><p>菜单路径可对照<a href="https://support.microsoft.com/zh-cn/excel/opening-csv-utf-8-files-correctly-in-excel">微软的 UTF-8 CSV 打开说明</a>。以上截图来自同一台电脑的三次读取，列宽已调宽以便查看。</p></section>`,
    },
    {
      slug: "mp4-no-sound",
      title: "MP4 有画面没声音，怎么判断是没音轨、录到了静音，还是播放器的问题？",
      shortTitle: "检查 MP4 为什么没有声音",
      category: "视频播放",
      question: "视频没声音，换成另一种格式有用吗？",
      finding: "三段视频画面相同，一段没有音轨，一段音轨里全是零，只有第三段能听到测试音。",
      summary: "下载三段三秒钟的小视频，先确认播放器能否发声，再区分无轨、静音和格式兼容问题。看一次真实转码保留了什么。",
      description: "用三份 MP4 对照视频流、AAC 音轨和实际采样值，再把带声音的样例转成 WebM，核对输出编码和音量。",
      searchTerms: ["MP4 没声音", "视频没有声音", "视频有画面没声音", "MP4 没有音轨", "视频静音", "音频编码不兼容"],
      relatedTools: {"convert:video": "换格式能让视频恢复声音吗？"},
      tool: "视频转换",
      toolUrl: "https://convert.afeiii.com/video/",
      contents: [["listen", "试听对照"], ["track", "检查音轨"], ["convert", "转码实测"], ["faq", "异常处理"]],
      body: `
<section id="listen"><h2>先确认同一个播放器能放出声音</h2>
<p>录屏文件可以拖动进度条，画面也很流畅，戴上耳机却听不到一句话。先别覆盖原文件。下载下面三段样例，用出问题的那台设备、同一个播放器依次打开。</p>
<ol class="guide-steps"><li>先把音量调低，再播放<a href="/guides/examples/tone.mp4" download>带短测试音的 MP4</a>。它有三秒钟的 440 Hz 单音。若听不到，先检查播放器静音、系统输出设备和蓝牙耳机连接。</li><li>再试<a href="/guides/examples/silent-track.mp4" download>有音轨但全程静音的 MP4</a>。即便播放器能调音量，里面也没有实际声音。</li><li>最后试<a href="/guides/examples/video-only.mp4" download>只有画面的 MP4</a>。有些播放器会把音量图标变灰，有些看不出区别。</li></ol>
${screenshot("mp4-players",1060,295,"从左到右是只有画面、带静音音轨和带测试音的三段视频，画面和时长一致","Chrome 并排预览，截图时三个播放器都设为静音。仅凭喇叭图标分不清后两段。")}
</section>
<section id="track"><h2>音轨存在，里面也可能什么都没录到</h2>
<p>这三段画面都是 320 × 180、每秒 24 帧，使用 H.264 编码。用 FFmpeg 解码后，三段原始画面的校验结果相同。再逐份检查音频流，把可用的音频解码为单声道、48 kHz、16 位有符号采样。</p>
<div class="guide-table"><table><caption>三秒钟的 MP4，音频部分有什么不同</caption><thead><tr><th scope="col">样例</th><th scope="col">文件字节数</th><th scope="col">音轨</th><th scope="col">非零采样数</th></tr></thead><tbody>
<tr><th scope="row">只有画面</th><td>60,220</td><td>无</td><td>没有可解码的音频</td></tr>
<tr><th scope="row">静音</th><td>62,608</td><td>AAC</td><td>0 / 144,000</td></tr>
<tr><th scope="row">测试音</th><td>98,541</td><td>AAC</td><td>143,965 / 144,000</td></tr></tbody></table></div>
<p>在播放器的媒体信息里找“音频”或“编解码器”。只有视频流时，先回录屏目录找单独保存的麦克风文件。有音频流时，在剪辑软件里放大波形，挑原本有人说话的几个位置试听。底噪也会产生非零采样，判断人声是否录到还得听原片。</p></section>
<section id="convert"><h2>什么情况下值得换格式？</h2>
<p>同一份原片在电脑上有声音，在目标设备上却无声，才值得先试一小段转码。用 <code>tone.mp4</code> 演示，进入视频转换，选择 MP4 转 WebM，确认文件卡片显示 <code>.webm</code>，点“全部转换”，完成后下载。</p>
${screenshot("video-convert",1180,830,"文件卡片显示 tone.mp4 的目标为 .webm，右下角可下载转换结果","本次只处理带测试音的文件。先看卡片上的扩展名，再用播放器打开下载结果。")}
<p>这次下载的 WebM 为 327,375 字节，视频变成 VP9，音频变成 Opus。用 FFmpeg 的音量检测读到峰值 −28.2 dB，说明输出没有变成全零静音。文件体积反而增大了。选择格式前先看目标设备支持什么，WebM 在这里仅作对照。</p></section>
<section id="faq"><h2>换格式前再核对一遍</h2>${faq([
["文件里根本没有音轨，转成 MP3 能找回来吗？","不能从画面恢复现场声音。找原始录音、剪辑工程或独立音轨。下次录制前先做一次短录屏并回放。"],
["背景音乐有声，讲话却没声？","检查是否有多条音轨，分别试听。若原工程把麦克风和系统声分开保存，导出时核对选中的轨道及静音状态。"],
["只有转换后的文件无声怎么办？","先保留有声原件。比较输入输出是否都有音频流，再换播放器检查。如果输出没有音频流，回到原文件换一条受支持的转换路径。"]
])}</section>`,
    },
    {
      slug: "word-pdf-layout",
      title: "Word 导出 PDF 后签字行跑到第二页，怎么留在表格下面？",
      shortTitle: "排查 Word 导出分页",
      category: "文档排版",
      question: "第二页只有一行签字，第一页还有空白，为什么？",
      finding: "在 Word 里只改了一个段落选项，交接单就从两页变成了一页。",
      summary: "展架交接单打出来有两张纸。第一张的表格下还空着大半页，第二张却只印了一行复核记录。先打开原稿，看看这行字从哪一步开始换页。",
      description: "下载 Word 交接单和两份导出结果，检查段前分页、分页符、表格跨页和纸张尺寸，定位导出 PDF 后签字行单独占页的原因。",
      searchTerms: ["Word 转 PDF 排版变了", "Word 导出多一页", "签字行另起一页", "段前分页", "表格跨页"],
      relatedTools: {"pdf:page-dimensions": "导出后的纸张尺寸和原稿一致吗？"},
      tool: "PDF 页面尺寸工具",
      toolUrl: "https://pdf.afeiii.com/zh/page-dimensions",
      contents: [["source", "先对照原稿"], ["paragraph", "找到段落选项"], ["export", "核对导出结果"], ["faq", "其他分页原因"]],
      body: `
<section id="source"><h2>先看 Word 打印预览有几页</h2>
<p>下载<a href="/guides/examples/page-break.docx" download>展架交接单（DOCX）</a>，用桌面 Word 打开，按 Ctrl + P 看预览。再打开<a href="/guides/examples/page-break.pdf" download>第一次导出的 PDF</a>，翻到最后一页。先别缩小字号，找一下两份文件里「复核记录」各在第几页。</p>
<p>这次在 Windows 桌面 Word 16.0 中用自动化接口让文档重新分页，得到 2 页。用 Word 自带的 PDF 导出功能保存，结果也是 2 页，107,664 字节。第二页只有复核和签字这一行。这里从原稿就能复现问题，换 PDF 阅读器不会改变这行的位置。</p>
${screenshot("word-pages",1050,260,"第一次导出的 PDF 显示第 2 页，共 2 页，只有复核记录和签字栏","第二页顶部。签字要和前一页的三项物料一起交接，不能直接删掉这一页。")}</section>
<section id="paragraph"><h2>看不到分页符，也可以强制换页</h2>
<ol class="guide-steps"><li>另存一份副本。回到编辑视图，按 Ctrl + Shift + 8 显示段落标记，看看签字行前面有没有单独的「分页符」。如果有，先确认它是否用于分隔两份单据。这个样例里找不到这样的标记。</li>
<li>把光标放进「复核记录」这一段。点「开始」选项卡里「段落」右下角的小箭头，打开「换行和分页」。</li>
<li>取消「段前分页」，确定。只改签字这一段，保留标题原有的分页设置。回到打印预览，确认整张表和签字都在第一页。</li></ol>
<p>样例用的是 Letter 纸，四边页边距均为 2.54 厘米。复测时保持纸张、字体和表格不变，只关闭末段的段前分页，再用同一台电脑上的 Word 重新分页并导出。</p></section>
<section id="export"><h2>页数对了，还得看最后一行有没有被裁掉</h2>
<p>从「文件」选择「导出」，创建 PDF，换一个文件名保存。打开<a href="/guides/examples/page-fixed.pdf" download>调整后的 PDF</a>，这次是 1 页，107,034 字节。对照单号 EX-042，检查桌面标牌的编号 01 至 08、最后一项收纳袋的数量和下方两个复选框。只看文件大小，很难猜到两次结果相差一整页。</p>
${screenshot("word-fixed",1050,615,"一页的展架交接单中，复核记录和签字栏紧跟在收纳袋下方","第二次导出的 PDF。物料表、复核选项和签字位置都在同一页。")}
<p>这两份 PDF 都由桌面 Word 导出。需要确认成品纸张时，可以再用<a href="https://pdf.afeiii.com/zh/page-dimensions">页面尺寸工具</a>检查。若处理的是求职材料，还可以按<a href="/guides/resume-create-export/#ats">简历导出检查步骤</a>核对文字能否读出。</p></section>
<section id="faq"><h2>取消段前分页后还是两页？</h2>${faq([
["整行表格都被挪到下一页怎么办？","看表格属性里「行」的跨页断行设置。如果是一行很长的说明，可以在副本中试着允许跨页断行。若一条记录必须完整保留，先调整行高和段落间距。跨页后检查第二页是否仍有表头。"],
["签字行前还有空间，却和后面几段一起换页？","逐段检查「与下段同页」和「段中不分页」。连续多段勾选与下段同页时，Word 可能把它们一整组移走。保留标题和正文之间需要的关联。"],
["打印预览是一页，拿到的 PDF 却有两页？","先核对打开的是刚保存的文件，再区分直接导出和打印到 PDF。比较原稿和打印机的 A4、Letter 设置，检查是否带着批注打印。换电脑后若换行位置变了，还要确认原字体是否可用。"]
])}</section>`,
    },
  ].map(guide => ({ published: "2026-12-23", modified: "2026-12-23", ...guide }));
}
