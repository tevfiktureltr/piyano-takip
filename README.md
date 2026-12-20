# Piyano Takip

Akustik piyanoyu tablet mikrofonundan dinleyen, notada çalınan ölçüyü işaretleyen ve sayfayı kendisi çeviren bir web uygulaması. iPad (Safari) ve Android tablette (Chrome) çalışır; ana ekrana eklenebilir.

Uygulama: https://tevfiktureltr.github.io/piyano-takip/

## Kullanım

1. Uygulamayı açıp **Nota paketi ekle** ile eserin `.zip` paketini seçin. Paket tabletin kendi tarayıcı deposunda saklanır, internete yüklenmez.
2. Eseri açın, **Başlat**'a basın. Uygulama 1,5 saniye ortamı dinler (bu sırada çalmayın), sonra takip başlar.
3. Takip şaşarsa doğru ölçüye dokunun; takip oradan devam eder.

Notalar telif nedeniyle bu depoda bulunmaz.

## Nota paketi hazırlama

```
# 1. PDF'i Audiveris 5.9 ile MusicXML'e çevir (score.mxl ve score.omr üretir)
Audiveris -batch -export -output cikti/ eser.pdf
# 2. Paketi üret (tempo: dakikada dörtlük)
python tools/build_package.py eser.pdf cikti/eser.mxl cikti/eser.omr eser.zip --title "Eser adı" --tempo 75
```

Gerekenler: `pip install -r tools/requirements.txt`, `pdftoppm` (poppler-utils), `cwebp` (webp).

## Geliştirme

```
npm ci
npm test            # birim testleri; data/ ve test/fixtures/ varsa uçtan uca takip testleri de
npm run build
npx vite preview --port 4173 & npm run e2e   # arayüz testi (Playwright, sahte mikrofon)
```

Takip testleri için sentez kayıtları: `python tools/synth_tests.py data/<eser>/score.json data/<eser>/score.mxl test/fixtures` (FluidSynth ve FluidR3_GM ses kümesi gerekir).

Tasarım: `docs/superpowers/specs/`, plan ve ilerleme kaydı: `docs/superpowers/plans/`.

## Sürüm

Kullanıcıya gösterilen sürüm `package.json` içindeki `appVersion` alanıdır (V:0.05 gibi); her yayında 0.01 artırılır. Yeni sürüm uyarısı ise derlemenin git kimliğine bakar, bu yüzden numara artırılmasa da çalışır.
