import { createHash } from "node:crypto";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { search } from "../public/search.mjs";
import { guides } from "../scripts/guides.mjs";
import { fingerprints } from "../scripts/version-assets.mjs";

const root = mkdtempSync(join(tmpdir(), "portal-seo-"));
after(() => rmSync(root, { recursive: true, force: true }));
cpSync("public", join(root, "public"), { recursive: true });
execFileSync(process.execPath, [resolve("scripts/build.mjs")], { cwd: root });
const read = path => readFileSync(join(root, "dist", path), "utf8");
const origin = "https://afeiii.com";
const paths = ["/", "/about/", "/privacy/", "/terms/", "/guides/", ...guides.map(g => g.path)];
const home = read("index.html");

test("browser entries use content hashes, including transitive search and catalog imports", () => {
  const hashed = (source, pattern, original) => {
    const name = source.match(pattern)?.[1];
    assert.ok(name, "missing versioned " + original);
    const bytes = readFileSync(join(root, "dist", name));
    assert.ok(name.includes(createHash("sha256").update(bytes).digest("hex").slice(0, 12)), name);
    assert.ok(read(original).length > 0, "previous HTML still needs " + original);
    return bytes.toString();
  };
  const app = hashed(home, /src="\/(app-[a-f0-9]{12}\.js)"/, "app.js");
  hashed(app, /"\.\/(search-[a-f0-9]{12}\.mjs)"/, "search.mjs");
  hashed(home, /href="\/(style-[a-f0-9]{12}\.css)"/, "style.css");
  hashed(home, /href="\/(catalog-[a-f0-9]{12}\.css)"/, "catalog.css");
  for (const path of [...paths, "/404.html"]) {
    const html = read(path.endsWith("/") ? path + "index.html" : path);
    const js = hashed(html, /src="\/(engagement\/feedbackfin-[a-f0-9]{12}\.js)"/, "engagement/feedbackfin.js");
    hashed(html, /href="\/(engagement\/feedbackfin-[a-f0-9]{12}\.css)"/, "engagement/feedbackfin.css");
    const labels = hashed(js, /'\/(engagement\/catalog-[a-f0-9]{12}\.json)'/, "engagement/catalog.json");
    assert.deepEqual(JSON.parse(labels), JSON.parse(read("engagement/catalog.json")));
  }
});

test("changing only the allowlist invalidates its importing script and keeps the CSS stable", () => {
  const folder = join(root, "change-catalog");
  cpSync("public/engagement", join(folder, "engagement"), { recursive: true });
  const before = fingerprints(folder);
  writeFileSync(join(folder, "engagement/catalog.json"), '{"changed":true}');
  const afterChange = fingerprints(folder);
  for (const name of ["engagement/catalog.json", "engagement/feedbackfin.js"]) {
    assert.notEqual(afterChange.names.get(name), before.names.get(name));
  }
  assert.equal(afterChange.names.get("engagement/feedbackfin.css"), before.names.get("engagement/feedbackfin.css"));
  assert.ok(afterChange.files[1].source.includes(afterChange.names.get("engagement/catalog.json")));
});

test("container stamping covers both static and prerendered HTML and rejects invalid revisions", () => {
  const dirs = ["web", "prerender"].map(dir => join(root, dir));
  const run = revision => execFileSync(process.execPath,
    [resolve("scripts/version-assets.mjs"), "--stamp", ...dirs],
    { cwd: root, env: { ...process.env, REVISION: revision }, stdio: "pipe" });
  for (const dir of dirs) {
    mkdirSync(dir);
    writeFileSync(join(dir, "index.html"), '<head></head><script src="/engagement/feedbackfin-123456abcdef.js"></script>');
  }
  assert.throws(() => run("unknown"));
  const revision = "a".repeat(40);
  run(revision);
  for (const dir of dirs) {
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.ok(html.includes(`<meta name="afeiii-revision" content="${revision}"></head>`));
  }
  assert.throws(() => run(revision));
});

test("Pages receipt binds the exact sitemap (including lastmod) and service worker to its commit", () => {
  const directory = join(root, "receipt");
  const dist = join(directory, "dist");
  mkdirSync(dist, { recursive: true });
  const revision = "e".repeat(40);
  const build = () => {
    execFileSync(process.execPath, [resolve("scripts/version-assets.mjs"), "--pages"], {
      cwd: directory, env: { ...process.env, CF_PAGES_COMMIT_SHA: revision }, stdio: "pipe",
    });
    return JSON.parse(readFileSync(join(dist, "afeiii-release-" + revision + ".json"), "utf8"));
  };
  writeFileSync(join(dist, "sw.js"), "fixture worker");
  const writeMap = date => writeFileSync(join(dist, "sitemap.xml"),
    `<urlset><url><loc>https://pdf.afeiii.com/</loc><lastmod>${date}</lastmod></url></urlset>`);
  writeMap("2026-01-01");
  const previous = build();
  writeMap("2026-01-02");
  const current = build();
  const sha = file => createHash("sha256").update(readFileSync(join(dist, file))).digest("hex");
  assert.equal(current.revision, revision);
  assert.equal(current.sw, sha("sw.js"));
  assert.equal(current.sitemap, sha("sitemap.xml"));
  assert.notEqual(current.sitemap, previous.sitemap);
});

