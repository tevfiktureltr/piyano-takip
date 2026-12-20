// Çalma ekranı: nota sayfaları, çalınan ölçünün işareti, sayfa çevirme ve mikrofonla takip.
import { MicError, startMic, type Mic } from '../audio/mic';
import { Follower } from '../follow/follower';
import { turnIndex } from '../score/layout';
import { buildTemplate } from '../score/template';
import { measureIndexAt, type Score } from '../score/types';

type View = { mode: 'portrait' | 'landscape'; pages: number[]; half: boolean };

export type PlayerHandle = { destroy(): void };

export function mountPlayer(
  root: HTMLElement,
  score: Score,
  pageBlobs: Blob[],
  onBack: () => void,
): PlayerHandle {
  const urls = pageBlobs.map(b => URL.createObjectURL(b));
  let aspect = 792 / 612; // sayfa yüksekliği / genişliği; ilk görüntü yüklenince güncellenir
  let cur = 0; // çalınan ölçünün dizini
  let running = false;
  let mic: Mic | null = null;
  let follower: Follower | null = null;
  let wake: { release(): Promise<void> } | null = null;
  let view: View | null = null;
  let raf = 0;

  root.innerHTML = `
    <div class="player">
      <header class="bar">
        <button class="ghost" id="back" aria-label="Kitaplığa dön">‹ Kitaplık</button>
        <h1 class="title"></h1>
        <span class="status" id="status" aria-live="polite"></span>
        <span class="version" title="${__APP_BUILD__}">V:${__APP_VERSION__}</span>
        <label class="rec" title="Başlat ile Durdur arasında duyulan sesi kaydedip dosya olarak indirir">
          <input type="checkbox" id="rec"> Teşhis kaydı
        </label>
        <button class="primary" id="toggle">Başlat</button>
      </header>
      <div class="stage-wrap">
        <main class="stage" id="stage"></main>
        <button class="side prev" id="sideprev" aria-label="Önceki sayfa">‹</button>
        <button class="side next" id="sidenext" aria-label="Sonraki sayfa">›</button>
      </div>
      <nav class="pager" id="pager">
        <button class="ghost" id="prev" aria-label="Önceki sayfa">‹</button>
        <span id="pageno"></span>
        <button class="ghost" id="next" aria-label="Sonraki sayfa">›</button>
      </nav>
      <div class="notice" id="notice" hidden></div>
    </div>`;
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  root.querySelector('.title')!.textContent = score.title;
  const stage = $<HTMLElement>('stage');
  const status = $<HTMLElement>('status');
  const toggle = $<HTMLButtonElement>('toggle');
  const rec = $<HTMLInputElement>('rec');
  const notice = $<HTMLElement>('notice');

  const probe = new Image();
  probe.onload = () => {
    aspect = probe.naturalHeight / probe.naturalWidth;
    view = null;
    render();
  };
  probe.src = urls[0];

  function setStatus(text: string) {
    status.textContent = text;
  }

  function showNotice(text: string) {
    notice.textContent = text;
    notice.hidden = false;
  }

  function computeView(): View {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const page = score.measures[cur].page;
    const last = score.pages.length - 1;
    if (w > h * 1.1 && score.pages.length > 1) {
      // Yatay: iki sayfa yan yana; çalınan sayfa solda (son sayfa sağda kalır).
      const left = Math.min(page, last - 1);
      return { mode: 'landscape', pages: [left, left + 1], half: false };
    }
    const t = turnIndex(score, page);
    return { mode: 'portrait', pages: [page], half: t >= 0 && cur >= t };
  }

  function sameView(a: View | null, b: View) {
    return !!a && a.mode === b.mode && a.half === b.half && a.pages.join() === b.pages.join();
  }

  function buildStage(v: View) {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const cols = v.pages.length;
    const sheetW = Math.floor(Math.min((w - 12 * (cols - 1)) / cols, h / aspect));
    stage.innerHTML = '';
    stage.style.setProperty('--sheet-w', `${sheetW}px`);
    stage.style.setProperty('--sheet-h', `${Math.floor(sheetW * aspect)}px`);
    for (const p of v.pages) {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.dataset.page = String(p);
      const img = document.createElement('img');
      img.src = urls[p];
      img.alt = `Sayfa ${p + 1}`;
      img.draggable = false;
      sheet.append(img);
      if (v.half && p + 1 < urls.length) {
        // Yarım çevirme: üst yarıda sonraki sayfanın üst yarısı.
        const top = document.createElement('div');
        top.className = 'half';
        // Üst katman çalınan satıra kadar iner; sonraki sayfadan yalnız tamamı sığan satırlar görünür.
        const split = splitAt(p);
        const cut = halfCut(p);
        top.style.height = `${split * 100}%`;
        const clip = document.createElement('div');
        clip.className = 'clip';
        clip.style.height = `${(cut / split) * 100}%`;
        const nimg = document.createElement('img');
        nimg.src = urls[p + 1];
        nimg.alt = `Sayfa ${p + 2}, üst yarı`;
        nimg.draggable = false;
        clip.append(nimg);
        top.append(clip);
        sheet.append(top);
      }
      const box = document.createElement('div');
      box.className = 'box';
      box.hidden = true;
      sheet.append(box);
      stage.append(sheet);
    }
    $<HTMLElement>('pageno').textContent = v.pages.map(p => p + 1).join('–') + ` / ${score.pages.length}`;
  }

  /**
   * Yarım çevirmede üst katmanın yüksekliği (sayfa oranı): sonraki sayfanın, şu an çalınan
   * satırın üstüne tamamen sığan satırlarının alt sınırı. Çalınan satır asla örtülmez.
   */
  function splitAt(page: number): number {
    const t = turnIndex(score, page);
    return t >= 0 ? score.measures[t].box[1] : 0.5;
  }

  function halfCut(page: number): number {
    const split = splitAt(page);
    let cut = 0;
    for (const m of score.measures) {
      if (m.page !== page + 1) continue;
      const bottom = m.box[1] + m.box[3];
      if (bottom <= split + 0.005 && bottom > cut) cut = bottom;
    }
    return cut > 0 ? Math.min(cut, split) : split;
  }

  function placeBox() {
    const m = score.measures[cur];
    stage.querySelectorAll<HTMLElement>('.sheet').forEach(sheet => {
      const box = sheet.querySelector<HTMLElement>('.box')!;
      const onThis = Number(sheet.dataset.page) === m.page;
      box.hidden = !onThis;
      if (!onThis) return;
      // Çalınan ölçünün bulunduğu satırın tamamı çerçevelenir.
      const row = score.measures.filter(o => o.page === m.page && Math.abs(o.box[1] - m.box[1]) < 1e-4);
      const x = Math.min(...row.map(o => o.box[0]));
      const right = Math.max(...row.map(o => o.box[0] + o.box[2]));
      const [, y, , h] = m.box;
      const w = right - x;
      box.style.left = `${x * 100}%`;
      box.style.top = `${y * 100}%`;
      box.style.width = `${w * 100}%`;
      box.style.height = `${h * 100}%`;
    });
  }

  function render() {
    raf = 0;
    const v = computeView();
    if (!sameView(view, v)) {
      view = v;
      buildStage(v);
    }
    placeBox();
    stage.dataset.measure = String(score.measures[cur].n);
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(render);
  }

  function setMeasure(i: number) {
    if (i === cur) return;
    cur = i;
    schedule();
  }

  // Ölçüye dokununca takip oradan devam eder (çalarken de, dururken de).
  stage.addEventListener('click', e => {
    if (swiped) {
      swiped = false;
      return;
    }
    const sheet = (e.target as HTMLElement).closest<HTMLElement>('.sheet');
    if (!sheet || !view) return;
    const r = sheet.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    let page = Number(sheet.dataset.page);
    if (view.half && page + 1 < score.pages.length && fy < splitAt(page)) page += 1;
    const i = nearestMeasure(page, fx, fy);
    if (i < 0) return;
    cur = i;
    follower?.jumpTo(score.measures[i].start);
    view = null;
    render();
  });

  function nearestMeasure(page: number, fx: number, fy: number): number {
    let best = -1;
    let bestD = Infinity;
    score.measures.forEach((m, i) => {
      if (m.page !== page) return;
      const [x, y, w, h] = m.box;
      const dx = Math.max(x - fx, 0, fx - (x + w));
      const dy = Math.max(y - fy, 0, fy - (y + h));
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  function goPage(dir: number) {
    // Yatayda iki sayfa birden çevrilir (soldaki sayfadan itibaren).
    const from = view?.mode === 'landscape' ? view.pages[0] : score.measures[cur].page;
    const step = view?.mode === 'landscape' ? 2 : 1;
    const last = score.pages.length - 1;
    const page = Math.max(0, Math.min(last, from + dir * step));
    if (page === score.measures[cur].page && view?.mode !== 'landscape') return;
    const i = score.measures.findIndex(m => m.page === page);
    if (i < 0) return;
    cur = i;
    follower?.jumpTo(score.measures[i].start);
    view = null;
    render();
  }
  $<HTMLButtonElement>('prev').onclick = () => goPage(-1);
  $<HTMLButtonElement>('next').onclick = () => goPage(1);
  $<HTMLButtonElement>('sideprev').onclick = () => goPage(-1);
  $<HTMLButtonElement>('sidenext').onclick = () => goPage(1);

  // Kaydırma: sayfayı sola/sağa çekmek sayfa çevirir.
  let swipe: { x: number; y: number; id: number } | null = null;
  let swiped = false;
  stage.addEventListener('pointerdown', e => {
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
    swiped = false;
  });
  stage.addEventListener('pointerup', e => {
    if (!swipe || swipe.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      swiped = true;
      goPage(dx < 0 ? 1 : -1);
    }
  });
  stage.addEventListener('pointercancel', () => (swipe = null));

  // Klavye ve Bluetooth sayfa çevirme pedalları (ok, Page Up/Down, boşluk).
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest?.('button, input, label')) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) goPage(1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) goPage(-1);
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);

  async function acquireWake() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      wake = wl ? await wl.request('screen') : null;
    } catch {
      wake = null;
    }
  }
  const onVisible = () => {
    if (running && document.visibilityState === 'visible') void acquireWake();
  };
  document.addEventListener('visibilitychange', onVisible);

  async function start() {
    toggle.disabled = true;
    notice.hidden = true;
    try {
      mic = await startMic(f => {
        if (!follower) return;
        const pos = follower.update(f);
        setMeasure(measureIndexAt(score, pos.beat));
      }, rec.checked);
    } catch (e) {
      toggle.disabled = false;
      if (e instanceof MicError && e.kind === 'denied') {
        showNotice('Mikrofon izni verilmedi. iPad\'de Ayarlar → Safari → Mikrofon bölümünden, Android\'de adres çubuğundaki simgeye dokunup İzinler bölümünden mikrofona izin verin ve sayfayı yenileyin.');
      } else if (e instanceof MicError) {
        showNotice(e.message);
      } else {
        showNotice(`Mikrofon açılamadı: ${String(e)}`);
      }
      return;
    }
    setStatus('Ortam dinleniyor, lütfen çalmayın…');
    await mic.calibrate(1.5);
    follower = new Follower(buildTemplate(score, mic.frameSec));
    follower.jumpTo(score.measures[cur].start);
    running = true;
    toggle.disabled = false;
    toggle.textContent = 'Durdur';
    root.querySelector('.player')!.classList.add('running');
    setStatus('Dinleniyor');
    void acquireWake();
  }

  function stop() {
    running = false;
    const wav = mic?.recording();
    if (wav) download(wav);
    mic?.stop();
    mic = null;
    follower = null;
    void wake?.release().catch(() => {});
    wake = null;
    toggle.textContent = 'Başlat';
    root.querySelector('.player')!.classList.remove('running');
    setStatus('');
  }

  function download(blob: Blob) {
    const a = document.createElement('a');
    const stamp = new Date().toLocaleString('sv').replace(/[: ]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = `piyano-takip-V${__APP_VERSION__}-${__APP_BUILD__}-${stamp}.wav`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    showNotice('Teşhis kaydı indirildi (İndirilenler klasörü). Bu dosyayı Claude\'a gönderebilirsiniz.');
  }

  toggle.onclick = () => (running ? stop() : void start());
  $<HTMLButtonElement>('back').onclick = () => {
    destroy();
    onBack();
  };
  const onResize = () => {
    view = null;
    schedule();
  };
  addEventListener('resize', onResize);
  render();

  function destroy() {
    stop();
    removeEventListener('resize', onResize);
    removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisible);
    if (raf) cancelAnimationFrame(raf);
    urls.forEach(u => URL.revokeObjectURL(u));
  }
  return { destroy };
}
