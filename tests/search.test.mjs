import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { guides } from "../scripts/guides.mjs";
import { search, normalize, searchCategory } from "../public/search.mjs";
import { validateCatalog, renderCatalog } from "../scripts/catalog.mjs";

const catalog = JSON.parse(await readFile(new URL("../data/tool-catalog.json", import.meta.url), "utf8"));
const entries = catalog.entries;
test("common task modifiers keep direction, meaning and active filters", () => {
  for (const [id, terms] of Object.entries({
    "pdf:merge-pdf": ["合并多个 PDF", "合并两个PDF", "在线合并几个 PDF 文件", "多个 PDF 合并工具"],
    "pdf:compress-pdf": ["PDF压缩工具", "在线 PDF 压缩"],
    "pdf:pdf-to-word": ["在线 PDF 转 Word", "PDF 在线转 Word 工具"],
    "tools:json-prettify": ["JSON 格式化工具", "在线格式化 JSON"],
    "convert:image": ["JPG 压缩", "压缩 JPEG", "PNG压缩工具", "证件照压缩"],
    "tools:date-converter": ["Unix 时间戳", "时间转时间戳"],
    "check:get-ip": ["IP 查询"],
  })) for (const query of terms) assert.equal(search(entries, query)[0]?.id, id, query);
  for (const q of ["在线 Word 转 PDF 工具", "在线轮廓转字体", "在线 JPG 转 JPG", "合并多个 XYZ 文件"])
    assert.deepEqual(search(entries, q), [], q);
  assert.deepEqual(search(entries, "在线合并多个 PDF", { site: "convert" }), []);
  assert.equal(search(entries, "在线简历制作与 PDF 导出")[0].id, "resume:editor");
  for (const e of entries) {
    assert.equal(search(entries, e.name)[0]?.id, e.id, e.name);
    for (const alias of e.aliases) assert.ok(search(entries, alias).includes(e), alias);
  }
});

test("matched tools determine anonymous categories, unknown searches use keywords", () => {
  for (const [category, queries] of Object.entries({
    resume: ["在线简历制作与 PDF 导出", "简历模板"],
    code: ["UUID 生成器", "JWT解析", "键盘按键检测与键码查询", "HTTP 状态码查询", "二维码生成器"],
    check: ["IP查询", "网页 Cookie 属性检查", "SSL检测"],
    image: ["JPG压缩", "图片压缩到200KB"], audio: ["wav转mp3"], video: ["视频格式转换"],
    document: ["DOCX转Markdown"], pdf: ["合并多个PDF", "字体转换为轮廓", "提取文字", "在线Word转PDF"],
    other: ["轮廓转字体"],
  })) for (const query of queries) assert.equal(searchCategory(query, search(entries, query)[0]), category, query);
  for (const e of entries) assert.notEqual(searchCategory(e.name, e), "other", e.id);
});

