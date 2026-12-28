import { access, readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sites, supportEmail } from "./site-links.mjs";
import { syncEngagement } from "./sync-engagement.mjs";
import { hasLocalizedRoute, translationKeyForFile } from "../../bentopdf/src/js/i18n/page-routes.js";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({ options: { check: { type: "boolean" } } });

// Share the PDF generator's pure route helpers without starting a tool application.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFile(resolve(root, path), "utf8");
const unquote = (value) => {
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  if (/^[>|]/.test(value)) throw Error("Multiline YAML scalar needs explicit support");
  return value.trim();
};
function toolTranslations(source) {
  const result = {};
  const section = source.slice(source.indexOf("\ntools:\n") + 1).replaceAll("\r", "");
  let key;
  for (const line of section.split("\n")) {
    const heading = line.match(/^  ([\w-]+):$/);
    if (heading) { key = heading[1]; result[key] = {}; }
    const field = line.match(/^    (title|description): (.+)$/);
    if (field && key) result[key][field[1]] = unquote(field[2]);
  }
  return result;
}
const aliases = {
  "extract-pages": ["页面提取", "提取PDF页面", "提取指定页面", "从PDF中提取页面"],
  "extract-images": ["图片提取", "提取图像", "提取内嵌图片"],
  "image-to-pdf": ["图片合并成PDF", "图片合并PDF", "合并图片为PDF"],
  "pdf-extract-pages": ["PDF提取页面", "PDF删除页面"],
  "page-numbers": ["加页码", "添加页码", "插入页码", "给PDF添加页码"],
  "remove-annotations": ["删除批注", "移除批注", "删除注释"],
  dns: ["DNS查询", "DNS检测"],
  ssl: ["SSL检测", "SSL检查", "HTTPS证书检测", "HTTPS证书查询", "证书有效期", "证书过期查询", "查证书", "证书过期时间", "SSL证书过期", "网站SSL检测"],
  "add-watermark": ["PDF加水印", "PDF添加水印", "给PDF加水印", "为PDF添加水印", "加水印"],
  "protect-pdf": ["PDF加密", "PDF加密码", "给PDF加密码", "PDF设置密码", "PDF密码保护"],
  "ocr-pdf": ["OCR", "PDF OCR", "扫描件转文字", "扫描件转文本", "扫描件转TXT", "扫描PDF转文字", "扫描件识别文字", "扫描件文字识别", "PDF文字识别"],
  image: ["图片压缩", "压缩图片", "照片压缩", "压缩照片", "图片瘦身"],
  "json-prettify": ["格式化JSON", "JSON格式化", "JSON美化", "整理JSON", "JSON校验", "校验JSON", "json format"],
  "json-diff": ["JSON对比", "比较JSON", "JSON比较", "比较两份JSON", "json diff"],
  "merge-pdf": ["PDF合并", "合并PDF", "拼接PDF", "多份PDF合成一份"],
  "compress-pdf": ["PDF压缩", "压缩PDF", "缩小PDF", "减小PDF体积", "PDF瘦身"],
  "split-pdf": ["拆分PDF", "PDF拆分", "分割PDF"],
  "pdf-to-jpg": ["PDF转图片", "PDF转JPG", "PDF转照片"],
  "pdf-to-word": ["PDF转DOCX"],
  "pdf-to-excel": ["PDF转XLSX"],
  "pdf-to-text": ["PDF转TXT", "PDF转文字", "提取文字", "提取文本", "文字提取", "文本提取"],
  "extract-tables": ["表格提取"],
  "pdf-to-png": ["PDF转PNG"],
  "jpg-to-pdf": ["图片转PDF", "照片转PDF", "JPG转PDF"],
  "rotate-pdf": ["PDF旋转", "旋转PDF"],
  "text-diff": ["文本对比", "比较文本", "文字比较"],
  "date-converter": ["时间戳", "时间戳转换", "Unix时间", "时间戳转日期", "日期转时间戳"],
  "url-encoder": ["URL编码", "URL解码", "网址编码", "网址解码"],
  "base64-file-converter": ["图片转Base64", "Base64转图片"],
  "regex-tester": ["正则测试", "正则表达式测试"],
  "token-generator": ["密码生成器", "随机密码生成器"],
  "base64-string-converter": ["Base64编码", "Base64解码"],
};
const legacyNames = JSON.parse(await read("portal/data/legacy-names.json"));
const entries = [];
function add(entry) {
  if (!entry.name || !entry.description) throw Error(`Missing text: ${entry.id}`);
  const previous = legacyNames[entry.id];
  entry.aliases = [...new Set([...(entry.aliases ?? []), ...(aliases[entry.id.split(":")[1]] ?? []), previous].filter(Boolean))];
  entries.push(entry);
}

