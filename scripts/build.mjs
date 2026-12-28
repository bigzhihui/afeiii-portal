import { mkdir, readFile, writeFile, cp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { sites as links, statusUrl, supportEmail } from "./site-links.mjs";
import { versionOutput } from "./version-assets.mjs";
import { renderCatalog } from "./catalog.mjs";
import { guides, guideHomeSection, guideIndex, guideArticle, screenshot } from "./guides.mjs";

const catalog = JSON.parse(await readFile(new URL("../data/tool-catalog.json", import.meta.url), "utf8"));
const origin = new URL(links.portal.home).origin;
const sites = [
  {
    ...links.pdf,
    task: "合并材料时，可为每份 PDF 指定页码。只交附件第 1、2、5 页，就在附件的页码框填 1-2, 5。",
    badge: "浏览器本地处理",
  },
  {
    ...links.convert,
    task: "上传时提示格式不支持，先查允许的后缀。照片要转 JPG，透明图标则优先保留 PNG。",
    badge: "免注册 · 本地转换",
  },
  {
    ...links.tools,
    task: "接口返回一整行数据，用 JSON 格式化展开。要找两次返回值的差别，用 JSON 对比。",
    badge: "多数本地处理 · 翻译含外部入口",
  },
  {
    ...links.resume,
    task: "换岗位时先复制一份简历，分别调整项目顺序。投递前打开导出的 PDF，检查分页和联系方式。",
    badge: "ATS 免登录 · 编辑需账号",
  },
  {
    ...links.check,
    task: "换域名后打不开，先查 DNS 指向。能连接却提示证书错误，再核对证书覆盖的主机名。",
    badge: "公开网址检测",
  },
];
const nav = `<nav class="footer-sites" aria-label="十三月工具导航"><a href="/">${links.portal.name}</a>${Object.values(links).filter(site => site !== links.portal).map(site => `<a href="${site.href}" target="_blank" rel="noopener noreferrer">${site.name}</a>`).join("")}</nav>`;
const footer = (showSites) => `<footer class="footer"><div class="wrap">${showSites ? nav : ""}<div class="footer-row"><span>© ${new Date().getFullYear()} 十三月 · afeiii.com</span><nav aria-label="网站信息"><a href="/guides/">使用指南</a><a href="/about/">关于</a><a href="${links.portal.privacy}">隐私说明</a><a href="/terms/">使用条款</a><a href="mailto:${supportEmail}">联系反馈</a><a href="${statusUrl}">服务状态</a><a href="https://github.com/bigzhihui/afeiii-portal">本站源码</a></nav></div><p>基于开源工具构建，各项目保留原作者署名与许可证。具体功能及数据处理方式以各站说明为准。</p></div></footer>`;
const token =
  process.env.CF_WEB_ANALYTICS_TOKEN ?? "1de4c686fa1e40889ff348db015c2e5f";
if (token && !/^[a-f0-9]{32}$/i.test(token))
  throw Error("Invalid public Cloudflare Web Analytics token");
const beacon = token
  ? `<template data-afeiii-analytics="${token}"></template>`
  : "";
// 更新对应页面的正文或主要入口时维护日期，构建时间不参与计算。
const modified = new Map([
  ["/", "2026-12-28"],
  ["/about/", "2026-12-22"],
  ["/privacy/", "2026-12-28"],
  ["/terms/", "2026-12-22"],
  ["/guides/", "2026-12-28"],
  ...guides.map(g => [g.path, g.modified]),
]);
function page(title, description, path, body, script = false, article = null) {
  body = body.replace(/<a\b[^>]*href="https:\/\/(?:pdf|tools|convert|resume|check)\.afeiii\.com(?:\/[^"\s]*)?"[^>]*>/g, (tag) => {
    const clean = tag.replace(/\s(?:target|rel)="[^"]*"/g, "");
    return `${clean.slice(0, -1)} target="_blank" rel="noopener noreferrer"${/\stitle=/.test(clean) ? "" : ' title="在新标签页打开"'}>`;
  });
  const schema = article
    ? { "@context": "https://schema.org", "@type": "Article", headline: title, description, mainEntityOfPage: `${origin}${path}`, image: `${origin}${article.image}`, datePublished: article.published, dateModified: article.modified, author: { "@type": "Organization", name: "十三月维护者", url: `${origin}/about/` }, publisher: { "@type": "Organization", name: "十三月", url: origin } }
    : { "@context": "https://schema.org", "@type": path === "/" ? "WebSite" : "WebPage", name: path === "/" ? "十三月" : title, url: `${origin}${path}`, description, dateModified: modified.get(path) };
  return `<!doctype html><html lang="zh-CN"><head><link rel="stylesheet" href="/engagement/feedbackfin.css"><script defer src="/engagement/feedbackfin.js"></script><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · 十三月</title><meta name="description" content="${description}"><link rel="canonical" href="${origin}${path}"><meta property="og:type" content="${article ? "article" : "website"}"><meta property="og:title" content="${title} · 十三月"><meta property="og:description" content="${description}"><meta property="og:url" content="${origin}${path}"><meta name="theme-color" content="#f6f5ef"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css">${script ? '<link rel="stylesheet" href="/catalog.css">' : ""}<script type="application/ld+json">${JSON.stringify(schema)}</script>${script ? '<script type="module" src="/app.js"></script>' : ""}</head><body><a class="skip" href="#main">跳到主要内容</a><header><div class="wrap topbar"><a class="brand" href="/" aria-label="十三月首页"><span class="brand-mark" aria-hidden="true">13</span><span>十三月<small>AFEIII.COM</small></span></a><nav class="topnav" aria-label="主导航">${path === "/" ? "" : '<a href="/#tools">全部工具</a>'}<a href="/guides/"${path === "/guides/" ? ' aria-current="page"' : ""}>使用指南</a><a class="about-link" href="/about/">关于十三月</a><a class="status-link" href="${statusUrl}">服务状态 ↗</a></nav></div></header>${body}${footer(path !== "/")}${beacon}</body></html>`;
}
const siteLinks = sites
  .map(
    (s) =>
      `<a class="site-link" href="${s.href}"><span class="site-link-title">${s.name}<span aria-hidden="true">↗</span></span><span class="site-task">${s.task}</span><span class="site-link-note">${s.badge}</span></a>`,
  )
  .join("");
