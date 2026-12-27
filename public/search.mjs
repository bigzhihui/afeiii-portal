export const normalize = (text) => String(text).normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

export function score(entry, query) {
  const term = normalize(query);
  if (!term) return 1;
  const name = normalize(entry.name);
  const aliases = entry.aliases.map(normalize).filter(Boolean);
  const description = normalize(entry.description);
  // An ordered format pair must not match two unrelated words in a description.
  const pair = query.normalize("NFKC").trim().toLowerCase()
    .match(/^([a-z0-9]+)\s*(?:转(?:换为|换成|成|为)?|→|->|\bto\b)\s*([a-z0-9]+)$/u);
  if (pair) {
    const [, from, to] = pair;
    if (entry.site === "convert") {
      const source = from === "markdown" ? "md" : from;
      const target = to === "markdown" ? "md" : to;
      return source !== target && entry.inputs?.includes(source) && entry.outputs?.includes(target) ? 95 : 0;
    }
    const direct = from + "转" + to;
    return name === direct || aliases.includes(direct) || aliases.includes(from + "to" + to) ? 100 : 0;
  }
  // A size is a goal, not a promised output. Send photo limits to the worked example.
  const sizeGoal = query.normalize("NFKC").toLowerCase().replace(/\s+/g, "")
    .match(/^(图片|照片|jpg|png|pdf|压缩pdf|压缩图片|压缩照片)(?:压缩|压|缩小)?(?:到|至|成|为)?\d+(?:\.\d+)?[km]b?(?:以内|以下)?$/u);
  if (sizeGoal) {
    if (sizeGoal[1].endsWith("pdf")) return entry.id === "pdf:compress-pdf" ? 95 : 0;
    return entry.id === "guide:image-under-200kb" ? 95 : entry.id === "convert:image" ? 85 : 0;
  }
  let value = name === term ? 100 : aliases.includes(term) ? 90 : name.includes(term) ? 70 : term.length >= 4 && aliases.some((a) => a.includes(term)) ? 60 : description.includes(term) ? 20 : 0;
  if (!value) {
    const words = query.normalize("NFKC").toLowerCase().replace(/([a-z0-9])(\p{Script=Han})|(\p{Script=Han})([a-z0-9])/gu, "$1$3 $2$4").split(/\s+|→|\s*\bto\b\s*|转(?:换为|换成|成|为)?/u).map(normalize).filter(Boolean);
    if (words.length > 1 && words.every((word) => name.includes(word) || aliases.includes(word) || description.includes(word))) value = 35;
  }
  if (entry.id === "check:website" && value === 90) return 80;
  return value ? value - (entry.kind === "guide" || entry.kind === "directory" ? 8 : 0) : 0;
}

export function search(entries, query = "", { category = "all", site = "all" } = {}) {
  return entries.map((entry, index) => ({ entry, index, score: score(entry, query) }))
    .filter((item) => item.score > 0 && (category === "all" || item.entry.category === category) && (site === "all" || item.entry.site === site))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.entry);
}
