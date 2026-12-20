# Nota takibi uygulaması: yapım planı

**Amaç:** Akustik piyanoyu tablet mikrofonundan dinleyip orijinal PDF sayfasında çalınan ölçüyü işaretleyen ve sayfayı kendiliğinden çeviren bir web uygulaması.

**Mimari:** Notalar çevrimdışı hazırlanır: Audiveris çıktısı (`score.mxl` + `score.omr`) ve PDF, bir Python betiğiyle tek bir nota paketine (`.zip`) dönüştürülür. Tarayıcıdaki uygulama paketi IndexedDB'ye kaydeder, mikrofondan kroma ve başlangıç (onset) özellikleri çıkarır, bunları notadan üretilen beklenen kroma dizisiyle çevrimiçi DTW kullanarak hizalar ve konumu sayfa üzerinde gösterir.

**Teknoloji:** TypeScript, Vite, Vitest (birim testleri), Playwright (arayüz), Python 3 + music21 (paket hazırlama ve test sentezi), FluidSynth + General MIDI piyano sesi (test kayıtları), GitHub Actions + GitHub Pages (yayın).

**Şartname:** `docs/superpowers/specs/2026-12-20-nota-takibi-design.md`

**Genel kısıtlar (şartnameden, birebir):**
- Yalnızca piyano partisi dinlenir; vokal partisi takipte kullanılmaz.
- Başarı: sentez testlerinde (nominal tempo, %20 yavaş, %20 hızlı, rubato) işaretlenen ölçü zamanın en az %90'ında doğru ya da ±1 ölçü yakınında.
- Sayfa çevirme, sayfanın son ölçüsü başlamadan önce gerçekleşir.
- Ses ile ekran arasındaki gecikme 0,5 saniyenin altında.
- Duraklamada konum ilerlemez.
- Notalar hiçbir zaman depoya ya da yayına girmez (`data/` ve `*.zip` git dışında).
- Paket yükleme ve saklama iPad Safari ve Android Chrome'da çalışır; uygulama kapanıp açılınca eser kaybolmaz.

**İnceleme odağı (görev testlerinin ayrıca yokladığı riskler):**
1. Ölçü 1 ve 2 birebir aynı; D ve H bölümleri ile birçok tekrar eden kalıp neredeyse aynı. Takip bir benzer bölgeden ötekine sıçramamalı.
2. Uzun duraklama ya da sessizlikten sonra takip yerinde kalmalı ve çalma başlayınca aynı yerden devam etmeli.
3. Pedalla uzayan sesler krömayı bulandırır; yavaş pasajlarda takip ileri kaçmamalı.
4. Arka planda şarkı söyleyen bir ses varken takip kopmamalı.
5. Audiveris'in ritim süresini yanlış okuduğu ölçüler (piyano: 3, 35, 49) takibi bozmamalı.

---

## Görev 1: Proje iskeleti ve yayın ayarı

**Dosyalar:** oluştur `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `.github/workflows/pages.yml`, `.gitignore` (var).

- [ ] Vite + TypeScript + Vitest kur; `vite.config.ts` içinde `base: '/piyano-takip/'`.
- [ ] `npm test` ve `npm run build` çalıştır. Beklenen: test yok uyarısıyla geçer, `dist/index.html` oluşur.
- [ ] Pages iş akışı: `main` dalına push'ta derle, `dist/`'i GitHub Pages'e yükle.
- [ ] Commit: "Proje iskeleti ve Pages yayını".

## Görev 2: Nota paketi hazırlama betiği

**Dosyalar:** oluştur `tools/build_package.py`, `tools/test_build_package.py`.

**Üretir:** `score.json` şeması (sonraki görevler bunu kullanır):
```
{ "title": str, "pages": [{"image": "pages/1.webp", "width": int, "height": int}],
  "measures": [{"n": int, "page": int, "box": [x, y, w, h],  // sayfa piksel oranı 0–1
                "beats": float, "start": float,              // dörtlük cinsinden
                "notes": [{"t": float, "d": float, "midi": int}] }],  // yalnız piyano
  "tempo": float }  // dakikada dörtlük
