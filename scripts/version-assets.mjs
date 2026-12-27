// Shared by catalog:sync. Each site builds from its own checkout, without the portal.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

// A change in a dependency must also invalidate the importing script.
export function fingerprints(root, extras = []) {
	const files = [];
	const names = new Map();
	for (const key of ["engagement/catalog.json", "engagement/feedbackfin.js", "engagement/feedbackfin.css", ...extras]) {
		let source = readFileSync(join(root, key), "utf8").replaceAll("\r\n", "\n");
		const dependency =
			key === "app.js" ? "search.mjs" : key === "engagement/feedbackfin.js" ? "engagement/catalog.json" : "";
		if (dependency) {
			if (!names.has(dependency) || !source.includes("/" + dependency)) throw new Error("Missing import " + dependency);
			source = source.replaceAll("/" + dependency, "/" + names.get(dependency));
		}
		const fileName = key.replace(/(\.\w+)$/, "-" + digest(source).slice(0, 12) + "$1");
		names.set(key, fileName);
		files.push({ source, fileName });
	}
	function rewrite(input) {
		let html = input;
		for (const [original, versioned] of names) {
			html = html.replaceAll('"/' + original + '"', '"/' + versioned + '"');
		}
		return html;
	}
	return { files, names, rewrite };
}

export function versionOutput(root, pages = [root], extras = []) {
	const { files, rewrite } = fingerprints(root, extras);
	for (const file of files) writeFileSync(join(root, file.fileName), file.source);
	let changed = 0;
	for (const folder of pages) {
		for (const item of readdirSync(folder, { recursive: true })) {
			if (!item.endsWith(".html")) continue;
			const path = join(folder, item);
			const html = readFileSync(path, "utf8");
			if (!html.includes("/engagement/feedbackfin.js")) continue;
			const output = rewrite(html);
			if (output.includes("/engagement/feedbackfin.")) throw new Error("Unversioned widget in " + path);
			writeFileSync(path, output);
			changed++;
		}
	}
	if (!changed) throw new Error("No feedback entries found in " + root);
	stamp(pages, process.env.SOURCE_COMMIT);
}

// Stamp final HTML, including the résumé server's separate prerender tree.
function stamp(folders, revision) {
	if (!revision) return;
	if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Invalid release revision");
	for (const folder of folders) {
		for (const item of readdirSync(folder, { recursive: true })) {
			if (!item.endsWith(".html")) continue;
			const path = join(folder, item);
			const html = readFileSync(path, "utf8");
			if (!html.includes("/engagement/feedbackfin-")) continue;
			const meta = '<meta name="afeiii-revision" content="' + revision + '">';
			if (!html.includes("</head>") || html.includes('name="afeiii-revision"')) throw new Error(path);
			writeFileSync(path, html.replace("</head>", meta + "</head>"));
		}
	}
}

// The release verifier reads a unique receipt before comparing mutable URLs.
// Generated only by a Pages build (or an explicitly identified rehearsal).
export function pagesRevision() {
	const sha = process.env.CF_PAGES_COMMIT_SHA;
	if (!sha) return "";
	if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid CF_PAGES_COMMIT_SHA");
	return sha;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [target, ...pages] = process.argv.slice(2);
	if (target === "--stamp") {
		stamp(pages, process.env.REVISION);
	} else if (target === "--pages") {
		const revision = pagesRevision();
		if (revision) {
			const sw = digest(readFileSync("dist/sw.js"));
			const sitemap = digest(readFileSync("dist/sitemap.xml"));
			writeFileSync("dist/afeiii-release-" + revision + ".json", JSON.stringify({ revision, sw, sitemap }));
		}
	} else {
		const extra = existsSync(join(target, "afeiii-analytics.js")) ? ["afeiii-analytics.js"] : [];
		versionOutput(target, [target, ...pages], extra);
	}
}
