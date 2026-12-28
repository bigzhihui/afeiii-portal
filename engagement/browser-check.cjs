/* Shared-component contract tests, not a substitute for each application's workflow tests. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(path.resolve(__dirname, '../../tools/node_modules/@playwright/test'));
const source = path.resolve(__dirname, '../public/engagement');
const hosts = ['afeiii.com', 'tools.afeiii.com', 'pdf.afeiii.com', 'convert.afeiii.com', 'resume.afeiii.com', 'check.afeiii.com'];
const secret = 'PRIVATE_FILE_RESUME_INPUT_TOKEN_8472';
const fixture = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/engagement/feedbackfin.css"><script defer src="/engagement/feedbackfin.js"></script></head><body><main><h1>组件隔离验收</h1><label>私有测试输入<input value="${secret}"></label></main></body></html>`;

async function checkConsent(context, page, bodies) {
  const box = '.feedbackfin-preference input';
  const before = () => bodies.filter(b => b.data.phase).length;
  const start = p => p.evaluate(() => document.dispatchEvent(new CustomEvent('afeiii:usage', {
    detail: { id: crypto.randomUUID(), phase: 'start', tool: 'home' },
  })));
  const other = await context.newPage();
  await other.goto(page.url());
  await other.locator('[data-feedbackfin-button]').click();
  assert.equal(await other.locator(box).isChecked(), true);
  await other.waitForLoadState('networkidle');
  const n = before();
  await page.locator(box).uncheck();
  await start(other);
  await other.waitForLoadState('networkidle');
  assert.equal(before(), n, 'a second tab must stop immediately on revocation');
  assert.equal(await other.locator(box).isChecked(), false);
  await page.locator(box).check();
  await other.waitForFunction(selector => document.querySelector(selector).checked, box, {timeout:3000});
  await other.evaluate(() => localStorage.clear());
  await page.waitForFunction(selector => !document.querySelector(selector).checked, box, {timeout:3000});
  await start(page);
  await page.waitForLoadState('networkidle');
  assert.equal(before(), n, 'consent changes do not replay earlier page views');
  await other.goto('https://convert.afeiii.com/');
  await other.locator('[data-feedbackfin-button]').click();
  await page.locator(box).check();
  assert.equal(await other.locator(box).isChecked(), false, 'no consent shared between origins');
  await page.locator(box).uncheck();
  await other.close();

  // An unavailable registry must leave the opt-out reachable and never send a guessed tool.
  const offline = await context.newPage();
  await offline.route('**/engagement/catalog.json', r => r.fulfill({status:503, body:'{}'}));
  await offline.addInitScript(() => localStorage.setItem('afeiii-anonymous-usage', 'yes-v2'));
  await offline.goto(page.url());
  await offline.locator('[data-feedbackfin-button]').click({timeout:3000});
  await offline.locator(box).uncheck();
  assert.equal(await offline.evaluate(() => localStorage.getItem('afeiii-anonymous-usage')), 'no');
  await offline.locator('[name=message]').fill('离线时保留反馈内容');
  const count = bodies.length;
  await offline.locator('.feedbackfin-submit').click();
  await offline.getByRole('status').filter({hasText:'发送未确认'}).waitFor({timeout:3000});
  assert.equal(bodies.length, count);
  assert.equal(await offline.locator('[name=message]').inputValue(), '离线时保留反馈内容');
  await offline.unroute('**/engagement/catalog.json');
  await offline.locator('.feedbackfin-submit').click();
  await offline.getByRole('status').filter({hasText:'已收到反馈'}).waitFor({timeout:3000});
  assert.equal(bodies.length, count + 1);
  await offline.close();
}

