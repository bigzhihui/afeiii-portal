export const normalize = (text) => String(text).normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

const formats = new Map([
  ["jpeg", "jpg"], ["tif", "tiff"], ["md", "markdown"], ["pdf/a", "pdfa"],
  ["图像", "图片"], ["音乐", "音频"], ["文字", "文本"],
]);
const media = new Map([
  ["图片", "convert:image"], ["照片", "convert:image"], ["音频", "convert:audio"],
  ["视频", "convert:video"], ["文档", "convert:document"],
]);

function formatToken(text, target) {
  const term = text.replace(/\s+/g, "");
  // For a text export, a scanned page needs OCR even if its file extension is PDF.
  if ((target === "文本" || target === "txt") &&
      /^(?:扫描件|pdf(?:图片|图像|照片|扫描件?|扫描版)|(?:图片|图像|照片|扫描件?)版?pdf)(?:文件|文档)?$/u.test(term)) return "扫描件";
  // "Word 文档" denotes Word, but "Word 转 PDF 排版变了" is a guide question.
  const match = term.match(/^\.?(pdf\/a|[a-z0-9]+)(?:格式|文件|文档|表格|图片|照片|图像|视频|音频|演示文稿)*$/u);
  const token = match?.[1] ?? term.replace(/(?:格式|文件)$/u, "");
  if (!match && !media.has(token) && !/^(图像|音乐|表格|文本|文字|邮件|灰度|字体|轮廓)$/u.test(token)) return null;
  return formats.get(token) ?? token;
}

function parseQuery(query) {
  const original = query.normalize("NFKC").trim().toLowerCase();
  // Only remove task modifiers. Keep format names and the conversion direction intact.
  const raw = original.replace(/^在线\s*(?=.)/u, "").replace(/(?<=.)工具$/u, "").trim()
    .replace(/^pdf\s*在线(?=\s*转)/u, "pdf")
    .replace(/^(合并\s*)?(?:多个|几个|两个|多份|几份|两份)\s*pdf(?:\s*文件)?(?=\s*合并|$)/u, "$1pdf");
  const exact = normalize(original);
  let term = normalize(raw) || exact;
  if (/^(?:(?:jpe?g|png|证件照)压缩|压缩(?:jpe?g|png|证件照))$/u.test(term)) term = "图片压缩";
  if (term === "unix时间戳") term = "时间戳";
  if (term === "时间转时间戳") term = "日期转时间戳";
  if (term === "ip查询") term = "域名ip地址查询";
  // Promote the directory without excluding PDF tools under an active site filter.
  if (/^(?:在线)?pdf工具箱?$/u.test(exact)) return { exact, term: "pdf", directory: true, words: [] };
  // Resolve paper size and page selection before splitting a format pair.
  const task = term.replace(/^(?:把|将)?(?:多张|几张|两张)?/u, "");
  if (/^a4(?:打印|排版)$/u.test(task) ||
      /^(?:a4(?:图片|照片|jpe?g|png)转pdf|(?:图片|照片|jpe?g|png)(?:转换?[成为]?|合成|合并成?)(?:a4(?:pdf)?|pdfa4)(?:排版|打印)?)$/u.test(task)) {
    return { exact, term, target: "tools:image-to-pdf" };
  }
  if (/^(?:图片|照片)(?:转换?[成为]?|合成|合并成?)pdf(?:压缩)?$/u.test(task) && (task !== term || task.includes("合成") || task.endsWith("压缩"))) {
    if (task.endsWith("压缩")) return { exact, term, target: "pdf:image-to-pdf" };
    // Both image tools advertise this alias. Normal ranking prefers the dedicated PDF site.
    return { exact, term: "图片合并成pdf", words: [] };
  }
  if (/^(?:合并pdf指定页码|pdf(?:按|指定)?页码合并|指定页码合并pdf)$/u.test(task)) {
    return { exact, term, target: "pdf:merge-pdf" };
  }
  const sides = raw.replace(/^(把|将)/u, "").split(/转换?[成为到]?|→|->|\bto\b/u);
  if (sides.length === 2) {
    const to = formatToken(sides[1].replace(/^\s*可编辑(?=\s*(?:word|docx)\b)/u, ""));
    const from = formatToken(sides[0], to);
    if (from && to) return { exact, term, from, to, direct: from + "转" + to, english: from + "to" + to };
  }
  // A size is a goal, not a promised output. Send photo limits to the worked example.
  const sizeGoal = raw.replace(/\s+/g, "")
    .match(/^(图片|照片|jpe?g|png|pdf|压缩pdf|压缩图片|压缩照片)(?:压缩|压|缩小)?(?:到|至|成|为)?\d+(?:\.\d+)?[km]b?(?:以内|以下)?$/u);
  // PDF can qualify a task before, within or after its title (e.g. 提取 PDF 图片).
  const action = term.includes("pdf") ? term.replace(/从?pdf(?:文件|文档)?(?:中的|中(?=提取))?/u, "") : "";
  const words = raw.replace(/([a-z0-9])(\p{Script=Han})|(\p{Script=Han})([a-z0-9])/gu, "$1$3 $2$4")
    .split(/\s+/).map(normalize).filter(Boolean);
  return { exact, term, action, words, sizeGoal };
}

