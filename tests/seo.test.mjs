import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { search } from "../public/search.mjs";
import { guides } from "../scripts/guides.mjs";

const root = mkdtempSync(join(tmpdir(), "portal-seo-"));
after(() => rmSync(root, { recursive: true, force: true }));
cpSync("public", join(root, "public"), { recursive: true });
execFileSync(process.execPath, [resolve("scripts/build.mjs")], { cwd: root });
const read = path => readFileSync(join(root, "dist", path), "utf8");
const origin = "https://afeiii.com";
const paths = ["/", "/about/", "/privacy/", "/terms/", "/guides/", ...guides.map(g => g.path)];
const home = read("index.html");

test("ten canonical pages are crawlable and carry consistent modification dates", () => {
  assert.equal(new Set(paths).size, 10);
  assert.match(read("robots.txt"), /User-agent: \*\s+Allow: \/\s+Sitemap: https:\/\/afeiii\.com\/sitemap\.xml/);
  const urls = [...read("sitemap.xml").matchAll(/<url><loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod><\/url>/g)];
  assert.deepEqual(urls.map(m => m[1]).sort(), paths.map(path => origin + path).sort());
  for (const [, url, date] of urls) {
    const path = new URL(url).pathname;
    const html = read(path + "index.html");
    assert.equal(new Date(date).toISOString().slice(0, 10), date);
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]), [url]);
    assert.doesNotMatch(html, /<meta[^>]+noindex/i);
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    const schema = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/s)[1]);
    assert.equal(schema.dateModified, date, path);
    if (guides.some(g => g.path === path)) {
      assert.equal(schema.mainEntityOfPage, url);
      assert.ok(schema.datePublished <= date);
      assert.ok(html.includes(`<time datetime="${date}">${date}</time>`));
    }
    if (path !== "/") assert.ok(home.includes(`href="${path}"`), path);
  }
});

test("guide shortcuts precede catalog and contextual links stay with tools", () => {
  const start = home.indexOf('class="guide-home"');
  const end = home.indexOf('id="tools"');
  assert.ok(start > 0 && start < end);
  for (const guide of guides) assert.ok(home.slice(start, end).includes(`href="${guide.path}"`));
  for (const [id, slug] of Object.entries({
    "pdf:merge-pdf": "merge-compress-pdf", "pdf:compress-pdf": "merge-compress-pdf",
    "convert:image": "image-format-conversion", "tools:json-prettify": "json-formatting",
    "resume:editor": "resume-create-export", "check:website": "website-check-report",
  })) {
    const card = home.split(`data-id="${id}"`)[1].split('data-id="')[0];
    assert.ok(card.includes(`</a><a class="related-guide" href="/guides/${slug}/"`), id);
  }
});

test("catalog retains all 18 enabled checks, seven categories and the general entry", () => {
  const { entries } = JSON.parse(readFileSync("data/tool-catalog.json", "utf8"));
  const checks = entries.filter(e => e.site === "check");
  assert.equal(new Set(checks.map(e => e.url)).size, 26);
  for (const slug of ["security", "seo", "server", "domain", "email", "performance", "privacy", "get-ip"]) {
    assert.ok(checks.some(e => e.url === `https://check.afeiii.com/${slug}` && e.description), slug);
  }
});

test("Caddy only redirects the ten public index aliases, keeping queries", () => {
  const config = readFileSync("deploy/Caddyfile", "utf8");
  const pattern = new RegExp(config.match(/path_regexp portalIndex (\S+)/)?.[1] ?? "(?!)");
  for (const path of paths) {
    assert.equal(pattern.exec(path + "index.html")?.[1], path);
    assert.ok(!pattern.test(path));
  }
  for (const path of ["/missing/index.html", "/guides/unknown/index.html", "/indexXhtml"]) assert.ok(!pattern.test(path));
  assert.ok(config.includes("redir @portalIndex {re.portalIndex.1}{portalQuery} 308"));
});

test("problem searches reach the correct guide without displacing tool searches", () => {
  const { entries } = JSON.parse(readFileSync("data/tool-catalog.json", "utf8"));
  for (const [query, id] of Object.entries({
    "透明背景变黑": "guide:image-format-conversion",
    "PDF 压缩后变大": "guide:merge-compress-pdf",
    "JSON 报错": "guide:json-formatting",
    "简历多一页": "guide:resume-create-export",
    "网站打不开": "guide:website-check-report",
    "PDF 压缩": "pdf:compress-pdf",
    "JSON 格式化": "tools:json-prettify",
  })) assert.equal(search(entries, query)[0]?.id, id, query);
});