async function checkSlowCatalog(context, bodies) {
  for (const revoke of [true, false]) {
    const tab = await context.newPage();
    let respond;
    const catalog = new Promise(resolve => { respond = resolve; });
    await tab.route('**/engagement/catalog.json', route => respond(route));
    await tab.goto('https://check.afeiii.com/status/' + secret);
    const route = await catalog;
    const before = bodies.length;
    await tab.locator('[data-feedbackfin-button]').click();
    const box = tab.locator('.feedbackfin-preference input');
    const run = () => tab.evaluate(secret => {
      const id = crypto.randomUUID();
      for (const phase of ['start', 'success', 'failure']) {
        document.dispatchEvent(new CustomEvent('afeiii:usage', {detail:{id, phase, tool:'scan', url:secret}}));
      }
    }, secret);
    await box.uncheck();
    await run(); // must not retain events from before opt-in
    await box.check();
    await run();
    if (revoke) {
      await box.uncheck();
      await box.check(); // must not restore events from before revocation
    }
    assert.equal(bodies.length, before);
    await route.fulfill({contentType:'application/json', path:path.join(source, 'catalog.json')});
    await tab.waitForLoadState('networkidle');
    const received = bodies.slice(before);
    assert.deepEqual(received.map(b => b.data.phase).sort(), revoke ? [] : ['start','success'],
      'a slow registry must keep only the operations covered by uninterrupted consent');
    assert.ok(received.every(b => b.data.tool === 'scan' && !JSON.stringify(b).includes(secret)));
    await box.uncheck();
    await tab.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  let checks = 0;
  try {
    for (const width of [1440, 375]) for (const host of hosts) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      const bodies = [];
      let feedbackStatus = 500;
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));
      await context.route('**/*', async route => {
        const request = route.request(); const url = new URL(request.url());
        if (url.pathname.startsWith('/engagement/v1/')) {
          const data = request.postDataJSON(); bodies.push({url:url.pathname, data, headers:request.headers()});
          const status = url.pathname.endsWith('/events') ? 200 : feedbackStatus;
          return route.fulfill({status, contentType:'application/json', headers:{'Access-Control-Allow-Origin': 'https://' + host}, body:JSON.stringify(status < 400 ? {received:true,id:data.id} : {error:'模拟服务失败'})});
        }
        if (url.pathname.startsWith('/engagement/')) {
          const filename = path.basename(url.pathname);
          const type = filename.endsWith('.js') ? 'text/javascript' : filename.endsWith('.css') ? 'text/css' : 'application/json';
          return route.fulfill({status:200, contentType:type, body:fs.readFileSync(path.join(source, filename))});
        }
        return route.fulfill({status:200, contentType:'text/html', headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://afeiii.com; form-action 'none'"}, body:fixture});
      });
      const [pagePath, feedbackKey, expectedEntries] = {
        'resume.afeiii.com': width === 375
          ? ['/ats-checker?name=' + secret, 'ats-checker', []]
          : ['/resume/' + secret, 'other', []],
        'check.afeiii.com': width === 375
          ? ['/ssl/' + secret, 'ssl', []]
          : ['/check/' + secret, 'scan', []],
        'convert.afeiii.com': width === 375
          ? ['/image/?name=' + secret, 'image', ['image']]
          : ['/convert/?name=' + secret, 'convert', []],
      }[host] || ['/?query=' + secret, 'home', ['home']];
      await page.goto('https://' + host + pagePath);
      await page.getByRole('button', {name:'反馈问题', exact:true}).click();
      assert.equal(bodies.length, 0, 'default-off emits no analytics');
      await page.getByLabel('问题描述（必填）').fill('这是隔离验收的测试问题。');
      await page.getByRole('button', {name:'发送反馈', exact:true}).click();
      await page.getByRole('status').filter({hasText:'发送未确认'}).waitFor();
      assert.equal(await page.getByLabel('问题描述（必填）').inputValue(), '这是隔离验收的测试问题。');
      assert.equal(bodies[0].data.tool, feedbackKey);
      const firstId = bodies[0].data.id;
      feedbackStatus = 201;
      await page.getByRole('button', {name:'发送反馈', exact:true}).click();
      await page.getByRole('status').filter({hasText:'已收到反馈'}).waitFor();
      assert.equal(bodies[1].data.id, firstId, 'retry reuses id');
      await page.getByLabel('允许匿名操作统计', {exact:false}).check();
      if (host === 'tools.afeiii.com' && width === 1440) {
        await checkConsent(context, page, bodies);
        await page.locator('.feedbackfin-preference input').check();
        assert.equal(bodies.filter(b => b.data.phase === 'entry').length, 2, 'one entry per tab');
      }
      const site = hosts.indexOf(host);
      const tool = site === 3 ? 'convert' : site === 4 ? 'export' : site === 5 ? 'scan' : 'home';
      await page.evaluate(({tool,secret}) => {
        const id = crypto.randomUUID();
        for (const phase of ['entry','entry','start','start','success','success','download','download']) document.dispatchEvent(new CustomEvent('afeiii:usage', {detail:{id,phase,tool,filename:secret,content:secret,url:location.href}}));
      }, {tool,secret});
      await page.waitForTimeout(150);
      assert.ok(bodies.some(item=>item.data.phase==='success' && item.data.tool === tool));
      const entries = bodies.filter(item => item.data.phase === 'entry');
      if (host === 'tools.afeiii.com' && width === 1440) expectedEntries.push('home');
      assert.deepEqual(entries.map(item => item.data.tool), expectedEntries, host + ' page entry policy');
      for (const phase of ['start', 'success', 'download']) {
        assert.equal(bodies.filter(item => item.data.phase === phase).length, 1, phase);
      }
      assert.ok(!JSON.stringify(bodies).includes(secret), 'no input, file name, private path, query or referrer');
      assert.ok(bodies.every(item=>!item.headers.referer));
      const count = bodies.length;
      await page.getByLabel('允许匿名操作统计', {exact:false}).uncheck();
      await page.evaluate(tool => document.dispatchEvent(new CustomEvent('afeiii:usage', {detail:{id:crypto.randomUUID(),phase:'start',tool}})), tool);
      await page.waitForTimeout(100);
      assert.equal(bodies.length, count, 'revocation stops new events');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      if (process.env.SCREENSHOTS && host === 'afeiii.com') {
        fs.mkdirSync(process.env.SCREENSHOTS, {recursive:true});
        await page.screenshot({path:path.join(process.env.SCREENSHOTS, 'feedback-' + width + '.png')});
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog').evaluate(el=>el.open), false);
      assert.equal(await page.getByRole('button', {name:'反馈问题', exact:true}).evaluate(el=>el===document.activeElement), true);
      if (host === 'check.afeiii.com' && width === 1440) await checkSlowCatalog(context, bodies);
      checks++;
      await context.close();
    }
    for (const signal of ['doNotTrack', 'globalPrivacyControl', 'storageUnavailable']) {
      const context = await browser.newContext();
      const page = await context.newPage();
      let posts = 0;
      await context.addInitScript(signal => {
        localStorage.setItem('afeiii-anonymous-usage', 'yes-v2');
        if (signal === 'storageUnavailable') {
          Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('Blocked', 'SecurityError'); }});
        } else {
          Object.defineProperty(navigator, signal, {value:signal==='doNotTrack'?'1':true});
        }
      }, signal);
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (route.request().method()==='POST') {
          if (url.pathname.endsWith('/events')) posts++;
          return route.fulfill({status:200, json:{received:true, id:route.request().postDataJSON().id}});
        }
        if (url.pathname.startsWith('/engagement/')) {
          const filename=path.basename(url.pathname);
          return route.fulfill({status:200,contentType:filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':'application/json',body:fs.readFileSync(path.join(source,filename))});
        }
        return route.fulfill({status:200,contentType:'text/html',body:fixture});
      });
      await page.goto('https://afeiii.com/');
      await page.getByRole('button',{name:'反馈问题',exact:true}).click();
      assert.ok(await page.getByLabel('允许匿名操作统计',{exact:false}).isDisabled());
      await page.evaluate(()=>document.dispatchEvent(new CustomEvent('afeiii:usage',{detail:{id:crypto.randomUUID(),phase:'start',tool:'home'}})));
      await page.waitForTimeout(100);
      await page.locator('[name=message]').fill('关闭统计仍可提交反馈');
      await page.locator('.feedbackfin-submit').click();
      await page.getByRole('status').filter({hasText:'已收到反馈'}).waitFor({timeout:3000});
      assert.equal(posts,0,signal+' overrides stored opt-in');
      await context.close();
    }
    console.log(JSON.stringify({shared_component_cases:checks, privacy_signal_cases:2, storage_blocked:true, slow_catalog_cases:2, desktop:1440, mobile:375, privacy:'passed', http_failure_and_retry:'passed', production:false}));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
