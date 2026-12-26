import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { guides } from "../scripts/guides.mjs";

const catalog = JSON.parse(readFileSync("public/engagement/catalog.json", "utf8"));
const { entries } = JSON.parse(readFileSync("data/tool-catalog.json", "utf8"));
const script = readFileSync("public/engagement/feedbackfin.js", "utf8");
const resolver = script.slice(script.indexOf("function toolAtPath"), script.indexOf("async function post"));
const lookup = (site, path, registry = catalog) => {
  const location = new URL(path, "https://afeiii.com");
  const lang = location.pathname.startsWith("/zh/") ? "zh" : "en";
  return vm.runInNewContext(resolver + "toolAtPath()", {
    location, site, catalog: registry, document: { documentElement: { lang } },
  });
};

test("feedback attributes each public guide without sending private URL parts", () => {
  for (const { slug, path } of guides) {
    assert.equal(lookup("portal", path + "?private=value#section"), slug);
    assert.equal(lookup("portal", path.slice(0, -1)), slug);
    assert.equal(lookup("portal", "/other/" + slug), "other");
    assert.equal(lookup("portal", "/" + slug), "other");
  }
  assert.equal(lookup("portal", "/"), "home");
  assert.equal(lookup("portal", "/guides/"), "guides");
  for (const path of ["/guides/unknown/", "/guides/private/path/", "/guides/home", "/guides/about"]) {
    assert.equal(lookup("portal", path), "other");
  }
});

test("each search destination resolves to its registered key and current name", () => {
  for (const { id, site, url, name } of entries) {
    const key = ["resume:editor", "check:website"].includes(id) ? "home" : id.split(":")[1];
    assert.equal(lookup(site, url + "?input=private#value"), key, id);
    assert.equal(catalog[site][key], key === "home" ? "首页" : name, id);
  }
  assert.equal(catalog.convert.convert, "文件转换");
  assert.equal(catalog.resume.export, "简历导出");
  assert.equal(catalog.check.scan, "网站检测");
  assert.ok(!Object.hasOwn(catalog.pdf, "remove-restrictions"));
});

test("a complete registry alone cannot turn a result or an information page into an operation", () => {
  for (const key of ["image", "audio", "document", "video"]) {
    assert.equal(lookup("convert", "/" + key + "/", { convert: { [key]: key } }), key);
  }
  assert.equal(lookup("convert", "/convert/?file=private"), "convert");
  assert.equal(lookup("convert", "/converted/"), "other");
  assert.equal(lookup("resume", "/ats-checker", { resume: { "ats-checker": "ATS" } }), "ats-checker");
  assert.equal(lookup("resume", "/privacy/"), "privacy");
  assert.equal(lookup("resume", "/dashboard/private/ats-checker"), "other");
  assert.equal(lookup("resume", "/export"), "other");
  assert.equal(lookup("pdf", "/zh/merge-pdf.html"), "merge-pdf");
  assert.equal(lookup("pdf", "/zh/remove-restrictions"), "other");
});

test("check results use only the fixed check or category, never the target", () => {
  for (const { site, id } of entries.filter(e => e.site === "check" && e.id !== "check:website")) {
    const key = id.split(":")[1];
    assert.equal(lookup(site, "/" + key + "/private.example%2Forders?x=secret#token"), key);
  }
  assert.equal(lookup("check", "/check/private.example/path"), "scan");
  assert.equal(lookup("check", "/private.example/ssl"), "other");
  assert.equal(lookup("check", "/unknown/anything"), "other");
  assert.equal(lookup("check", "/ssl/not-public", { check: { home: "首页" } }), "other");
});

test("public information and collection pages use dedicated labels, never the homepage", () => {
  const expected = {
    portal: ["guides", "privacy", "about", "terms"],
    tools: ["about", "privacy", "support"],
    check: ["about", "privacy-policy", "faq", "terms", "checks"],
    convert: ["formats", "privacy", "terms", "contact", "about"],
    pdf: ["about", "privacy", "terms", "faq", "contact", "pdf-editor", "pdf-converter",
      "pdf-security", "pdf-merge-split", "tools", "compress-pdf-for-email",
      ...["100kb", "200kb", "500kb", "1mb", "2mb"].map(size => "compress-pdf-to-" + size)],
  };
  for (const [site, keys] of Object.entries(expected)) {
    for (const key of keys) {
      assert.equal(lookup(site, "/" + key + "/?query=secret#intro"), key, site + "/" + key);
      assert.ok(catalog[site][key] && catalog[site][key] !== "首页");
    }
  }
  assert.equal(lookup("pdf", "/zh/"), "home");
  assert.equal(lookup("pdf", "/zh/privacy.html"), "privacy");
  assert.equal(lookup("pdf", "/private/person/merge-pdf"), "other");
  assert.equal(lookup("pdf", "/account/merge-pdf"), "other");
  assert.equal(lookup("check", "/privacy"), "privacy");
  assert.notEqual(catalog.check.privacy, catalog.check["privacy-policy"]);
  for (const site of Object.keys(catalog)) {
    assert.equal(lookup(site, "/home"), "other");
    assert.equal(lookup(site, "/unregistered"), "other");
    assert.ok(catalog[site].other);
  }
});