test("home helps choose tools and guide directory links directly to real steps", () => {
  const index = read("guides/index.html");
  assert.equal(home.match(/class="site-task"/g)?.length, 5);
  assert.ok(!index.includes('id="tool-list"'));
  assert.ok(index.includes('href="/#tools"'));
  for (const guide of guides) {
    const article = read(guide.path + "index.html");
    assert.ok(index.includes(`href="${guide.path}"`));
    assert.ok(!home.includes(guide.summary));
    for (const [anchor] of guide.contents.slice(0, -1)) {
      assert.ok(index.includes(`href="${guide.path}#${anchor}"`), guide.slug + "#" + anchor);
      assert.ok(article.includes(`id="${anchor}"`), anchor);
    }
  }
});

test("worked examples include outcomes, recovery steps and valid screenshot dimensions", () => {
  for (const [slug, values, images] of [
    ["image-format-conversion", ["2,675", "1,658", "8,922", "57,655", "https://convert.afeiii.com/image/"], ["image-done"]],
    ["merge-compress-pdf", ["1,145", "26,798", "17,249", "714 × 1010.4"], ["pdf-order", "pdf-strong"]],
    ["json-formatting", ["9.007199254740993e15", "9007199254740992", '{"city":"上海","n":2}'], ["json-integers", "json-error"]],
  ]) {
    const html = read("guides/" + slug + "/index.html");
    for (const value of values) assert.ok(html.includes(value), slug + " " + value);
    for (const image of images) {
      const src = "/guides/images/" + image + ".png";
      const data = readFileSync(join(root, "dist", src));
      assert.equal(data.toString("ascii", 1, 4), "PNG");
      assert.ok(html.includes(`src="${src}" width="${data.readUInt32BE(16)}" height="${data.readUInt32BE(20)}" alt="`), src);
    }
  }
});

test("resume and report examples explain what the measured results mean", () => {
  const resume = read("guides/resume-create-export/index.html");
  const report = read("guides/website-check-report/index.html");
  for (const text of ["开始制作简历", "https://resume.afeiii.com/ats-checker", "99 分", "10 分", "4/5", "0/5", "Tableau", "提取的文字"]) assert.ok(resume.includes(text), text);
  assert.ok(!resume.includes("建立你的简历"));
  for (const text of ["https://check.afeiii.com/status", "https://check.afeiii.com/redirects", "301", "200", "下载 JSON", "JSON Hero"]) assert.ok(report.includes(text), text);
  for (const [slug, anchor] of [["resume-create-export", "ats"], ["website-check-report", "redirect"]]) {
    assert.ok(read("guides/index.html").includes(`href="/guides/${slug}/#${anchor}"`));
  }
});

test("information pages distinguish local data, account records and external services", () => {
  const privacy = read("privacy/index.html");
  for (const term of ["IndexedDB", "30 分钟", "清除待导入文件", "JSON Hero", "90 天", "匿名操作统计", "DNT", "GPC", "https://check.afeiii.com/privacy-policy", "https://resume.afeiii.com/privacy"]) assert.ok(privacy.includes(term), term);
  assert.equal(privacy.includes("主站已启用 Cloudflare Web Analytics"), privacy.includes("static.cloudflareinsights.com/beacon.min.js"));
  assert.ok(read("about/index.html").includes("/guides/merge-compress-pdf/#size-test"));
  assert.ok(read("terms/index.html").includes("/guides/resume-create-export/#ats"));
  for (const page of ["about", "terms", "privacy"]) {
    const html = read(page + "/index.html");
    const date = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/s)[1]).dateModified;
    assert.ok(html.includes(`<time datetime="${date}">${date}</time>`));
  }
});

test("article metadata uses a visible image copied into the build", () => {
  for (const guide of guides) {
    const html = read(guide.path + "index.html");
    const { image } = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/s)[1]);
    const file = new URL(image).pathname;
    assert.equal(image, origin + file);
    assert.ok(html.includes(`<img src="${file}"`), file);
    assert.ok(readFileSync(join(root, "dist", file)).length > 0);
  }
});

test("home communicates where data goes and links to the image workspace", () => {
  assert.ok(home.includes('href="https://convert.afeiii.com/image/"'));
  assert.ok(!home.includes('href="https://convert.afeiii.com/">图片转换'));
  assert.ok(!home.includes("上传图片并选择"));
  assert.ok(home.includes("ATS 检查无需登录"));
  assert.ok(home.includes("第三方翻译"));
});