const registry = await read("tools/src/tools/index.ts");
const zh = toolTranslations((await read("tools/locales/zh.yml")).replaceAll("\r", ""));
const en = toolTranslations((await read("tools/locales/en.yml")).replaceAll("\r", ""));
const imports = new Map([...registry.matchAll(/import \{ tool as (\w+) \} from '\.\/([^']+)';/g)].map((m) => [m[1], m[2]]));
const registered = [...registry.matchAll(/components:\s*\[([^\]]+)\]/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean));
for (const variable of new Set(registered)) {
  const folder = imports.get(variable);
  if (!folder) throw Error(`Unknown registered tool: ${variable}`);
  const source = await read(`tools/src/tools/${folder}/index.ts`);
  const path = source.match(/\bpath:\s*'([^']+)'/)?.[1];
  const key = source.match(/name:\s*translate\('tools\.([^']+)\.title'\)/)?.[1] ?? folder;
  if (!path || !key || !zh[key]?.title || !zh[key]?.description) throw Error(`Unparsed tool: ${folder}`);
  const keywords = [...(source.match(/keywords:\s*\[([\s\S]*?)\]/)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
  add({ id: `tools:${path.slice(1)}`, site: "tools", category: path.includes("pdf") ? "documents" : /qr-code|camera|svg-placeholder/.test(path) ? "media" : "development", name: zh[key].title, description: zh[key].description, url: new URL(path, sites.tools.home).href, aliases: [en[key]?.title ?? "", path.slice(1).replaceAll("-", " "), ...keywords], kind: path === "/pdf-translate" ? "external" : path === "/more-pdf-tools" ? "directory" : "tool" });
}

const config = JSON.parse(await read("bentopdf/cloudflare/pages-config.json"));
const excluded = new Set(`${config.DISABLE_TOOLS},${config.EXCLUDE_PAGES}`.split(","));
const pdfZh = JSON.parse(await read("bentopdf/public/locales/zh/tools.json"));
const pdfSource = await read("bentopdf/src/js/config/tools.ts");
const pdfSlugs = [...new Set([...pdfSource.matchAll(/href:\s*import\.meta\.env\.BASE_URL\s*\+\s*'([^']+)\.html'/g)].map((m) => m[1]))].filter((slug) => !excluded.has(slug));
for (const slug of pdfSlugs) {
  await access(resolve(root, `bentopdf/src/pages/${slug}.html`));
  const key = translationKeyForFile(slug);
  if (!key || !pdfZh[key]?.name || !pdfZh[key]?.subtitle) throw Error(`Untranslated PDF tool: ${slug}`);
  const english = pdfSource.match(new RegExp(`href:[^\\n]+?'${slug}\\.html',[\\s\\S]*?name:\\s*'([^']+)'`))?.[1] ?? slug.replaceAll("-", " ");
  const localized = hasLocalizedRoute(slug, "zh", pdfZh);
  add({ id: `pdf:${slug}`, site: "pdf", category: "documents", name: pdfZh[key].name, description: pdfZh[key].subtitle, url: `${sites.pdf.home}${localized ? "zh/" : ""}${slug}`, aliases: [english, slug.replaceAll("-", " ")], kind: "tool" });
}

for (const [id, name, files, words, description] of [
  ["image", "图片格式转换", ["magick/magick.svelte.ts", "magick/magick-automated.ts"], ["图片转换", "照片格式", "PNG转WebP", "WebP转PNG", "JPG转PNG", "HEIC", "image converter"], "转换图片格式。在浏览器中选择本地图片和目标格式；部分格式仅支持输入，输出能力以工具内列表为准。"],
  ["audio", "音频格式转换", ["ffmpeg/ffmpeg.svelte.ts"], ["音频转换", "音乐格式", "WAV转MP3", "MP3转WAV", "audio converter"], "转换音频格式。进入后选择文件和目标格式；文件在浏览器中处理。"],
  ["video", "视频格式转换", ["mediabunny/mediabunny.svelte.ts"], ["视频转换", "MP4转WebM", "MP4转MKV", "MKV转MP4", "video converter"], "转换受支持的视频格式。进入后选择文件和目标格式；编码兼容性受浏览器与设备限制。"],
  ["document", "文档格式转换", ["pandoc/pandoc.svelte.ts"], ["文档转换", "Markdown转DOCX", "DOCX转Markdown", "Markdown转HTML", "EPUB", "document converter"], "转换 Markdown、DOCX、HTML 等文档。进入后选择文件和目标格式；JSON 仅指 Pandoc 文档结构，格式方向以工具内列表为准。"],
]) {
  const sources = await Promise.all(files.map((f) => read(`vert/src/lib/converters/${f}`)));
  const inputs = new Set();
  const outputs = new Set();
  for (const source of sources) {
    const active = source.replace(/^\s*\/\/.*$/gm, "");
    for (const [, format, from, to] of active.matchAll(/new FormatInfo\("([^"]+)",\s*(true|false),\s*(true|false)/g)) {
      if (from === "true") inputs.add(format);
      if (to === "true") outputs.add(format);
    }
    // MediaBunny constructs bidirectional FormatInfo records from its list.
    if (id === "video") {
      const list = active.match(/private formats: string\[\] = \[([\s\S]*?)\]/)?.[1] ?? "";
      for (const [, format] of list.matchAll(/"([^"]+)"/g)) {
        inputs.add(format);
        outputs.add(format);
      }
    }
  }
  if (!inputs.size || !outputs.size) throw Error(`Missing conversion formats: ${id}`);
  add({ id: `convert:${id}`, site: "convert", category: id === "document" ? "documents" : "media", name, description,
    url: `${sites.convert.home}${id}/`, aliases: [...words, ...inputs, ...outputs], kind: "shared",
    inputs: [...inputs], outputs: [...outputs] });
}
// The resume server also uses its brand settings, independent of the frontend build.
const brand = await read("reactive-resume/packages/utils/src/brand.ts");
if (!brand.includes(`export const supportEmail = "${supportEmail}"`) ||
    !brand.includes(`export const appUrl = "${new URL(sites.resume.home).origin}"`)) {
  throw Error("Resume brand URL or support email differs from the shared links");
}
add({ id: "resume:ats-checker", site: "resume", category: "career", name: "ATS 简历检查器",
  description: "在浏览器中检查 PDF 文字、阅读顺序与岗位关键词，无需登录。导入编辑器后才保存到账号。",
  url: sites.resume.home + "ats-checker", aliases: ["ATS", "ATS 简历检查", "简历检查器", "简历检测", "ATS 检测", "简历关键词匹配", "免登录检查 PDF"], kind: "tool" });
add({ id: "resume:editor", site: "resume", category: "career", name: "在线简历制作与 PDF 导出", description: "从模板开始编辑、保存并导出简历；创建和管理简历需要登录账号。", url: sites.resume.home, aliases: ["简历", "简历模板", "预览简历模板", "制作简历", "在线制作简历", "简历在线制作", "简历生成器", "简历编辑", "简历下载", "简历导出", "CV", "resume"], kind: "account" });
add({ id: "check:website", site: "check", category: "development", name: "网站综合检测", description: "输入公开网址，检查 DNS、SSL 证书、HTTP、SEO、安全头和网站配置。", url: sites.check.home, aliases: ["网站检测", "域名检测", "证书查询", "SSL检查", "DNS查询", "HTTP响应头", "robots", "robots.txt", "SEO", "HSTS", "CAA", "sitemap", "安全头", "重定向", "邮件配置", "IP查询", "网站性能", "website check"], kind: "shared" });

const checkConfig = JSON.parse(await read("web-check/site-config.json"));
function field(source, key, slug) {
  const value = source.match(new RegExp(`^ +${key}:\\s*'([^']+)'`, "m"))?.[1];
  if (!value) throw Error('Missing ' + key + ' for ' + slug);
  return value;
}
for (const slug of checkConfig.checks) {
  const source = await read('web-check/src/data/checks/' + slug + '.ts');
  const name = field(source, "title", slug);
  const topic = name.replace(/(查询|检测|检查)$/, "");
  add({ id: `check:${slug}`, site: "check", category: "development", name,
    description: field(source, "summary", slug), url: `${checkConfig.url}/${slug}`,
    aliases: [slug.replaceAll("-", " "), topic + "检测", topic + "查询"], kind: "tool" });
}
const checkCategories = await read("web-check/src/data/categories.ts");
const categories = [...checkCategories.matchAll(/^  (\w+): \{([\s\S]*?)^  \},/gm)];
if (!categories.length) throw Error("Missing check categories");
for (const [, slug, source] of categories) {
  add({ id: `check:${slug}`, site: "check", category: "development", name: field(source, "title", slug),
    description: field(source, "description", slug), url: `${checkConfig.url}/${slug}`,
    aliases: [field(source, "label", slug), slug], kind: "tool" });
}
const { guides } = await import("./guides.mjs");
for (const guide of guides) {
  add({ id: `guide:${guide.slug}`, site: "portal", category: guide.slug.includes("pdf") ? "documents" : /image|mp4/.test(guide.slug) ? "media" : guide.slug.includes("resume") ? "career" : "development", name: guide.title, description: guide.description, url: new URL(guide.path, sites.portal.home).href, aliases: ["教程", "使用指南", ...guide.searchTerms, guide.question, ...Object.values(guide.relatedTools)], kind: "guide" });
}
const catalog = { version: 1, coverage: { tools: new Set(registered).size, pdf: pdfSlugs.length, convert: 4, resume: 2, check: entries.filter((e) => e.site === "check").length, guides: guides.length }, excludedPdf: [...excluded].sort(), entries };
const output = `${JSON.stringify(catalog, null, 2)}\n`;
const target = resolve(root, "portal/data/tool-catalog.json");
const previous = await readFile(target, "utf8").catch(error => {
  if (error.code === "ENOENT") return "";
  throw error;
});
const changed = previous.replaceAll("\r\n", "\n") !== output;
if (options.check && changed) throw Error("Catalog differs from source registries. Run npm run catalog:sync.");
await syncEngagement(catalog, { write: !options.check });
if (changed) {
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, previous.includes("\r\n") ? output.replaceAll("\n", "\r\n") : output);
}
console.log(`Catalog: ${entries.length} entries. ${JSON.stringify(catalog.coverage)}`);
