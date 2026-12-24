import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { guides } from "../scripts/guides.mjs";

test("feedback attributes each public guide without sending private URL parts", () => {
  const catalog = JSON.parse(readFileSync("public/engagement/catalog.json"));
  const script = readFileSync("public/engagement/feedbackfin.js", "utf8");
  const resolver = script.slice(script.indexOf("function toolAtPath"), script.indexOf("async function post"));
  const lookup = path => vm.runInNewContext(resolver + "toolAtPath()", {
    location: new URL(path, "https://afeiii.com"), site: "portal", catalog,
  });
  for (const { slug, path } of guides) {
    assert.equal(lookup(path + "?private=value#section"), slug);
    assert.equal(lookup(path.slice(0, -1)), slug);
    assert.equal(lookup("/other/" + slug), "home");
  }
  for (const path of ["/", "/guides/", "/guides/unknown/", "/guides/private/path/"]) {
    assert.equal(lookup(path), "home");
  }
});