test("PDF search explains destructive changes and the required JSON source", () => {
  for (const term of ["删除批注", "移除注释"]) {
    const [result] = search(entries, term);
    assert.equal(result?.id, "pdf:remove-annotations");
    assert.match(result.description, /签名.*表单.*保留原件/);
  }
  const [restore] = search(entries, "JSON 转 PDF");
  assert.equal(restore.id, "pdf:json-to-pdf");
  assert.match(restore.description, /PDF 转 JSON.*专用.*ZIP/);
});
test("Chinese aliases, English names and full-width inputs find the actual tool first", () => {
  for (const query of ["PDF压缩", "缩小PDF", "Ｃｏｍｐｒｅｓｓ ＰＤＦ", "compress pdf"]) assert.equal(search(entries, query)[0].id, "pdf:compress-pdf");
  for (const query of ["JSON对比", "比较JSON", "json diff"]) assert.equal(search(entries, query)[0].id, "tools:json-diff");
  assert.equal(search(entries, "格式化JSON")[0].id, "tools:json-prettify");
  assert.equal(normalize(" ＪＳＯＮ - Diff "), "jsondiff");
});
test("conversion pair requires both formats and shared entry remains explicit", () => {
  for (const query of ["AVIF转WebP", "PNG to WebP"]) assert.ok(search(entries, query).some((e) => e.id === "convert:image"));
  assert.ok(!search(entries, "PDF转PNG").some((e) => e.site === "convert"));
  assert.ok(!search(entries, "XLS转PDF").some((e) => e.site === "convert"));
  assert.equal(search(entries, "图片转换")[0].kind, "shared");
  assert.equal(entries.find((e) => e.id === "resume:editor").kind, "account");
  assert.equal(entries.find((e) => e.id === "tools:pdf-translate").kind, "external");
});
test("empty query covers all records and combined filters never leak other sites", () => {
  assert.equal(search(entries).length, entries.length);
  const results = search(entries, "PDF", { category: "documents", site: "pdf" });
  assert.ok(results.length > 50);
  assert.ok(results.every((e) => e.site === "pdf" && e.category === "documents"));
  assert.deepEqual(search(entries, "不存在的功能xyz"), []);
  assert.deepEqual(search(entries, "简历", { site: "pdf" }), []);
});
test("catalog includes registered routes, enabled checks and all public guides", () => {
  validateCatalog(catalog);
  for (const id of ["tools:xml-to-json", "pdf:pdf-workflow", "pdf:pdf-multi-tool", "check:dns", "check:ssl", "check:seo", "convert:video"]) assert.ok(entries.some((e) => e.id === id), id);
  assert.equal(entries.filter((e) => e.kind === "guide").length, 10);
  assert.equal(entries.find((e) => e.id === "pdf:compress-pdf").url, "https://pdf.afeiii.com/zh/compress-pdf");
  for (const slug of catalog.excludedPdf) assert.ok(!entries.some((e) => e.site === "pdf" && e.id === `pdf:${slug}`));
});
test("PDF aliases use the published Chinese routes even when their locale keys differ", () => {
  for (const slug of ["edit-pdf", "organize-pdf", "bookmark", "text-color", "form-filler", "form-creator",
    "txt-to-pdf", "overlay-pdf", "pdf-layers", "combine-single-page", "pdf-to-zip"]) {
    const item = entries.find(e => e.id === "pdf:" + slug);
    assert.equal(item.url, "https://pdf.afeiii.com/zh/" + slug);
    assert.ok(search(entries, item.name).some(e => e.id === item.id && e.url === item.url));
  }
});
test("build rejects duplicate identifiers, invalid destinations and missing coverage", () => {
  const clone = () => structuredClone(catalog);
  const duplicate = clone(); duplicate.entries.push(duplicate.entries[0]);
  assert.throws(() => validateCatalog(duplicate), /Duplicate/);
  const invalid = clone(); invalid.entries[0].url = "https://example.org/tool";
  assert.throws(() => validateCatalog(invalid), /destination/);
  const incomplete = clone(); incomplete.entries.pop();
  assert.throws(() => validateCatalog(incomplete), /coverage/);
});
test("static results are available without JavaScript and text cannot inject markup", () => {
  const clone = structuredClone(catalog);
  clone.entries[0].name = '<img src=x onerror="alert(1)">';
  const html = renderCatalog(clone);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes('<img src=x'));
  assert.equal([...html.matchAll(/class="catalog-item"/g)].length, entries.length);
  assert.ok(html.includes("\\u003cimg"));
});

test("renamed tools can still be found by their previous display names", async () => {
  const legacy = JSON.parse(await readFile(new URL("../data/legacy-names.json", import.meta.url), "utf8"));
  for (const [id, name] of Object.entries(legacy)) {
    assert.ok(search(entries, name).some(e => e.id === id), name);
  }
});

