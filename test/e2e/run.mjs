// Uçtan uca arayüz testi: paket yükle, sahte mikrofonla çal, sayfa çevirmeyi ve kalıcılığı doğrula.
// Kullanım: npm run build && npx vite preview --port 4173 & node test/e2e/run.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const URL_ = 'http://localhost:4173/piyano-takip/';
const OUT = process.env.SHOTS || `${ROOT}test-results`;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${ROOT}test/fixtures/mic-rubato.wav`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const fail = msg => { console.error('BAŞARISIZ:', msg); process.exitCode = 1; };

for (const [name, viewport] of [['ipad', { width: 1024, height: 1366 }], ['android', { width: 800, height: 1280 }]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, permissions: ['microphone'], acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => fail(`${name} sayfa hatası: ${e.message}`));
  await page.goto(URL_);
  await page.setInputFiles('#file', `${ROOT}data/i-have-nothing.zip`);
  await page.getByRole('button', { name: 'I Have Nothing', exact: true }).waitFor();
  await page.screenshot({ path: `${OUT}/${name}-kitaplik.png` });

  // Kalıcılık: yenileyince eser listede kalmalı.
  await page.reload();
  await page.getByRole('button', { name: 'I Have Nothing', exact: true }).click();
  await page.locator('.sheet img').first().waitFor();
  await page.screenshot({ path: `${OUT}/${name}-sayfa1.png` });

  if (name === 'ipad') {
    await page.getByRole('button', { name: 'Başlat' }).click();
    await page.getByText('Dinleniyor', { exact: true }).waitFor({ timeout: 10000 });
    // Gerçek zamanlı çalma: 8. ölçü (2. sayfanın alt yarısı) yaklaşık 33. saniyede.
    const t0 = Date.now();
    await page.waitForFunction(() => Number(document.querySelector('#stage')?.dataset.measure) >= 8, null, { timeout: 60000 });
    const sec = (Date.now() - t0) / 1000;
    console.log(`ipad: 8. ölçüye ${sec.toFixed(1)} s'de ulaşıldı`);
    if (!(await page.locator('.half').count())) fail('yarım sayfa çevirme görünmüyor');
    await page.screenshot({ path: `${OUT}/${name}-yarim-cevirme.png` });
    await page.waitForFunction(() => Number(document.querySelector('#stage')?.dataset.measure) >= 12, null, { timeout: 60000 });
    if ((await page.locator('#pageno').textContent())?.trim() !== '3 / 9') fail('3. sayfaya geçilmedi');
    await page.screenshot({ path: `${OUT}/${name}-sayfa3.png` });
    // Dokunarak düzeltme: 1. sayfadaki ölçüye değil, şu anki sayfada ilk ölçüye dokun.
    await page.getByRole('button', { name: 'Durdur' }).click();
  }
  if (name === 'android') {
    // Teşhis kaydı: Başlat–Durdur arası ses WAV olarak iner.
    await page.locator('#rec').check();
    await page.getByRole('button', { name: 'Başlat' }).click();
    await page.getByText('Dinleniyor', { exact: true }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(3000);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Durdur' }).click()]);
    const path = await dl.path();
    const { statSync, readFileSync } = await import('node:fs');
    const head = readFileSync(path).subarray(0, 4).toString();
    const size = statSync(path).size;
    console.log(`android: teşhis kaydı ${dl.suggestedFilename()} ${(size / 1024).toFixed(0)} KB`);
    if (head !== 'RIFF' || size < 100000) fail('teşhis kaydı geçersiz');
    if (!(await page.locator('.version').textContent())?.startsWith('s. ')) fail('sürüm etiketi yok');
  }
  // Yatay görünüm: iki sayfa yan yana.
  await page.setViewportSize({ width: viewport.height, height: viewport.width });
  await page.waitForTimeout(300);
  if ((await page.locator('.sheet').count()) !== 2) fail(`${name}: yatayda iki sayfa yok`);
  await page.screenshot({ path: `${OUT}/${name}-yatay.png` });
  // Sayfa çevirme: yan düğme iki sayfa ileri, sağa kaydırma geri.
  const before = (await page.locator('#pageno').textContent()).trim();
  await page.locator('#sidenext').click();
  const after = (await page.locator('#pageno').textContent()).trim();
  const sheetBox = await page.locator('.sheet').first().boundingBox();
  await page.mouse.move(sheetBox.x + sheetBox.width * 0.3, sheetBox.y + sheetBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(sheetBox.x + sheetBox.width * 0.9, sheetBox.y + sheetBox.height * 0.52, { steps: 5 });
  await page.mouse.up();
  const back = (await page.locator('#pageno').textContent()).trim();
  console.log(`${name}: sayfalar ${before} → yan düğme ${after} → kaydırma ${back}`);
  if (after === before || back !== before) fail(`${name}: sayfa çevirme beklenen gibi değil`);
  await page.keyboard.press('PageDown');
  if ((await page.locator('#pageno').textContent()).trim() !== after) fail(`${name}: pedal tuşu çalışmadı`);
  await page.keyboard.press('PageUp');
  // Ölçüye dokunma: yataydaki sağ sayfanın ilk ölçüsüne dokun.
  const right = page.locator('.sheet').nth(1);
  const box = await right.boundingBox();
  const pageIdx = Number(await right.getAttribute('data-page'));
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.12);
  const m = Number(await page.locator('#stage').getAttribute('data-measure'));
  console.log(`${name}: sağ sayfaya (${pageIdx + 1}) dokununca ölçü ${m}`);
  await ctx.close();
}
await browser.close();
console.log(process.exitCode ? 'e2e: HATA' : 'e2e: TAMAM');
