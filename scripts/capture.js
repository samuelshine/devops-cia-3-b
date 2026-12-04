// Browser screenshot helper (puppeteer-core + the system Chrome).
// node capture.js <url> <out.png> [--w 1440] [--h 900] [--full] [--wait 1500]
//        [--js "async page code run in the page"] [--before "url to visit first"] [--auth user:pass] [--basic user:pass]
const path = require('path');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');

const args = process.argv.slice(2);
const [url, out] = args;
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i > -1 ? args[i + 1] : d; };
const flag = (k) => args.includes(`--${k}`);

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--force-color-profile=srgb', '--hide-scrollbars'],
    userDataDir: process.env.CHROME_PROFILE || undefined,
  });
  const page = await browser.newPage();
  await page.setViewport({ width: Number(opt('w', 1440)), height: Number(opt('h', 900)), deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  const auth = opt('auth');
  if (auth) { const [username, password] = auth.split(':'); await page.authenticate({ username, password }); }
  if (opt('basic')) await page.setExtraHTTPHeaders({ Authorization: 'Basic ' + Buffer.from(opt('basic')).toString('base64') });
  if (opt('before')) await page.goto(opt('before'), { waitUntil: 'networkidle2' });
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, Number(opt('wait', 1500))));
  const js = opt('js');
  if (js) {
    await page.evaluate(`(async () => { ${js} })()`);
    await new Promise((r) => setTimeout(r, Number(opt('after', 1500))));
  }
  await page.screenshot({ path: path.resolve(out), fullPage: flag('full') });
  await browser.close();
  console.log(out);
})().catch((e) => { console.error(e.message); process.exit(1); });
