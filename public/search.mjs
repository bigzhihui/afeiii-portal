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
  const raw = query.normalize("NFKC").trim().toLowerCase();
  const term = normalize(raw);
  const sides = raw.replace(/^(把|将)/u, "").split(/转换?[成为到]?|→|->|\bto\b/u);
  if (sides.length === 2) {
    const to = formatToken(sides[1].replace(/^\s*可编辑(?=\s*(?:word|docx)\b)/u, ""));
    const from = formatToken(sides[0], to);
    if (from && to) return { term, from, to, direct: from + "转" + to, english: from + "to" + to };
  }
  // A size is a goal, not a promised output. Send photo limits to the worked example.
  const sizeGoal = raw.replace(/\s+/g, "")
    .match(/^(图片|照片|jpe?g|png|pdf|压缩pdf|压缩图片|压缩照片)(?:压缩|压|缩小)?(?:到|至|成|为)?\d+(?:\.\d+)?[km]b?(?:以内|以下)?$/u);
  // PDF can qualify a task before, within or after its title (e.g. 提取 PDF 图片).
  const action = term.includes("pdf") ? term.replace(/从?pdf(?:文件|文档)?(?:中的|中(?=提取))?/u, "") : "";
  const words = raw.replace(/([a-z0-9])(\p{Script=Han})|(\p{Script=Han})([a-z0-9])/gu, "$1$3 $2$4")
    .split(/\s+/).map(normalize).filter(Boolean);
  return { term, action, words, sizeGoal };
}

// Match direction-aware names just as ranking does. Partial descriptions do not identify a tool.
export function matchesToolTerm(terms, query) {
  const { term, direct, english } = parseQuery(query);
  return terms.has(term) || (direct !== undefined && (terms.has(direct) || terms.has(english)));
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

function rank(entry, { term, from, to, direct, english, action, words, sizeGoal }) {
  if (!term) return 1;
  if (sizeGoal) {
    if (sizeGoal[1].endsWith("pdf")) return entry.id === "pdf:compress-pdf" ? 95 : 0;
    return entry.id === "guide:image-under-200kb" ? 95 : entry.id === "convert:image" ? 85 : 0;
  }
  if (from && entry.site === "convert") return supportsPair(entry, from, to) ? 95 : 0;
  const name = normalize(entry.name);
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
  if (aliases.includes(term)) value = aliasScore;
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
