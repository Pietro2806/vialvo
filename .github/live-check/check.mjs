// Runs against the published address: desktop, phone, installation and offline use.
/* global navigator -- used inside page.evaluate */
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, webkit, devices } from 'playwright';

const url = process.env.SITE_URL;
const swFile = process.env.SW_FILE ?? 'sw.js';
const version = (text) => text.match(/const VERSION = '([0-9a-f]+)'/)?.[1];
const worker = await readFile(swFile, 'utf8');
const expected = version(worker);
const ROUTES = ('dashboard wealth spending profile finance finance/recurring finance/categories finance/calendar finance/habits ' +
  'planning/reserve planning/budget planning/goals planning/property planning/business planning/risks tracking/checklist ' +
  'tracking/assets tracking/report tracking/assistant tracking/help tracking/log business business/bills business/indicators ' +
  'return return/transfer return/decide return/resilience return/cities return/arrival academy advisory advisory/requests ' +
  'advisory/diagnosis specialist specialist/clients specialist/pipeline specialist/agenda specialist/offers more').split(' ');
const results = [];
const must = (ok, label) => {
  if (!ok) {
    console.log(`::error title=Live check::${label}`);
    throw new Error(`FAIL ${label}`);
  }
  results.push(label);
  console.log(`ok ${label}`);
};

// The host takes a moment to serve a new push.
let served;
for (let i = 0; i < 60 && served !== expected; i++) {
  served = await fetch(`${url}sw.js`, { cache: 'no-store' }).then((r) => r.text()).then(version, () => undefined);
  if (served !== expected) await new Promise((done) => setTimeout(done, 10000));
}
must(served === expected, `address serves this build (${expected})`);

// Every file on the air is byte for byte the one that was pushed.
const files = ['./sw.js', ...JSON.parse(worker.match(/const FILES = (\[.*?\]);/)[1])];
const different = [];
for (const file of files) {
  const live = await fetch(new URL(file, url), { cache: 'no-store' });
  const local = await readFile(join(dirname(swFile), file));
  if (!live.ok || !local.equals(Buffer.from(await live.arrayBuffer()))) different.push(file);
}
must(different.length === 0, `${files.length} files identical to the pushed build ${different.slice(0, 3).join(', ')}`);

const manifest = await fetch(`${url}manifest.webmanifest`).then((r) => r.json());
const icons = await Promise.all(manifest.icons.map((i) => fetch(new URL(i.src, `${url}manifest.webmanifest`)).then((r) => r.status)));
must(manifest.name.startsWith('VIALVO') && manifest.display === 'standalone' && icons.every((s) => s === 200), `manifest and ${icons.length} icons`);

const problems = [];
const watch = (page, label) => {
  page.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${label}: ${m.text()}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(url) && problems.push(`${label}: external ${r.url()}`));
};

async function walk(page, label) {
  const bad = [];
  for (const route of ROUTES) {
    await page.goto(`${url}#/${route}`);
    await page.locator('main h1').first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => !document.querySelector('.loading'));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${route} overflows ${over}px`);
  }
  must(bad.length === 0, `${label}: ${ROUTES.length} screens without overflow ${bad.slice(0, 3).join(', ')}`);
}

// The main features, with the figures the sample data must produce.
async function features(page, label) {
  const at = (route) => page.goto(`${url}#/${route}`);
  const shows = async (testid, text) => {
    await page.waitForFunction(
      ([id, t]) => document.querySelector(`[data-testid="${id}"]`)?.textContent.includes(t),
      [testid, text],
      { timeout: 15000 },
    ).catch(() => must(false, `${label}: ${testid} shows ${text}`));
  };
  const add = () => page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await at('dashboard');
  await shows('net-worth', '$72,200');
  await shows('month-savings', '$1,170');
  await at('finance');
  await page.getByTestId('txn-new').click();
  await page.getByTestId('txn-name').fill('Farmacia');
  await page.getByTestId('txn-amount').fill('100');
  await add();
  await at('dashboard');
  await shows('month-savings', '$1,070');
  must(true, `${label}: net worth, and an expense reaches the summary`);
  await at('return');
  await shows('at-return', '$74,500');
  await at('return/transfer');
  await page.getByTestId('tx-amount').fill('10000');
  await shows('tax-agent', '$100');
  await shows('tax-digital', '$0');
  await at('planning/reserve');
  await page.getByTestId('reserve-target').fill('12');
  await shows('reserve-amount', '$34,560');
  await at('planning/property');
  await page.getByTestId('prop-price').fill('100000');
  await shows('prop-cash', '$35,000');
  await at('planning/business');
  await page.getByTestId('biz-edit').locator('summary').first().click();
  await page.getByTestId('biz-shock').fill('80');
  await shows('biz-breakeven', 'No se alcanza');
  must(true, `${label}: return, transfer, reserve, property and business calculations`);
  await at('tracking/checklist');
  await page.getByLabel('Fijar el objetivo de reserva de emergencia').check();
  await shows('check-progress', '3 de 16');
  await at('return/cities');
  await page.getByTestId('life-map').locator('li').nth(11).waitFor({ state: 'attached' }); // some rows are folded
  await at('dashboard');
  await page.getByTestId('home-score').click();
  await page.getByTestId('share-make').click();
  await page.getByTestId('share-image').waitFor();
  await at('tracking/report');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /CSV/ }).click()]);
  must((await file.failure()) === null, `${label}: checklist, life map, Freedom Score image and CSV download`);
}

