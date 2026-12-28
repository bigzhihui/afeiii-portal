import { search, searchCategory } from "./search.mjs";

const input = document.querySelector("#tool-search");
const buttons = [...document.querySelectorAll("[data-filter]")];
const siteSelect = document.querySelector("#site-filter");
const list = document.querySelector("#tool-list");
const result = document.querySelector("#search-result");
const feedback = document.querySelector("#search-feedback");
const summary = document.querySelector("#search-summary");
const viewResults = document.querySelector("#view-results");
const more = document.querySelector("#show-more");
const empty = document.querySelector("#search-empty");
const entries = JSON.parse(document.querySelector("#tool-catalog").textContent);
const nodes = new Map([...list.children].map((node) => [node.dataset.id, node]));
let firstMatch;
let countedCategory;
const pageSize = 12;
let category = "all";
let limit = pageSize;
let counted = false;
let opened = false;

// Only report an explicit search or a completed input change, never a keystroke.
// No query or derived identifier leaves this module.
function countSearch(open = false) {
  if (!input.value.trim() || !crypto.randomUUID) return;
  const send = action => document.dispatchEvent(new CustomEvent("afeiii:usage", {
    detail: { id: crypto.randomUUID(), tool: "home", phase: "search_" + action + "_" + countedCategory },
  }));
  if (!counted) {
    counted = true;
    countedCategory = searchCategory(input.value, firstMatch);
    send(empty.hidden ? "hit" : "empty");
  }
  if (open && !opened && empty.hidden) {
    opened = true;
    send("open");
  }
}

function filter(reset = true) {
  if (reset) limit = pageSize;
  const matches = search(entries, input.value.trim(), { category, site: siteSelect.value });
  firstMatch = matches[0];
  for (const node of nodes.values()) node.hidden = true;
  const fragment = document.createDocumentFragment();
  for (const entry of matches.slice(0, limit)) {
    const node = nodes.get(entry.id);
    node.hidden = false;
    fragment.append(node);
  }
  list.append(fragment);
  result.textContent = matches.length ? `共 ${matches.length} 项，显示 ${Math.min(limit, matches.length)} 项` : "没有匹配的工具";
  if (feedback && summary) {
    const summaryText = "找到 " + matches.length + " 项";
    if (summary.textContent !== summaryText) summary.textContent = summaryText;
    feedback.hidden = !input.value.trim() && category === "all" && siteSelect.value === "all";
  }
  empty.hidden = matches.length > 0;
  more.hidden = matches.length <= limit;
  more.textContent = `再显示 ${Math.min(pageSize, matches.length - limit)} 项`;
}

viewResults?.addEventListener("click", (event) => {
  event.preventDefault();
  countSearch();
  result.scrollIntoView({ block: "start" });
  result.focus({ preventScroll: true });
});
// Site, category and pagination changes belong to the same search.
input.addEventListener("input", () => {
  counted = opened = false;
  filter();
});
input.addEventListener("change", () => countSearch());
list.addEventListener("click", event => {
  if (event.target.closest(".catalog-item:not([hidden]) a")) countSearch(true);
});
siteSelect.addEventListener("change", () => filter());
for (const button of buttons) button.addEventListener("click", () => {
  category = button.dataset.filter;
  for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
  filter();
});
more.addEventListener("click", () => {
  const previousLimit = limit;
  limit += pageSize;
  filter(false);
  const matches = search(entries, input.value.trim(), { category, site: siteSelect.value });
  nodes.get(matches[previousLimit]?.id)?.querySelector(".tool-link").focus();
});
function reset() {
  input.value = "";
  category = "all";
  siteSelect.value = "all";
  for (const item of buttons) item.setAttribute("aria-pressed", String(item.dataset.filter === "all"));
  filter();
  input.focus();
}
document.querySelector("#clear-search").addEventListener("click", reset);
document.querySelector("#clear-empty").addEventListener("click", reset);
input.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    countSearch();
    const first = firstMatch;
    if (first) { nodes.get(first.id).scrollIntoView({ block: "center" }); nodes.get(first.id).querySelector(".tool-link").focus(); }
  }
  if (event.key === "Escape") { input.value = ""; filter(); }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) && !document.activeElement.isContentEditable) {
    event.preventDefault();
    input.focus();
  }
});
filter();