test("full questions from both navigation surfaces find their guide", () => {
  for (const guide of guides) {
    for (const query of [guide.question, ...Object.values(guide.relatedTools)]) {
      assert.equal(search(entries, query)[0]?.id, `guide:${guide.slug}`, query);
    }
  }
});

test("format searches respect direction and input-only formats", () => {
  for (const [query, id] of Object.entries({
    "PNG 转 JPG": "convert:image", "png → jpeg": "convert:image", "HEIC to JPG": "convert:image",
    "PDF 转 Word": "pdf:pdf-to-word", "PDF转DOCX": "pdf:pdf-to-word", "PDF to PNG": "pdf:pdf-to-png",
    "MP4 转 WebM": "convert:video", "WAV转MP3": "convert:audio",
    "DOCX转Markdown": "convert:document", "CSV 转 DOCX": "convert:document",
    "JSON转YAML": "tools:json-to-yaml-converter",
  })) assert.equal(search(entries, query)[0]?.id, id, query);
  for (const query of ["Word转PDF", "word to PDF", "DOCX → PDF", "PNG转HEIC", "DOCX转CSV"]) {
    assert.deepEqual(search(entries, query).map(e => e.id), [], query);
  }
  assert.ok(!search(entries, "JPG 转 PDF").some(e => e.id === "pdf:pdf-to-jpg"));
});

test("every published title is the first result, including mixed Chinese and Latin text", () => {
  for (const { id, name } of entries) assert.equal(search(entries, name)[0]?.id, id, name);
});

test("all 36 short PDF titles remain first with a PDF qualifier on either side", () => {
  const actions = entries.filter(e => e.site === "pdf" && !/pdf/i.test(e.name));
  assert.equal(actions.length, 36);
  for (const { name, id } of actions) {
    for (const query of ["PDF" + name, name + " PDF"]) {
      assert.equal(search(entries, query)[0]?.id, id, query);
    }
  }
  const extraction = search(entries, "ＰＤＦ 提取页面");
  assert.equal(extraction[0]?.id, "pdf:extract-pages");
  assert.equal(search(entries, "pdf extract pages")[0]?.id, "tools:pdf-extract-pages");
  assert.ok(!extraction.some(e => e.id === "tools:pdf-translate"));
  assert.ok(!search(entries, "PDF 页码").some(e => e.id === "pdf:merge-pdf"));
  assert.deepEqual(search(entries, "PDF提取页面", { site: "tools" }).map(e => e.id), ["tools:pdf-extract-pages"]);
});

test("conversion intent keeps source and destination even with format labels and alternate spelling", () => {
  for (const [id, queries] of Object.entries({
    "pdf:pdf-to-word": ["PDF 转 Word 文档", "PDF文件转换为DOCX文档"],
    "pdf:pdf-to-excel": ["PDF转Excel表格", "PDF 转 XLSX"],
    "pdf:jpg-to-pdf": ["JPEG 转 PDF", "ＪＰＥＧ 图片 → ＰＤＦ 文件"],
    "pdf:pdf-to-jpg": ["PDF转JPEG", "PDF to JPEG", "PDF文件转换成JPG图片"],
    "pdf:pdf-to-text": ["PDF转TXT", "PDF转文字"],
    "pdf:pdf-to-markdown": ["PDF转MD"],
    "convert:image": ["照片转PNG", "图片转WebP", "JPG图片转换PNG格式", "把照片转成 JPG", "WebP转图片"],
    "convert:video": ["视频转WebM", "MP4 视频转 MOV"],
    "convert:audio": ["音频转MP3", "音乐转 WAV"],
    "convert:document": ["Word文档转Markdown", "MD转DOCX"],
  })) for (const query of queries) {
    assert.deepEqual(search(entries, query).map(e => e.id), [id], query);
  }
  for (const query of ["PDF转换成图片", "PDF转为照片", "PDF 转 图像"]) {
    const results = search(entries, query);
    assert.equal(results[0]?.id, "pdf:pdf-to-jpg", query);
    assert.ok(results.every(e => ["pdf:pdf-to-jpg", "tools:pdf-to-image"].includes(e.id)), query);
  }
  assert.equal(search(entries, "图片转换成 PDF")[0]?.id, "pdf:image-to-pdf");
  assert.equal(search(entries, "PDF转图片", { site: "tools" })[0]?.id, "tools:pdf-to-image");
  assert.deepEqual(search(entries, "照片转PNG", { category: "documents" }), []);
});

