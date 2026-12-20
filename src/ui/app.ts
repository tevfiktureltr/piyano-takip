// Kitaplık ekranı ve ekranlar arası geçiş.
import { deleteScore, importPackage, listScores, loadScore, PackageError } from '../store/library';
import { mountPlayer, type PlayerHandle } from './player';

export function mountApp(root: HTMLElement) {
  let player: PlayerHandle | null = null;

  async function showLibrary(message = '') {
    player = null;
    const scores = await listScores().catch(() => []);
    root.innerHTML = `
      <div class="library">
        <header class="lib-head">
          <h1>Piyano Takip</h1>
          <p>Piyanoyu dinler, notada çaldığınız yeri işaretler ve sayfayı kendisi çevirir.</p>
          <p class="lib-version">V:${__APP_VERSION__}</p>
        </header>
        <section class="lib-body">
          <ul class="scores" id="scores"></ul>
          <p class="empty" id="empty" hidden>Henüz eser yok. Size verilen nota paketini (.zip) ekleyin.</p>
          <label class="primary add">
            <input type="file" id="file" accept=".zip,application/zip" hidden>
            Nota paketi ekle
          </label>
          <p class="msg" id="msg" role="status"></p>
        </section>
      </div>`;
    const list = root.querySelector<HTMLUListElement>('#scores')!;
    root.querySelector<HTMLElement>('#empty')!.hidden = scores.length > 0;
    root.querySelector<HTMLElement>('#msg')!.textContent = message;
    for (const s of scores) {
      const li = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'score';
      open.textContent = s.title;
      open.onclick = () => void openScore(s.id);
      const del = document.createElement('button');
      del.className = 'ghost del';
      del.textContent = 'Sil';
      del.setAttribute('aria-label', `${s.title} eserini sil`);
      del.onclick = async () => {
        if (del.dataset.armed) {
          await deleteScore(s.id);
          void showLibrary(`${s.title} silindi.`);
        } else {
          del.dataset.armed = '1';
          del.textContent = 'Emin misiniz?';
        }
      };
      li.append(open, del);
      list.append(li);
    }
    root.querySelector<HTMLInputElement>('#file')!.onchange = async e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        const id = await importPackage(f);
        await showLibrary('Eser eklendi.');
        void id;
      } catch (err) {
        void showLibrary(err instanceof PackageError ? err.message : `Eklenemedi: ${String(err)}`);
      }
    };
  }

  async function openScore(id: string) {
    try {
      const { score, pages } = await loadScore(id);
      player = mountPlayer(root, score, pages, () => void showLibrary());
    } catch (err) {
      void showLibrary(String(err instanceof Error ? err.message : err));
    }
  }

  void showLibrary();
  return { get player() { return player; } };
}
