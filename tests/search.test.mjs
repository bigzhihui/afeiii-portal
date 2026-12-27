import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { guides } from "../scripts/guides.mjs";
import { search, normalize } from "../public/search.mjs";
import { validateCatalog, renderCatalog } from "../scripts/catalog.mjs";

const catalog = JSON.parse(await readFile(new URL("../data/tool-catalog.json", import.meta.url), "utf8"));
const entries = catalog.entries;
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