test("unsupported directions do not fall back to the reverse tool or incidental mentions", () => {
  for (const query of [
    "Word文档转PDF", "Word 文件转 PDF", "DOCX 文档转换成 PDF 文件", "Excel表格转PDF",
    "XLSX文件 → PDF", "把 Word 转成 PDF", "文档转PDF", "PNG图片转HEIC", "图片转HEIC",
    "视频转GIF", "WebM 转音频", "DOCX文档转CSV", "MP4转MP3", "PDF转MP3",
  ]) assert.deepEqual(search(entries, query), [], query);
  assert.equal(search(entries, "Word 转 PDF 排版变了")[0]?.id, "guide:word-pdf-layout");
  assert.equal(search(entries, "PNG 转 JPG 背景变黑")[0]?.id, "guide:image-format-conversion");
});

test("PDF text extraction, table extraction and OCR go to distinct tools", () => {
  for (const [id, queries] of Object.entries({
    "pdf:pdf-to-text": ["PDF 提取文字", "提取 PDF 文本", "PDF 文字提取", "PDF文本提取", "PDF 文档转文字"],
    "pdf:extract-tables": ["PDF 表格提取", "提取 PDF 表格"],
    "pdf:ocr-pdf": ["PDF 图片转文字", "图片版 PDF 转文本", "PDF 照片转换为 TXT", "扫描 PDF 转文字", "扫描件转文字"],
  })) for (const query of queries) {
    assert.deepEqual(search(entries, query).map(e => e.id), [id], query);
  }
  assert.equal(search(entries, "为什么提取出来是空白？")[0]?.id, "guide:pdf-text-ocr");
  assert.deepEqual(search(entries, "PDF 图片转文字", { site: "convert" }), []);
});

test("short task names find their tools without losing other uses of 转", () => {
  for (const [query, id] of Object.entries({
    "PDF 加页码": "pdf:page-numbers", "给 PDF 添加页码": "pdf:page-numbers",
    "PDF 页面提取": "pdf:extract-pages", "PDF删除批注": "pdf:remove-annotations",
    "文字转PDF": "pdf:txt-to-pdf", "图片合并成PDF": "pdf:image-to-pdf",
    "PDF 旋转": "pdf:rotate-pdf", "反转页面": "pdf:reverse-pages",
    "PDF合并": "pdf:merge-pdf", "PDF分割": "pdf:split-pdf",
    "提取 PDF 图片": "pdf:extract-images", "PDF图片提取": "pdf:extract-images",
    "编辑PDF书签": "pdf:bookmark", "添加 PDF 水印": "pdf:add-watermark",
    "查看PDF元数据": "pdf:view-metadata", "移除PDF注释": "pdf:remove-annotations",
    "时间戳转日期": "tools:date-converter", "图片转Base64": "tools:base64-file-converter",
    "Base64转图片": "tools:base64-file-converter", "正则测试": "tools:regex-tester",
    "JSON校验": "tools:json-prettify", "密码生成器": "tools:token-generator",
    "在线制作简历": "resume:editor", "简历在线制作": "resume:editor",
  })) assert.equal(search(entries, query)[0]?.id, id, query);
});