```

- [ ] Test yaz (gerçek veriyle, `data/i-have-nothing/`): 63 ölçü; her ölçünün kutusu var ve 0–1 aralığında; 9 sayfa; 1. sayfada 2 ölçü; ölçü 19'un notaları Si bemol içerir; vokal notaları yok. Çalıştır, başarısız olduğunu gör.
- [ ] Betik: `.omr` içindeki `stack left/right` ve sistemin ilk ve son porte çizgisinin y değerlerinden ölçü kutusu; ölçü numaraları `delta-measure-id` ve sıra ile eşlenir. Notalar music21 ile piyano partilerinden alınır. Sayfalar `pdftoppm` ile 1600 px genişlikte WebP.
- [ ] Ritim süresi yanlış ölçülerde ölçü süresi olarak notadaki ölçü işareti (`barDuration`) kullanılır, notalar ölçü içine sıkıştırılır.
- [ ] Testleri çalıştır. Beklenen: tümü geçer. Paketi üret: `data/i-have-nothing.zip`.
- [ ] Commit (betik ve test; veri hariç).

## Görev 3: Ses özellikleri

**Dosyalar:** oluştur `src/audio/features.ts`, `src/audio/features.test.ts`.

**Arayüz:** `class FeatureExtractor { constructor(sampleRate: number); push(samples: Float32Array): Frame[] }`, `type Frame = { chroma: Float32Array /*12*/, onset: number, energy: number, time: number }`. Pencere 4096, adım 2048 (44,1 kHz'te ~46 ms).

- [ ] Testler: saf La4 sinüsünde kroma'nın en büyük bileşeni La; Do majör akorunda Do, Mi, Sol en büyük üç bileşen; sessizlikte `energy` eşiğin altında; ani başlayan seste `onset` tepe yapar.
- [ ] FFT, log-frekans kutulama (A0–C8), oktav katlama, normalize. Testler geçer. Commit.

## Görev 4: Beklenen kroma dizisi

**Dosyalar:** oluştur `src/score/template.ts`, `src/score/template.test.ts`, `src/score/types.ts` (score.json tipleri).

**Arayüz:** `buildTemplate(score: Score, frameSec: number): { chroma: Float32Array[], beatAt: number[] }`; `measureAtBeat(score, beat): number`.

- [ ] Testler: şablon uzunluğu ≈ toplam süre / kare süresi; ölçü 1'in karelerinde Re, Fa diyez, Sol baskın; `measureAtBeat` sınırlarda doğru ölçüyü verir.
- [ ] Notalar sönümlenen bir zarfla kroma'ya eklenir (pedal etkisini taklit eder). Testler geçer. Commit.

## Görev 5: Takip motoru (çevrimiçi DTW)

**Dosyalar:** oluştur `src/follow/follower.ts`, `src/follow/follower.test.ts`.

**Arayüz:** `class Follower { constructor(tpl: Template); update(f: Frame): { beat: number, confidence: number }; jumpTo(beat: number): void }`.

- [ ] Testler (yapay kare dizileriyle): şablonun kendisi verilince konum doğrusal ilerler; 1,5 kat yavaş verilince konum yine doğru; sessiz kareler gelince konum sabit kalır; `jumpTo(ölçü 30)` sonrası takip oradan sürer.
- [ ] Dixon tipi çevrimiçi DTW, sınırlı arama penceresi (±8 saniye); sessizlikte güncelleme yok; çıkış konumu üstel yumuşatma ve geri gitmeyi sınırlayan bir kuralla titreşimden arındırılır.
- [ ] Testler geçer. Commit.

## Görev 6: Sentez testleri ve ayar

**Dosyalar:** oluştur `tools/synth_tests.py`, `test/eval.test.ts` (Node'da tam zincir), `test/fixtures/` (git dışı, betikle üretilir).

- [ ] FluidSynth ile piyano partisinden WAV üret: nominal; %80; %120; rubato (tempo ±%15 dalgalanma); 3. ölçüde 4 saniye duraklama; vokal partisi aynı anda; hafif oda gürültüsü. Her kayıt için ölçü zaman çizelgesi (gerçek konum) yazılır.
- [ ] `eval.test.ts`: WAV → FeatureExtractor → Follower; her kayıtta zamanın ≥%90'ında ±1 ölçü; duraklamada konum ilerlemiyor; her sayfa geçişinde çevirme anı son ölçünün başından önce. Beklenen: başta bazıları başarısız.
- [ ] Parametreleri (pencere, yumuşatma, çevirme anı) ayarla, tümü geçene kadar. Her ayar değişikliğini ilerleme kaydına `Karar:` satırıyla yaz. Commit.

## Görev 7: Mikrofon girişi

**Dosyalar:** oluştur `src/audio/mic.ts`, `public/worklet.js`.

**Arayüz:** `startMic(onFrame: (f: Frame) => void): Promise<() => void>` (durdurma işlevi döner).

- [ ] getUserMedia (yankı giderme, gürültü bastırma ve otomatik kazanç KAPALI) → AudioWorklet blokları → FeatureExtractor.
- [ ] Playwright'ta sahte mikrofonla (`--use-file-for-fake-audio-capture` nominal WAV) uygulama ölçü numarası ilerletir. Commit.

## Görev 8: Nota paketi yükleme ve saklama

**Dosyalar:** oluştur `src/store/library.ts`, `src/store/library.test.ts` (fake-indexeddb).

**Arayüz:** `importPackage(file: File): Promise<string /*id*/>`, `listScores()`, `loadScore(id): Promise<{score: Score, pageUrl(i): string}>`.

- [ ] Testler: zip açılır, score.json doğrulanır, sayfalar Blob olarak saklanır, yeniden açılışta liste korunur; bozuk zip anlaşılır bir hata verir.
- [ ] Zip açma için fflate. `navigator.storage.persist()` çağrılır. Testler geçer. Commit.

## Görev 9: Arayüz

**Dosyalar:** oluştur `src/ui/app.ts`, `src/ui/pageView.ts`, `src/style.css`; değiştir `src/main.ts`, `index.html`.

- [ ] Ekranlar: kitaplık (eser listesi + "Nota paketi ekle"), çalma ekranı (sayfa, ölçü kutusu, Başlat/Durdur, kitaplığa dön).
- [ ] Dikeyde tek sayfa, yatayda iki sayfa. Ölçüye dokununca `jumpTo`. Konum sayfanın son sistemine girince sonraki sayfa (yatayda sağdaki sayfaya geçiş, sonra çift çevirme).
- [ ] Screen Wake Lock; mikrofon izni reddedilirse Türkçe açıklama.
- [ ] Playwright: iPad (1024×1366) ve Galaxy Tab boyutlarında ekran görüntüsü; paket yükle, sahte mikrofonla çal, sayfa 2'ye geçtiğini doğrula; sayfayı yenile, eser hâlâ listede. Commit.

## Görev 10: PWA ve yayın

**Dosyalar:** oluştur `public/manifest.webmanifest`, `public/icon-*.png`, `public/sw.js`.

- [ ] Manifest ve basit service worker (uygulama dosyalarını önbelleğe alır, notalara dokunmaz). Ana ekrana eklenebilirlik Playwright'ta manifest kontrolüyle doğrulanır.
- [ ] `main`'e push; Tevfik Settings → Pages → Source'u GitHub Actions yapar; iş akışı yeşil; `https://tevfiktureltr.github.io/piyano-takip/` açılır.
- [ ] Nota paketi Tevfik'e ayrı dosya olarak verilir. Son kabul testi: gerçek piyano, iPad ve Android.

---

**Dal:** Depo boş olduğu için ilk commit'ler `main` dalına gider (Tevfik'in onayıyla). Yayın iş akışı `main`'den çalışır.
**İlerleme kaydı:** `docs/superpowers/plans/2026-12-20-nota-takibi-progress.md`.
