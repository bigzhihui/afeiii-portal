import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { guidesByTool, linksFor, widgetLinks } from "./site-links.mjs";
import { validateCatalog } from "./catalog.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const locations = {
  portal: "public", tools: "../tools/public", pdf: "../bentopdf/public",
  convert: "../vert/static", resume: "../reactive-resume/apps/web/public", check: "../web-check/public",
};

const usageDirs = {
  tools: "../tools/src", pdf: "../bentopdf/src/js", convert: "../vert/src/lib",
  resume: "../reactive-resume/apps/web/src/lib", check: "../web-check/src/client",
};

export function engagementCatalog(data) {
  validateCatalog(data);
  const labels = Object.fromEntries(Object.keys(locations).map(site => [site, { home: "首页", other: "其他页面" }]));
  const info = { about: "关于我们", privacy: "隐私说明", terms: "服务条款" };
  const reserved = {
    portal: { ...info, guides: "使用指南目录" },
    tools: { about: info.about, privacy: info.privacy, support: "支持与帮助" },
    convert: { ...info, contact: "联系我们", formats: "支持格式", convert: "文件转换" },
    resume: { export: "简历导出", privacy: info.privacy },
    check: { about: info.about, "privacy-policy": info.privacy, terms: info.terms, faq: "常见问题", checks: "检测项目目录", scan: "网站检测" },
    pdf: {
      ...info, contact: "联系我们", faq: "常见问题", tools: "PDF 工具目录",
      "pdf-converter": "PDF 格式转换专题", "pdf-editor": "PDF 编辑工具专题",
      "pdf-merge-split": "PDF 合并与拆分专题", "pdf-security": "PDF 安全工具专题",
      "compress-pdf-for-email": "邮件附件压缩指南",
    },
  };
  for (const size of ["100KB", "200KB", "500KB", "1MB", "2MB"]) {
    reserved.pdf["compress-pdf-to-" + size.toLowerCase()] = "压缩 PDF 至 " + size + " 指南";
  }
  for (const { site, id, url, name } of data.entries) {
    const path = new URL(url).pathname.replace(/\/$/, "");
    if ((id === "resume:editor" && site === "resume") || (id === "check:website" && site === "check")) {
      if (path) throw Error("Expected homepage for " + id);
      continue;
    }
    const [scope, key] = id.split(":");
    const expectedScope = site === "portal" ? "guide" : site;
    const page = site === "portal" ? "/guides/" + key : "/" + key;
    if (scope !== expectedScope || !key || !/^[a-z0-9-]+$/.test(key) || id !== scope + ":" + key ||
        (path !== page && !(site === "pdf" && path === "/zh" + page))) {
      throw Error("Unmapped feedback destination: " + id);
    }
    if (Object.hasOwn(labels[site], key) || Object.hasOwn(reserved[site] ?? {}, key)) {
      throw Error("Reserved or duplicate feedback key: " + id);
    }
    labels[site][key] = name;
  }
  for (const [site, extra] of Object.entries(reserved)) Object.assign(labels[site], extra);
  return labels;
}

export async function syncEngagement(data, { portal = root, write = false, serverHash } = {}) {
  const catalog = JSON.stringify(engagementCatalog(data), null, 2) + "\n";
  const hash = createHash("sha256").update(catalog).digest("hex");
  const widget = widgetLinks(await readFile(resolve(portal, "public/engagement/feedbackfin.js"), "utf8"), data.entries);
  const related = guidesByTool(data.entries);
  const style = await readFile(resolve(portal, "public/engagement/feedbackfin.css"), "utf8");
  const usage = await readFile(resolve(portal, "engagement/usage.ts"), "utf8");
  // Resume uses tabs and double-quoted string literals for TypeScript.
  const resumeUsage = usage.replace(/^(?:  )+/gm, space => "\t".repeat(space.length / 2))
    .replace(/'([a-z:_-]*)'/g, '"$1"');
  const versioner = await readFile(resolve(portal, "scripts/version-assets.mjs"), "utf8");
  const changes = [];
  for (const [site, folder] of Object.entries(locations)) {
    const directory = resolve(portal, folder, "engagement");
    // An absent sibling checkout must not be created by a synchronization command.
    if (!(await stat(directory)).isDirectory()) throw Error("Missing engagement directory for " + site);
    const files = [
      [resolve(directory, "catalog.json"), catalog],
      [resolve(directory, "feedbackfin.js"), widget],
    ];
    if (site !== "portal") {
      const helper = resolve(portal, usageDirs[site], "afeiii-usage.ts");
      if (!(await stat(dirname(helper))).isDirectory()) throw Error("Missing usage directory for " + site);
      const links = linksFor(site, data.entries, related);
      const buildScript = site === "resume" ? "../version-assets.mjs" : "../scripts/version-assets.mjs";
      const script = resolve(portal, folder, buildScript);
      if (!(await stat(dirname(script))).isDirectory()) throw Error("Missing build scripts for " + site);
      files.push(
        [script, versioner],
        [resolve(dirname(helper), "afeiii-links.json"), JSON.stringify(links, null, site === "resume" ? "\t" : 2) + "\n"],
        [resolve(directory, "feedbackfin.css"), style],
        [helper, site === "resume" ? resumeUsage : usage],
      );
    }
    for (const [file, expected] of files) {
      const name = basename(file);
      const previous = await readFile(file, "utf8").catch(error => {
        if (error.code === "ENOENT") return "";
        throw error;
      });
      if (previous.replaceAll("\r\n", "\n") !== expected.replaceAll("\r\n", "\n")) {
        const eol = previous.includes("\r\n") ? "\r\n" : "\n";
        changes.push({ site, name, file, content: expected.replace(/\r?\n/g, eol) });
      }
    }
  }
  if (serverHash !== undefined && serverHash !== hash) throw Error("Receiver catalog differs. Expected SHA-256 " + hash);
  const names = changes.map(({ site, name }) => site + "/" + name).join(", ");
  if (!write && changes.length) throw Error("Outdated site links or feedback assets: " + names);
  for (const { file, content } of changes) await writeFile(file, content);
  console.log("Feedback catalog SHA-256 " + hash + (names ? ". Updated " + names : ". Six sites in sync."));
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    check: { type: "boolean" }, write: { type: "boolean" }, "server-hash": { type: "string" },
  } });
  if (values.write && (values.check || values["server-hash"] !== undefined)) throw Error("Use --write alone");
  const data = JSON.parse(await readFile(resolve(root, "data/tool-catalog.json"), "utf8"));
  await syncEngagement(data, { write: values.write, serverHash: values["server-hash"] });
}