async function use(page, label) {
  await page.goto(url);
  // If the first screen never comes, say what the browser was looking at instead of only timing out.
  await page.getByTestId('welcome-skip').click().catch(async (error) => {
    const seen = await page.evaluate(async () => ({
      url: location.href, title: document.title, text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
      stored: Object.keys(localStorage), workers: (await navigator.serviceWorker.getRegistrations()).length,
      scripts: [...document.scripts].map((s) => s.src.split('/').pop()),
    }));
    console.log(`::error title=Live check::${label}: no welcome screen. ${JSON.stringify({ ...seen, problems: problems.slice(0, 5) })}`);
    throw error;
  });
  await page.getByTestId('route-lead').waitFor();
  await page.getByTestId('nav-return').click();
  await page.getByTestId('monthly-cost').fill('2350');
  await page.getByTestId('runway').first().waitFor();
  await page.reload();
  must((await page.getByTestId('monthly-cost').inputValue()) === '2350', `${label}: calculates and keeps data after reload`);
  await page.goto(`${url}#/profile`);
  for (const lang of ['pt', 'en', 'es']) {
    await page.getByTestId('lang').selectOption(lang);
    await page.waitForFunction((l) => document.documentElement.lang === l, lang);
  }
  must(true, `${label}: Spanish, Portuguese and English`);
  // The switch in the header, beside the demonstration mark, on the home screen.
  await page.goto(`${url}#/dashboard`);
  for (const [lang, mark] of [['pt', 'Demonstração'], ['en', 'Demo'], ['es', 'Demostración']]) {
    await page.getByTestId('lang-switch').click();
    await page.locator(`.lang-list button[lang="${lang}"]`).click();
    await page.waitForFunction((l) => document.documentElement.lang === l, lang);
    const shown = await page.locator('.demo-pill').textContent();
    must(shown.trim() === mark && (await page.getByTestId('lang-switch').textContent()).trim().toUpperCase() === lang.toUpperCase(),
      `${label}: header switch to ${lang} (${shown.trim()})`);
  }
}

const sizes = [
  ['desktop', { viewport: { width: 1280, height: 800 } }],
  ['phone (Android)', devices['Pixel 7']],
];
for (const [label, options] of sizes) {
  // A profile on disk: an incognito context would report the app as not installable.
  const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), 'vialvo-')), { channel: 'chromium', ...options });
  const page = context.pages()[0] ?? (await context.newPage());
  watch(page, label);
  must((await page.goto(url)).status() === 200, `${label}: address answers`);
  await use(page, label);
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  must(installabilityErrors.length === 0, `${label}: Chromium reports the app as installable ${installabilityErrors.map((e) => e.errorId).join(', ')}`);
  await walk(page, label);
  // A clean profile, so the sample figures are the expected ones.
  const fresh = await (await chromium.launch({ channel: 'chromium' })).newContext({ ...options, acceptDownloads: true });
  await fresh.addInitScript(() => localStorage.setItem('psf.welcome', '1'));
  const sample = await fresh.newPage();
  watch(sample, label);
  await features(sample, label);
  await fresh.browser().close();
  await context.setOffline(true);
  await page.goto(`${url}#/dashboard`);
  await page.reload();
  await page.getByTestId('net-worth').waitFor();
  await walk(page, `${label} offline`);
  await context.close();
}

// Safari's engine, where installed. It checks use and layout, not installation or offline.
if (process.env.WEBKIT === '1') {
  const browser = await webkit.launch();
  const page = await (await browser.newContext(devices['iPhone 14'])).newPage();
  watch(page, 'iPhone (WebKit)');
  await use(page, 'iPhone (WebKit)');
  await walk(page, 'iPhone (WebKit)');
  await browser.close();
}

must(problems.length === 0, `no errors or third-party requests ${problems.slice(0, 3).join(' | ')}`);
console.log(`::notice title=Live check::${results.length} checks passed%0A${results.join('%0A')}`);