// Use the confirmed result before keyword guesses. Only these fixed labels leave the browser.
const topics = new Map([
  ["convert:image", "image"], ["convert:audio", "audio"], ["convert:video", "video"], ["convert:document", "document"],
  ["guide:resume-create-export", "resume"], ["guide:website-check-report", "check"],
  ["guide:excel-csv-encoding", "document"], ["guide:json-formatting", "code"],
  ["guide:mp4-no-sound", "video"], ["guide:image-format-conversion", "image"],
  ["guide:image-under-200kb", "image"], ["guide:word-pdf-layout", "document"],
  ["guide:merge-compress-pdf", "pdf"], ["guide:pdf-text-ocr", "pdf"],
  ["tools:svg-placeholder-generator", "image"], ["tools:camera-recorder", "video"],
  ["tools:base64-file-converter", "image"], ["tools:json-to-csv", "document"],
  ["tools:markdown-to-html", "document"],
]);
export function searchCategory(input, first) {
  if (first) {
    if (topics.has(first.id)) return topics.get(first.id);
    if (first.site === "tools") return first.category === "documents" ? "pdf" : "code";
    if (["check", "pdf", "resume"].includes(first.site)) return first.site;
  }
  const query = normalize(input);
  if (/pdf|ocr|扫描件/.test(query)) return "pdf";
  if (/图片|照片|图像|png|jpe?g|webp|heic|gif|avif/.test(query)) return "image";
  if (/音频|音乐|mp3|wav|flac|aac/.test(query)) return "audio";
  if (/视频|mp4|webm|mkv|mov格式/.test(query)) return "video";
  if (/简历|求职|resume|ats/.test(query)) return "resume";
  if (/网站|证书|域名|检测|ssl|ip查询|dns|http|hsts/.test(query)) return "check";
  if (/文档|表格|word|excel|docx|csv|markdown/.test(query)) return "document";
  if (/uuid|jwt|json|编码|时间戳|代码|正则|base64|yaml|xml|sql/.test(query)) return "code";
  return "other";
}

function supportsPair(entry, from, to) {
  const format = value => value === "markdown" ? "md" : value === "word" ? "docx" : value;
  const source = format(from);
  const target = format(to);
  if (source === target) return false;
  // Only one side may be a category, and the explicit format must work in that direction.
  if (media.has(source)) return media.get(source) === entry.id && entry.outputs.includes(target);
  if (media.has(target)) return media.get(target) === entry.id && entry.inputs.includes(source);
  return entry.inputs.includes(source) && entry.outputs.includes(target);
}

function rank(entry, { exact, term, directory, target, from, to, direct, english, action, words, sizeGoal }) {
  if (!term) return 1;
  if (directory) {
    if (entry.id === "tools:more-pdf-tools") return 100;
    if (entry.category !== "documents") return 0;
  }
  if (target) return entry.id === target ? 100 : 0;
  if (sizeGoal) {
    if (sizeGoal[1].endsWith("pdf")) return entry.id === "pdf:compress-pdf" ? 95 : 0;
    return entry.id === "guide:image-under-200kb" ? 95 : entry.id === "convert:image" ? 85 : 0;
  }
  if (from && entry.site === "convert") return supportsPair(entry, from, to) ? 95 : 0;
  const name = normalize(entry.name);
  if (name === exact) return 101;
  if (name === term) return 100;
  const aliases = entry.aliases.map(normalize).filter(Boolean);
  // Some developer tools share aliases with dedicated PDF tools. Resolve the tie
  // independently of the home page's popular-first order.
  const aliasScore = entry.site === "pdf" ? 96 : 90;
  if (from) {
    if (name === direct) return 100;
    if (aliases.includes(direct) || aliases.includes(english)) return aliasScore;
    return 0;
  }
  const pdfAction = action && entry.site === "pdf";
  if (pdfAction && name.replace("pdf", "") === action) return 100;

  let value = 0;
  if (aliases.includes(exact) || aliases.includes(term)) value = aliasScore;
  else if (pdfAction && aliases.some(alias => alias.replace("pdf", "") === action)) value = 85;
  else if (name.includes(term)) value = 70;
  else if (term.length >= 4 && aliases.some(a => a.includes(term))) value = 60;
  // Match separate words in titles and aliases, but only whole phrases in descriptions.
  else if (words.length > 1 && words.every(word => name.includes(word) || aliases.includes(word))) value = 35;
  else if (normalize(entry.description).includes(term)) value = 20;
  if (entry.id === "check:website" && value === 90) return 80;
  return value ? value - (entry.kind === "guide" || entry.kind === "directory" ? 8 : 0) : 0;
}

export function score(entry, query) {
  return rank(entry, parseQuery(query));
}

export function search(entries, query = "", { category = "all", site = "all" } = {}) {
  const parsed = parseQuery(query);
  return entries.filter(entry => (category === "all" || entry.category === category) && (site === "all" || entry.site === site))
    .map(entry => ({ entry, score: rank(entry, parsed) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(item => item.entry);
}