test("common task wording, scan intent and file sizes resolve to an applicable result", () => {
  for (const [id, terms] of Object.entries({
    "pdf:add-watermark": ["PDF加水印", "ＰＤＦ 加 水印", "为PDF添加水印", "加水印"],
    "pdf:protect-pdf": ["PDF加密", "给 PDF 加密码", "PDF 设置密码"],
    "pdf:ocr-pdf": ["OCR", "扫描件转文字", "扫描 PDF 转文字", "pdf ocr", "扫描件识别文字"],
    "check:ssl": ["SSL检测", "ssl 检查", "证书有效期", "HTTPS证书查询"],
    "guide:image-under-200kb": ["图片压缩到200KB", "照片压到 200 k", "图片压缩到１００ＫＢ以内", "图片压缩至 1.5 MB"],
    "guide:excel-csv-encoding": ["Excel乱码", "Excel 中文乱码"],
    "convert:image": ["图片压缩", "压缩照片"],
    "pdf:compress-pdf": ["PDF 压缩到 2 MB", "压缩PDF到500k以内"],
  })) for (const term of terms) assert.equal(search(entries, term)[0]?.id, id, term);
  assert.deepEqual(search(entries, "扫描件转文字", { site: "resume" }), []);
  assert.deepEqual(search(entries, "找不到的工具200KB"), []);
  assert.deepEqual(search(entries, "不支持的格式转PNG"), []);
});

test("Chinese qualifiers preserve PDF tasks without reversing unsupported conversions", () => {
  for (const [id, queries] of Object.entries({
    "pdf:extract-images": ["从 PDF 提取图片", "从PDF中提取图片", "提取 PDF 中的图片"],
    "pdf:extract-pages": ["从 PDF 提取页面", "提取 PDF 中的页面"],
    "pdf:pdf-to-word": ["PDF 转可编辑 Word", "PDF 文件转换为可编辑 DOCX 文档"],
    "pdf:txt-to-pdf": ["文本文件转 PDF", "文本文件转 PDF 文件"],
    "pdf:email-to-pdf": ["邮件文件转 PDF", "邮件格式转 PDF"],
    "pdf:font-to-outline": ["字体转换为轮廓", "字体转成轮廓"],
    "pdf:split-pdf": ["拆分 PDF 文件", "PDF 文档拆分"],
    "pdf:pdf-to-jpg": ["PDF 转图片格式", "PDF 文档转图片文件"],
  })) for (const query of queries) assert.equal(search(entries, query)[0]?.id, id, query);
  for (const query of ["Word 文档转 PDF", "邮件文件转 PNG", "从 PDF 提取不存在的字段", "字体转 PDF"]) {
    assert.deepEqual(search(entries, query), [], query);
  }
  assert.deepEqual(search(entries, "从 PDF 提取图片", { site: "convert" }), []);
});

test("direct utilities rank ahead of guides and site directories", () => {
  assert.equal(entries.length, 239);
  for (const [name, path] of [["图片", "image"], ["音频", "audio"], ["视频", "video"], ["文档", "document"]]) {
    assert.equal(search(entries, name + "格式转换")[0]?.url, `https://convert.afeiii.com/${path}/`);
  }
  for (const q of ["ATS", "ATS 简历检查", "简历检查器"]) {
    const result = search(entries, q)[0];
    assert.equal(result?.url, "https://resume.afeiii.com/ats-checker", q);
    assert.equal(result.kind, "tool");
  }
  for (const [q, id] of [["DNS查询", "dns"], ["HTTP 响应头", "headers"], ["HSTS 检查", "hsts"]]) {
    assert.equal(search(entries, q)[0]?.id, "check:" + id);
  }
});