test("fifteen canonical pages are crawlable and carry consistent modification dates", () => {
  assert.equal(new Set(paths).size, 15);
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

test("Chinese navigation and every article lead to the right tools, including both image guides", () => {
  const { entries } = JSON.parse(readFileSync("data/tool-catalog.json", "utf8"));
  const pdfHome = 'href="https://pdf.afeiii.com/zh/"';
  for (const html of [home, read("about/index.html"), read("privacy/index.html"), read("terms/index.html")]) {
    assert.ok(html.includes(pdfHome));
    assert.ok(!html.includes('href="https://pdf.afeiii.com/"'));
  }
  const image = home.split('data-id="convert:image"')[1].split('data-id="')[0];
  assert.deepEqual([...image.matchAll(/class="related-guide" href="([^"]+)"/g)].map(m => m[1]),
    ["/guides/image-format-conversion/", "/guides/image-under-200kb/"]);
  for (const guide of guides) {
    const article = read(guide.path + "index.html");
    const destinations = Object.keys(guide.relatedTools).map(id => {
      const entry = entries.find(item => item.id === id);
      assert.ok(entry && entry.kind !== "guide", id);
      const card = home.split('data-id="' + id + '"')[1].split('data-id="')[0];
      assert.equal(card.split('href="' + guide.path + '"').length, 2, id + " → " + guide.path);
      assert.ok(article.includes('href="' + entry.url + '"'), guide.slug + " → " + id);
      return entry.url;
    });
    assert.ok(destinations.includes(guide.toolUrl), guide.slug);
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

test("Caddy only redirects the fifteen public index aliases, keeping queries", () => {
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
    ["merge-compress-pdf", ["1,145", "26,798", "17,250", "714 × 1010.4"], ["pdf-order", "pdf-strong"]],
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
  assert.doesNotMatch(resume, /开始空白/);
  assert.match(resume, /新建空白简历/);
  assert.match(resume, /使用示例简历/);
  for (const text of ["https://check.afeiii.com/status", "https://check.afeiii.com/redirects", "301", "200", "下载 JSON", "JSON Hero"]) assert.ok(report.includes(text), text);
  for (const [slug, anchor] of [["resume-create-export", "ats"], ["website-check-report", "redirect"]]) {
    assert.ok(read("guides/index.html").includes(`href="/guides/${slug}/#${anchor}"`));
  }
});

test("information pages distinguish local data, account records and external services", () => {
  const privacy = read("privacy/index.html");
  for (const term of ["IndexedDB", "30 分钟", "清除待导入文件", "JSON Hero", "90 天", "匿名操作统计", "DNT", "GPC", "https://check.afeiii.com/privacy-policy", "https://resume.afeiii.com/privacy"]) assert.ok(privacy.includes(term), term);
  const feedback = privacy.match(/<section id="feedback">([\s\S]*?)<\/section>/)?.[1] ?? "";
  for (const term of ["90 天", "邮件副本", "删除反馈", "support@afeiii.com"]) assert.ok(feedback.includes(term), term);
  for (const path of paths) {
    const html = read(path + "index.html");
    assert.ok(!html.includes("static.cloudflareinsights.com/beacon.min.js"), path);
    assert.equal(/<template data-afeiii-analytics="[a-f0-9]{32}"><\/template>/i.test(html),
      process.env.CF_WEB_ANALYTICS_TOKEN !== "", path);
  }
  assert.ok(privacy.includes("同一个开关"));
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

test("advertising is conditional and disabled on every public page", () => {
  const privacy = read("privacy/index.html");
  for (const term of ['id="advertising"', "Google AdSense", "第三方", "Cookie", "撤回", "https://myadcenter.google.com/", "https://policies.google.com/technologies/partner-sites"]) {
    assert.ok(privacy.includes(term), term);
  }
  for (const path of paths) {
    assert.doesNotMatch(read(path.slice(1) + "index.html"), /adsbygoogle|google-adsense-account|ca-pub-\d+|googlesyndication\.com/i);
  }
});

test("future placement review lists only the five previously reviewed guides", () => {
  const scope = readFileSync("AD-PLACEMENT.md", "utf8");
  const candidates = [...scope.matchAll(/^- (\/\S+)/gm)].map(match => match[1]);
  assert.equal(candidates.length, 5);
  assert.deepEqual(candidates.sort(), [
    "/guides/image-format-conversion/", "/guides/merge-compress-pdf/", "/guides/json-formatting/",
    "/guides/resume-create-export/", "/guides/website-check-report/",
  ].sort());
});

test("home offers case findings before tools and omits retired features", () => {
  assert.doesNotMatch(home, /remove-restrictions|移除限制/);
  const section = home.slice(home.indexOf('class="guide-home"'), home.indexOf('id="tools"'));
  for (const g of guides) assert.ok(section.includes(g.question), g.slug);
  assert.match(section, /26,798/);
});
test("image comparison includes a photo, interface text and quality controls", () => {
  const article = read("guides/image-format-conversion/index.html");
  for (const term of ["NASA", "小字", "0.65", "0.92", "image-compare.png"]) assert.ok(article.includes(term), term);
});

test("five practical guides ship real examples, results and screenshots", () => {
  const cases = [
    ["pdf-text-ocr", "PDF 无法复制", ["text-layer.pdf", "scan-layer.pdf", "ocr-result.pdf"]],
    ["image-under-200kb", "图片压到200KB", ["earth-1280.png", "earth-q80.jpg"]],
    ["excel-csv-encoding", "CSV 乱码", ["orders-utf8.csv", "orders-bom.csv"]],
    ["mp4-no-sound", "MP4 没声音", ["video-only.mp4", "silent-track.mp4", "tone.mp4"]],
    ["word-pdf-layout", "Word 转 PDF 排版变了", ["page-break.docx", "page-break.pdf", "page-fixed.pdf"]],
  ];
  const { entries } = JSON.parse(readFileSync("data/tool-catalog.json", "utf8"));
  for (const [slug, query, files] of cases) {
    const html = read("guides/" + slug + "/index.html");
    assert.equal(search(entries, query)[0]?.id, "guide:" + slug, query);
    for (const file of files) {
      assert.ok(html.includes('href="/guides/examples/' + file + '" download'), file);
      const sample = readFileSync(join(root, "dist/guides/examples", file));
      assert.deepEqual(sample, readFileSync(join("public/guides/examples", file)));
      if (!file.endsWith(".docx")) {
        assert.ok(html.includes(sample.length.toLocaleString("en-US")), file + " byte count");
      }
    }
    const shots = [...html.matchAll(/<img src="(\/guides\/images\/[^"]+.png)" width="(\d+)" height="(\d+)" alt="([^"]+)"/g)];
    assert.ok(shots.length >= 1, slug);
    for (const [, src, width, height] of shots) {
      const png = readFileSync(join(root, "dist", src));
      assert.equal(png.readUInt32BE(16), Number(width));
      assert.equal(png.readUInt32BE(20), Number(height));
    }
    assert.ok(html.includes('id="faq"') && html.includes('<details>'), slug);
  }
  const bytes = name => readFileSync(join(root, "dist/guides/examples", name));
  assert.equal(bytes("page-break.docx").toString("ascii", 0, 2), "PK");
  assert.ok(bytes("earth-1280.png").length > 200000);
  assert.ok(bytes("earth-q80.jpg").length <= 200000);
  assert.match(bytes("orders-utf8.csv").toString(), /00127,杭州,2026-12-03,"到货,待签收"/);
  for (const [name, pages] of [["page-break.pdf", 2], ["page-fixed.pdf", 1]]) {
    assert.equal(bytes(name).toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, pages);
  }
  assert.deepEqual(bytes("orders-bom.csv"), Buffer.concat([Buffer.from([239,187,191]), bytes("orders-utf8.csv")]));
  for (const file of ["video-only.mp4", "silent-track.mp4", "tone.mp4"]) {
    const mp4 = bytes(file);
    assert.ok(mp4.includes("vide"));
    assert.equal(mp4.includes("soun"), file !== "video-only.mp4");
  }
});

test("PDF and JSON guides match the current tools and expose the next step", () => {
  const pdf = read("guides/merge-compress-pdf/index.html");
  const json = read("guides/json-formatting/index.html");
  assert.match(pdf, /https:\/\/tools\.afeiii\.com\/image-to-pdf/);
  assert.match(pdf, /https:\/\/pdf\.afeiii\.com\/zh\/image-to-pdf/);
  assert.match(pdf, /页面模式.{0,55}页码框/);
  assert.match(pdf, /仍要下载/);
  assert.match(json, /第 3 行第 3 列/);
  assert.doesNotMatch(json, /同时提示检查语法和数字范围/);
  const visible = home.split('class="guide-home"')[1].split("<details>")[0];
  for (const name of ["merge-compress-pdf", "json-formatting"]) {
    assert.ok(visible.includes('href="/guides/' + name + '/"'));
  }
});