const home = `<main id="main" class="wrap">
<section class="hero" aria-labelledby="hero-title">
  <div><h1 id="hero-title">十三月在线工具</h1><p>搜“图片转 PDF A4”找打印排版工具，搜“PDF 压缩后变大”看实测结果。</p></div>
  <div class="search-panel">
    <label for="tool-search">搜索工具</label>
    <div class="search-box"><span aria-hidden="true">⌕</span><input id="tool-search" type="search" placeholder="PDF 压缩、JSON 对比、图片转换…" autocomplete="off" aria-controls="tool-list" aria-describedby="search-local"><kbd aria-hidden="true">/</kbd></div>
    <div class="search-feedback" id="search-feedback" hidden><span id="search-summary" role="status" aria-live="polite" aria-atomic="true"></span><span aria-hidden="true">·</span><a id="view-results" href="#search-result">查看结果</a></div>
    <nav class="search-shortcuts" aria-label="常用工具"><a href="https://pdf.afeiii.com/zh/merge-pdf">合并 PDF</a><a href="https://tools.afeiii.com/image-to-pdf">图片转 PDF 与 A4 排版</a><a href="https://convert.afeiii.com/image/">图片转换</a><a href="https://tools.afeiii.com/json-prettify">JSON 格式化</a></nav>
    <p class="search-local" id="search-local">搜索词仅在当前浏览器处理。</p>
  </div>
</section>
${guideHomeSection()}
<section id="tools" aria-labelledby="tools-title">
  <div class="section-head"><h2 id="tools-title">全部工具</h2><button class="text-button" id="clear-search">重置筛选</button></div>
  <div class="catalog-controls">
    <div class="filters" role="group" aria-label="按用途筛选"><button data-filter="all" aria-pressed="true">全部</button><button data-filter="documents" aria-pressed="false">PDF 与文档</button><button data-filter="media" aria-pressed="false">图片与音视频</button><button data-filter="development" aria-pressed="false">开发与网站</button><button data-filter="career" aria-pressed="false">求职简历</button></div>
    <label class="site-filter" for="site-filter">所属站点<select id="site-filter"><option value="all">全部站点与指南</option><option value="pdf">PDF 工具</option><option value="tools">开发工具箱</option><option value="convert">格式转换</option><option value="resume">在线简历</option><option value="check">网站检测</option><option value="portal">使用指南</option></select></label>
  </div>
  ${renderCatalog(catalog)}
</section>
<section class="site-directory" aria-labelledby="sites-title">
  <div class="section-head"><h2 id="sites-title">这件事用哪个工具？</h2></div>
  <nav class="site-links" aria-label="工具站导航">${siteLinks}</nav>
  <p class="processing-note">PDF 合并、格式转换和多数开发工具在浏览器处理，首次使用可能需要下载引擎。PDF 翻译提供第三方翻译入口，使用外部服务前请确认文件可以交给对方处理。<a href="https://resume.afeiii.com/ats-checker">ATS 检查无需登录</a>，导入编辑器后简历保存到账号。网站检测由服务器访问公开网址。<a href="/privacy/">数据处理说明 →</a></p>
</section>
</main>`;
const articles = {
  about: {
    title: "关于十三月",
    intro: "十三月是独立维护的中文工具站。这里介绍工具入口如何整理、教程里的数字从哪里来，以及遇到问题怎样联系维护者。",
    sections: [
      [
        "从一个具体问题找工具",
        '桌面上有三份要交的材料，可以在<a href="/#tools">工具目录</a>里找“PDF 合并”。如果文件明明很小，压完却大了，试着搜“PDF 压缩后变大”。这次会找到一篇教程，里面有两份可以下载的样例。',
        screenshot("portal-search", 950, 759, "首页搜索 PDF 压缩后变大，结果是合并与压缩实测指南", "搜工具名可以直接开始操作。遇到异常时，试试描述现象，或从使用指南按步骤查找。"),
      ],
      [
        "教程里的数字从哪里来",
        '写<a href="/guides/merge-compress-pdf/#size-test">PDF 合并与压缩指南</a>时，我们用两份只有几行字的文件检查页序，合并后只有 1,145 字节。选了 Photon 平衡档，下载文件变成了 26,798 字节。我们又查了文字层和纸张大小，把这次不适合压缩的例子也留在了教程里。',
      ],
      [
        "我们维护哪些内容",
        '五个子站各有自己的工具和数据处理方式。主站整理中文名称、常见搜索词和使用入口，按实际操作编写<a href="/guides/">使用指南</a>。截图旁会说明用的样例和结果。涉及账号的演示使用虚构材料，实测数值只对应所列文件和当时的设置。',
      ],
      [
        "开源与署名",
        "工具箱基于 IT-Tools（GPL-3.0），PDF 工具基于 BentoPDF（AGPL-3.0），简历站基于 Reactive Resume（MIT），网站检测基于 Web-Check（MIT），格式转换基于 VERT（AGPL-3.0）。感谢原项目作者和贡献者。本站维护中文界面、工具适配和使用说明。源码和许可信息请查看对应项目及版本。",
      ],
      [
        "功能与限制",
        "工具入口已上线。支持格式不等于每个文件都成功；视频、复杂文档与大文件会受设备、浏览器或部署配置限制。重要文件请先备份，处理后检查输出。",
      ],
      [
        "联系反馈",
        `可打开“反馈问题”或写信给 ${supportEmail}。比如“桌面 Chrome 打开图片转换，选择透明 PNG 转 JPG，下载后背景变白了”。请说明期望看到的结果，保留错误提示即可，不要附上简历、证件或带登录信息的链接。`,
      ],
    ],
  },
  privacy: {
    title: "隐私说明",
    intro: "在十三月搜索工具、处理文件、保存简历或检测网站时，数据去哪里？这里按操作说明保存位置、清理方法和反馈用途。",
    sections: [
      [
        "主站搜索和本地处理",
        '主站的搜索词和分类筛选在浏览器里处理。打开工具后，浏览器会向对应站点请求页面。PDF 合并、图片转换和 JSON 格式化在本机运行，加载页面、字体或转换引擎仍会联网。部分工具会保留输入，例如 JSON 格式化刷新后可能恢复原文。共用电脑上请清空输入，必要时清除对应子站的站点数据。',
      ],
      [
        "简历检查、暂存和账号保存",
        '仅使用<a href="https://resume.afeiii.com/ats-checker">ATS 检查器</a>时，PDF 和职位描述在浏览器内比对，不会在账号中创建简历。选择“导入简历并编辑”后，已登录用户会开始导入，解析出的简历内容会提交到服务器并保存到账号。',
        "",
        "resume",
      ],
      [
        "未登录就点了导入，原件在哪里？",
        '原始 PDF 会暂存到当前浏览器中简历站的 IndexedDB，有效期 30 分钟。关掉标签页不会立刻删除。登录返回后会读取并移除暂存副本，再尝试导入。即使导入失败，副本也可能已移除，请自己保留原件。过期文件会在下次打开检查器或登录返回时清理。想提前清理，可在检查器点“清除待导入文件”，或清除 resume.afeiii.com 的站点数据。',
      ],
      [
        "删除简历和关闭分享",
        `清除浏览器数据不会删除账号中的文档。在“文档”里将简历移至垃圾箱后，可以恢复，或选择“立即删除”并确认。删除前请先导出备份。关闭公开链接无法收回他人已经下载的文件。删除账号也不会清除浏览器中的待导入文件或单独提交的反馈。配置并使用简历站的 AI 功能时，必要的请求内容会发给所选服务商。详见<a href="${new URL(links.resume.privacy, links.resume.home).href}">简历站隐私说明</a>。`,
      ],
      [
        "检测网址和查看报告",
        `检测地址会发送给检测服务器，用于查询 DNS、证书或访问公开网页。检测结果不写入检测站业务数据库，网络和服务器日志可能包含 IP、访问时间、请求路径与错误信息。请勿提交带密码、令牌或私密参数的网址。“下载 JSON”保存在本机，“在线查看”会把报告发给第三方 JSON Hero。详见<a href="${new URL(links.check.privacy, links.check.home).href}">网站检测隐私说明</a>。`,
      ],
      [
        "反馈内容、保存期限和删除方式",
        `点击“发送反馈”后，问题类型、描述、选填邮箱、站点和工具标识及请求编号会发到 afeiii.com，用于排查、去重和回复。表单不会自动附上原文件。反馈队列按 90 天保留期清理，邮件副本受邮件服务保留规则约束。请勿粘贴密码、验证码、令牌或简历原文。需要查询或删除反馈，请联系 <a href="mailto:${supportEmail}">${supportEmail}</a>，说明站点、提交的大致时间和问题主题即可。`,
        screenshot("feedback", 520, 710, "反馈表单包含类型、问题描述、可选联系邮箱和默认关闭的本站统计开关", "邮箱可留空。下方的统计开关可以单独设置，发送反馈无需开启统计。"),
        "feedback",
      ],
      [
        "如何开关访问和匿名操作统计",
        '匿名操作统计与 Cloudflare 访问统计共用同一个开关，默认关闭。点击“隐私偏好”或“反馈问题”都能更改这个开关，无需提交反馈。取消勾选后停止后续上报，不影响工具使用。选择仅保存在当前浏览器的本站。旧版仅同意操作统计的用户需要重新选择。启用 DNT 或 GPC、无法保存偏好时，两种统计都保持关闭。',
      ],
      [
        "操作次数怎样计算",
        '开启后发送站点、工具、随机操作编号和操作阶段。主站只按图片、PDF 等固定类别统计搜索有无结果和结果点击。本站和子站也统计指南与工具间的链接点击，以及部分操作的开始、成功、失败、主动取消、压缩未变小和触发下载。不会跨站关联点击，不包含文件名、文件内容、搜索词、检测目标或私有网址，不使用用户标识或会话回放。去重摘要保留 24 小时，按北京时间汇总的次数最多保留 90 天。触发下载不代表文件已保存，操作次数也不能用作人数。',
      ],
      [
        "广告、Cookie 与选择权",
        '十三月主站和五个工具子站目前均未接入 Google AdSense，使用工具不需要同意广告。下文说明将来启用广告时的选择。同意访问和匿名操作统计不会授权广告。',
        "",
        "advertising",
      ],
      [
        "如果将来展示 Google 广告",
        '届时会在启用前更新相关页面的说明。Google 和其他第三方广告供应商可能接收 IP 地址、浏览器信息、所在页面网址和广告互动信息，使用 Cookie 或类似标识符投放广告、控制展示频率、衡量效果和防止欺诈。个性化广告可能参考你此前访问本站或其他网站的记录。非个性化广告也可能使用 Cookie。<a href="https://policies.google.com/technologies/partner-sites">了解 Google 如何使用合作伙伴网站的数据</a>。',
      ],
      [
        "怎样管理广告偏好",
        '你可以在 <a href="https://myadcenter.google.com/">Google 我的广告中心</a>关闭个性化广告，也可以在浏览器中限制或清除 Cookie。如果将来在需要征求同意的地区启用广告，我们会提供站内隐私选项，供你拒绝或撤回同意。Google 账号设置与站内同意选择分别管理。我们不会把工具输入、文件及文件名、检测目标、简历或反馈内容用作广告参数。',
      ],
      [
        "访问统计",
        token
          ? "只有同意本站统计后，主站才加载 Cloudflare Web Analytics，用于了解页面访问、来源与加载性能，不上传待处理文件，不使用统计 Cookie 或跨站广告标识。浏览器与 Cloudflare 会处理必要的请求信息。统计只能反映收到的浏览器事件，不能代表真实人数或任务完成量。"
          : "主站目前未启用浏览器访问统计。托管与网络服务仍会处理传输和安全所需的 IP、路径与浏览器信息。接入统计时会同步更新本说明，不采集文件内容、文件名、搜索输入或个人简历。",
      ],
      [
        "浏览器设置",
        `关闭统计后，托管服务仍需处理传输和安全所需的网络请求。各子站可能使用本地存储或必要登录 Cookie，清除站点数据可能会退出登录。`,
      ],
    ],
  },
  terms: {
    title: "使用条款",
    intro: "使用十三月工具前，请确认文件和网址的使用权限。这里说明如何核对输出、分享简历和使用外部服务，具体工具另有说明时请一并阅读。",
    sections: [
      [
        "使用与输出检查",
        "请使用你有权处理的文件和公开网址。重要文件先备份；下载后检查内容、页数、尺寸或时长。本站按当前状态提供功能，不保证所有格式、浏览器和设备兼容。",
      ],
      [
        "交付前用接收方的方式检查",
        '投递简历前，打开下载的 PDF，搜索自己的姓名，核对电话和分页。图片版简历肉眼能读，招聘系统却可能提取不到文字。<a href="/guides/resume-create-export/#ats">两种 PDF 的检测示例</a>说明了这种差异。可读性分数不保证通过筛选。分享在线链接前请确认访问权限，撤销链接无法收回已下载的副本。',
      ],
      [
        "哪些网址可以检测",
        '仅检测你有权检查的公网地址。比如排查自己网站的跳转，可以输入公开文章地址。不要粘贴密码重置链接、后台地址或带签名的临时下载地址。检测服务器会发起实际请求，报告只反映当次结果。<a href="/guides/website-check-report/#redirect">查看一次跳转的例子</a>。',
        screenshot("public-url", 635, 180, "网站响应检测输入框中填写本站公开域名 afeiii.com", "提交前先看一遍地址栏。只保留核对公开页面所需的部分。"),
      ],
      [
        "合理使用",
        "不要利用网站检测探测未经授权的目标、内网或敏感服务，不上传或传播违法内容。我们可能为维护服务稳定性限制请求、停用功能或更新软件。",
      ],
      [
        "开源与外部服务",
        "各开源项目遵循各自许可证，本站定制不改变其原有归属。第三方链接由对应运营者提供，跳转后请自行了解其条款与隐私政策。",
      ],
      ["联系", `功能异常或条款问题请联系 ${supportEmail}。`],
    ],
  },
};
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
await writeFile(
  "dist/index.html",
  page(
    "在线工具箱｜PDF 合并压缩、格式转换、JSON 格式化与网站检测",
    "按任务查找 PDF 合并与拆分、图片和音视频格式转换、JSON 对比、简历制作与网站检测工具。打开前可查看哪些操作在浏览器完成，哪些需要登录或联网检测。",
    "/",
    home,
    true,
  ),
);
for (const [key, a] of Object.entries(articles)) {
  await mkdir(`dist/${key}`, { recursive: true });
  await writeFile(
    `dist/${key}/index.html`,
    page(
      a.title,
      a.intro,
      `/${key}/`,
      `<main class="wrap" id="main"><article class="article"><span class="eyebrow">THIRTEEN MONTH</span><h1>${a.title}</h1><p>${a.intro}</p><p>更新于 <time datetime="${modified.get('/' + key + '/')}">${modified.get('/' + key + '/')}</time></p>${a.sections.map(([h, p, image = "", id]) => `<section${id ? ` id="${id}"` : ""}><h2>${h}</h2><p>${p}</p>${image}</section>`).join("")}</article></main>`,
    ),
  );
}
await mkdir("dist/guides", { recursive: true });
await writeFile(
  "dist/guides/index.html",
  page("工具使用指南｜PDF、图片、表格、视频与文档常见问题", "十篇实测指南，附操作截图和可下载的样例。排查 PDF 无法复制、图片超过 200 KB、CSV 乱码、视频无声、Word 分页、JSON 报错、简历导出和网站访问问题。", "/guides/", guideIndex()),
);
for (const guide of guides) {
  await mkdir(`dist/guides/${guide.slug}`, { recursive: true });
  const body = guideArticle(guide);
  const image = body.match(/<img src="(\/guides\/images\/[^"]+)"/)?.[1];
  if (!image) throw Error(`Missing article image: ${guide.slug}`);
  await writeFile(
    `dist/guides/${guide.slug}/index.html`,
    page(guide.title, guide.description, guide.path, body, false, { image, published: guide.published, modified: guide.modified }),
  );
}
await writeFile(
  "dist/404.html",
  page(
    "页面未找到",
    "这个页面可能已移动。",
    "/404.html",
    '<main id="main" class="wrap article"><h1>这个页面还没找到。</h1><p>可以回到 <a href="/">工具首页</a>，从五个工具站继续。</p></main>',
  ),
);
await writeFile(
  "dist/robots.txt",
  `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,
);
await writeFile(
  "dist/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from(modified, ([path, date]) => `<url><loc>${origin}${path}</loc><lastmod>${date}</lastmod></url>`).join("")}</urlset>`,
);
await mkdir("dist/.well-known", { recursive: true });
await writeFile(
  "dist/.well-known/security.txt",
  `Contact: mailto:${supportEmail}\nExpires: 2027-10-19T00:00:00Z\nPreferred-Languages: zh, en\n`,
);
versionOutput("dist", ["dist"], ["search.mjs", "app.js", "style.css", "catalog.css"]);
let revision = "local";
try {
  revision = execFileSync(
    "git",
    [
      "-c",
      `safe.directory=${resolve(".")
        .replaceAll("\\", "/")
        .replace(/^[a-z]:/, (x) => x.toUpperCase())}`,
      "rev-parse",
      "HEAD",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ).trim();
} catch {}
await writeFile(
  "dist/build-info.json",
  JSON.stringify(
    {
      name: "十三月主站",
      revision,
      catalogEntries: catalog.entries.length,
      analytics: token ? "cloudflare-web-analytics" : "not-configured",
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);
console.log(
  `Built portal: homepage, information pages, ${guides.length} guides and guide index, sitemap, security contact and version marker. Analytics:`,
  token ? "enabled" : "not configured",
);
