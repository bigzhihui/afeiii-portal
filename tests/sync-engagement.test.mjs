import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { engagementCatalog, syncEngagement } from "../scripts/sync-engagement.mjs";

const data = JSON.parse(await readFile("data/tool-catalog.json", "utf8"));

test("standalone portal includes exactly the current allowlist", async () => {
  const active = JSON.parse(await readFile("public/engagement/catalog.json", "utf8"));
  assert.deepEqual(active, engagementCatalog(data));
  assert.equal(active.resume.privacy, "隐私说明");
  assert.equal(active.convert.image, "图片格式转换");
  assert.ok(!Object.hasOwn(active.pdf, "remove-restrictions"));
});

test("invalid page mappings and operation key collisions fail before generation", () => {
  const item = data.entries.find(e => e.id === "convert:image");
  for (const [id, path, reason] of [
    ["convert:image", "/unrelated/", /Unmapped/],
    ["convert:convert", "/convert/", /Reserved/],
    ["resume:image", "/image/", /Unmapped/],
  ]) {
    const entries = data.entries.map(e => e === item ? { ...item, id, url: "https://convert.afeiii.com" + path } : e);
    assert.throws(() => engagementCatalog({ ...data, entries }), reason);
  }
});

test("six-site check is read-only, repairs are explicit, shared assets include PDF localization and operation hooks", async t => {
  const workspace = await mkdtemp(join(tmpdir(), "afeiii-feedback-"));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const portal = join(workspace, "portal");
  const paths = ["portal/public", "tools/public", "bentopdf/public", "vert/static", "reactive-resume/apps/web/public", "web-check/public"];
  const dirs = paths.map(p => join(workspace, p, "engagement"));
  const pdf = dirs[2];
  const widget = await readFile("public/engagement/feedbackfin.js", "utf8");
  const style = await readFile("public/engagement/feedbackfin.css", "utf8");
  const usage = await readFile("engagement/usage.ts", "utf8");
  const hooks = ["tools/src", "bentopdf/src/js", "vert/src/lib", "reactive-resume/apps/web/src/lib", "web-check/src/client"];
  await mkdir(join(portal, "engagement"), { recursive: true });
  await writeFile(join(portal, "engagement/usage.ts"), usage);
  const versioner = await readFile("scripts/version-assets.mjs", "utf8");
  for (const path of paths) await mkdir(join(workspace, path, "../scripts"), { recursive: true });
  await writeFile(join(portal, "scripts/version-assets.mjs"), versioner);
  for (const path of hooks) await mkdir(join(workspace, path), { recursive: true });
  for (const dir of dirs) {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "catalog.json"), "{}\r\n");
    await writeFile(join(dir, "feedbackfin.js"), dir === dirs[0] ? widget : "old");
    await writeFile(join(dir, "feedbackfin.css"), dir === dirs[0] ? style : "old");
  }
  await writeFile(join(pdf, "NOTICE.txt"), "preserve me");
  await assert.rejects(syncEngagement(data, { portal }), /Outdated.*tools.*pdf.*resume/);
  assert.equal(await readFile(join(dirs[1], "feedbackfin.js"), "utf8"), "old");
  assert.equal(await readFile(join(pdf, "catalog.json"), "utf8"), "{}\r\n");
  const missing = join(dirs[3], "catalog.json");
  await unlink(missing);
  await syncEngagement(data, { portal, write: true });
  const content = await readFile(missing, "utf8");
  assert.deepEqual(JSON.parse(content), engagementCatalog(data));
  assert.ok((await readFile(join(pdf, "catalog.json"), "utf8")).includes("\r\n"));
  assert.match(widget, /الإبلاغ عن مشكلة/);
  assert.match(widget, /Report an issue/);
  assert.match(widget, /反馈问题/);
  assert.match(style, /text-align:\s*start/);
  for (const dir of dirs) {
    assert.equal(await readFile(join(dir, "feedbackfin.js"), "utf8"), widget);
    assert.equal(await readFile(join(dir, "feedbackfin.css"), "utf8"), style);
  }
  assert.equal(await readFile(join(workspace, "reactive-resume/apps/web/version-assets.mjs"), "utf8"), versioner);
  assert.equal(await readFile(join(workspace, "bentopdf/scripts/version-assets.mjs"), "utf8"), versioner);
  assert.equal(await readFile(join(pdf, "NOTICE.txt"), "utf8"), "preserve me");
  for (const path of hooks) {
    const source = await readFile(join(workspace, path, "afeiii-usage.ts"), "utf8");
    assert.equal(source.replaceAll("\t", "  ").replaceAll('"', "'"), usage);
  }
  const linksPath = join(workspace, hooks[2], "afeiii-links.json");
  const generated = await readFile(linksPath, "utf8");
  const links = JSON.parse(generated);
  assert.deepEqual(links.guides.filter(g => g.path === "/image/").map(g => g.href),
    ["https://afeiii.com/guides/image-format-conversion/", "https://afeiii.com/guides/image-under-200kb/"]);
  assert.equal(links.navigation.pdf.href, "https://pdf.afeiii.com/zh/");
  assert.equal(links.navigation.pdf.home, "https://pdf.afeiii.com/");
  for (const path of hooks) {
    const config = JSON.parse(await readFile(join(workspace, path, "afeiii-links.json"), "utf8"));
    assert.equal(config.portalPrivacy, "https://afeiii.com/privacy/");
    assert.equal(config.advertising, "https://afeiii.com/privacy/#advertising");
    assert.equal(config.supportEmail, "support@afeiii.com");
    assert.deepEqual(config.navigation, links.navigation);
  }
  await writeFile(linksPath, "{}");
  await assert.rejects(syncEngagement(data, { portal }), /convert\/afeiii-links\.json/);
  assert.equal(await readFile(linksPath, "utf8"), "{}");
  await writeFile(linksPath, generated);
  const serverHash = createHash("sha256").update(content).digest("hex");
  await syncEngagement(data, { portal, serverHash });
  await assert.rejects(syncEngagement(data, { portal, serverHash: "old" }), /Receiver catalog differs/);
  await writeFile(join(pdf, "feedbackfin.css"), "stale");
  await writeFile(join(workspace, hooks[0], "afeiii-usage.ts"), "stale");
  await assert.rejects(syncEngagement(data, { portal }), /tools.*afeiii-usage\.ts.*pdf.*feedbackfin\.css/);
  assert.equal(await readFile(join(pdf, "feedbackfin.css"), "utf8"), "stale");
});