test("first twelve homepage cards expose PDF tasks without losing other sites", () => {
  const html = renderCatalog(catalog);
  const ordered = JSON.parse(html.match(/id="tool-catalog">(.+?)<\/script>/)[1]);
  const initial = search(ordered).slice(0, 12).map(e => e.id);
  for (const id of ["tools:image-to-pdf", "pdf:image-to-pdf", "tools:more-pdf-tools", "pdf:ocr-pdf", "convert:image", "resume:editor", "check:website"]) {
    assert.ok(initial.includes(id), id);
  }
  assert.deepEqual([...html.matchAll(/class="catalog-item" data-id="([^"]+)"/g)].map(m => m[1]), ordered.map(e => e.id));
  for (const item of ordered) assert.ok(search(ordered, item.name).some(e => e.id === item.id), item.id);
});

test("print, merge and troubleshooting queries preserve conversion direction and active filters", () => {
  for (const [id, terms] of Object.entries({
    "tools:image-to-pdf": ["图片转PDF A4", "A4 图片转 PDF", "A4打印", "多张照片合成 A4", "在线 JPG 转 A4 PDF"],
    "pdf:image-to-pdf": ["多张图片合并成PDF", "把多张照片转成 PDF", "图片转PDF压缩", "图片转 PDF", "照片合成PDF"],
    "pdf:merge-pdf": ["合并PDF指定页码", "PDF 按页码合并", "PDF 页码合并", "PDF 合并"],
    "tools:more-pdf-tools": ["PDF 工具", "PDF 工具箱", "在线 PDF 工具"],
    "guide:merge-compress-pdf": ["合并 PDF 并压缩", "PDF合并后压缩", "PDF 合并压缩", "PDF合并并压缩", "合并压缩PDF"],
    "guide:json-formatting": ["JSON 缺逗号", "JSON 解析报错", "长整数精度丢失", "JSON 订单号变了", "JSON 解析错误", "JSON 长整数", "JSON 能展开，为什么提交还报错？"],
    "tools:json-prettify": ["JSON 格式化"],
    "pdf:pdf-to-jpg": ["PDF转图片"],
    "pdf:heic-to-pdf": ["HEIC 转 PDF"],
  })) {
    for (const query of terms) {
      const [first] = search(entries, query);
      assert.equal(first?.id, id, query);
      assert.equal(searchCategory(query, first), id.includes("json") ? "code" : "pdf", query);
    }
  }
  for (const query of ["图片转 PDF A4", "多张图片合并成PDF", "合并 PDF 并压缩"]) {
    assert.deepEqual(search(entries, query, { site: "convert" }), []);
  }
  for (const query of ["A4 PDF转图片", "PDF转图片 A4", "Word转PDF A4"]) {
    assert.ok(!search(entries, query).some(e => e.id.endsWith(":image-to-pdf")), query);
  }
});

test("directory and image searches keep relevant matches inside the selected site", () => {
  for (const query of ["PDF 工具", "在线 PDF 工具", "PDF 工具箱"]) {
    assert.equal(search(entries, query)[0]?.id, "tools:more-pdf-tools");
    assert.deepEqual(search(entries, query, { site: "pdf" }), search(entries, "PDF", { site: "pdf" }));
  }
  for (const query of ["把图片转PDF", "多张图片转 PDF", "多张图片合并成 PDF", "照片合成 PDF"]) {
    assert.equal(search(entries, query)[0]?.id, "pdf:image-to-pdf");
    assert.equal(search(entries, query, { site: "tools" })[0]?.id, "tools:image-to-pdf");
    assert.deepEqual(search(entries, query, { site: "convert" }), []);
  }
  assert.deepEqual(search(entries, "图片转 PDF A4", { site: "pdf" }), []);
  assert.deepEqual(search(entries, "图片转 PDF 压缩", { site: "tools" }), []);
  assert.deepEqual(search(entries, "PDF 工具", { category: "career" }), []);
});

test("combined PDF requests and resume homepage labels find the right destination", () => {
  for (const [query, id] of [
    ["合并 PDF 后压缩", "guide:merge-compress-pdf"],
    ["合并PDF再压缩", "guide:merge-compress-pdf"],
    ["预览简历模板", "resume:editor"],
    ["免登录检查 PDF", "resume:ats-checker"],
  ]) {
    const [first] = search(entries, query);
    assert.equal(first?.id, id, query);
    assert.equal(searchCategory(query, first), id.startsWith("resume:") ? "resume" : "pdf");
  }
});
