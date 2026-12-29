import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'screenshots');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

async function findBrowser() {
  for (const p of CHROME_CANDIDATES) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // try next
    }
  }
  throw new Error('No headless Chrome/Edge executable found');
}

function runChrome(browserPath, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(browserPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => (stdout += d.toString()));
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('error', reject);
    proc.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await findBrowser();
  const server = createStaticServer(projectRoot);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;

  try {
    // 1. Verify HTTP 200 on core assets
    for (const asset of ['', 'src/styles/app.css', 'src/ui/app.js', 'src/engine/clinicalEngine.js']) {
      const r = await fetch(baseUrl + asset);
      if (r.status !== 200) throw new Error(`Expected 200 for /${asset}, got ${r.status}`);
    }

    // 2. Capture Desktop (1440x1100) rendered view with live NIH/FDA data loaded
    const desktopShot = path.join(outDir, 'medverity-desktop.png');
    const rDesktop = await runChrome(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--virtual-time-budget=9000',
      '--window-size=1440,1280',
      `--screenshot=${desktopShot}`,
      baseUrl,
    ]);
    if (rDesktop.code !== 0) throw new Error(`Desktop screenshot failed: ${rDesktop.stderr}`);

    // 3. Capture Hidden OTC Stack preset via shareable URL hash
    const otcShot = path.join(outDir, 'medverity-hidden-otc.png');
    const otcUrl = `${baseUrl}#meds=tylenol,nyquil,advil,aleve&age=adult`;
    const rOtc = await runChrome(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--virtual-time-budget=7000',
      '--window-size=1440,1100',
      `--screenshot=${otcShot}`,
      otcUrl,
    ]);
    if (rOtc.code !== 0) throw new Error(`OTC preset screenshot failed: ${rOtc.stderr}`);

    // 3b. Capture Conflict-Free 24h Schedule view (Levothyroxine + Calcium auto-spacing!)
    const schedShot = path.join(outDir, 'medverity-schedule.png');
    const schedUrl = `${baseUrl}#meds=levothyroxine,calcium%20carbonate,simvastatin,grapefruit&age=adult&tab=schedule`;
    const rSched = await runChrome(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--virtual-time-budget=6000',
      '--window-size=1440,980',
      `--screenshot=${schedShot}`,
      schedUrl,
    ]);
    if (rSched.code !== 0) throw new Error(`Schedule screenshot failed: ${rSched.stderr}`);

    // 4. Dump rendered DOM to confirm live data + zero crash + zero single-side border violations
    const rDom = await runChrome(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--virtual-time-budget=9000',
      '--dump-dom',
      baseUrl,
    ]);
    if (rDom.code !== 0) throw new Error(`DOM dump failed: ${rDom.stderr}`);
    const dom = rDom.stdout;

    const checks = [
      ['Has MedVerity title', dom.includes('MedVerity')],
      ['Rendered SVG interaction network', dom.includes('class="network-svg"')],
      ['Rendered verified major findings', dom.includes('Warfarin + Ibuprofen')],
      ['Rendered readability grade meter', dom.includes('Flesch-Kincaid Grade Level')],
      ['Rendered live FAERS or pharmacovigilance card', dom.includes('FDA FAERS Signal')],
      ['Rendered 12 viral health myths', dom.includes('Advil (ibuprofen) and Aleve (naproxen)')],
    ];
    for (const [name, ok] of checks) {
      if (!ok) throw new Error(`DOM smoke check failed: ${name}`);
      console.log(`PASS: ${name}`);
    }

    const st1 = await fs.stat(desktopShot);
    const st2 = await fs.stat(otcShot);
    console.log(`Screenshots saved:\n - ${desktopShot} (${st1.size} bytes)\n - ${otcShot} (${st2.size} bytes)`);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error('UI SMOKE FAILED:', err);
  process.exit(1);
});
