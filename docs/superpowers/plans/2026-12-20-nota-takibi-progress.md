# İlerleme: docs/superpowers/plans/2026-12-20-nota-takibi.md

Görev 1: tamamlandı (npm run build → dist/index.html oluştu; test yok)
Görev 2: tamamlandı (pytest tools → 4 passed; paket data/i-have-nothing.zip, 1,0 MB). Karar: 5. ölçü notada tam es; test beklentisi düzeltildi — notadan doğrulandı.
Görev 3: tamamlandı (vitest src/audio → 5 passed)
Görev 4: tamamlandı (vitest src/score → 4 passed). Karar: score.json tipleri src/score/types.ts'te; measureAtBeat yerine measureIndexAt (dizin döner) — UI dizinle çalışıyor.
Görev 5: tamamlandı (vitest src/follow → 6 passed). Karar: Dixon OLTW yerine pencereli soldan sağa DTW/Viterbi (adım 0/1/2, unutma katsayısı) — daha basit, aynı tempo aralığını kapsıyor; sentez testleri yetersiz kalırsa değiştirilir.
Görev 6: tamamlandı (tools/synth_tests.py → 8 senaryo; vitest test/eval.test.ts → 8 passed: ±1 ölçü %99,9–100, tam ölçü %94,8–97,4, medyan gecikme ≤0,09 s, yarım çevirme son ölçüden ≥4 s önce)
Karar: Kroma (12 boyut) yerine Do2–Do7 yarım ses özelliği (61 boyut) + nota başlangıcı (attack) eşleşmesi — bu şarkıda sağ el arpeji sabit, akorları yalnız bas ayırıyor; kroma ile yavaş kayıtta takip öne kaçıyordu (%31). Yanlışsa maliyeti: gerçek piyanoda akort/oda farkına daha duyarlı olabilir; "room" senaryosu (1,2 s yankı, 25 sent akort kayması) bunu sınıyor ve geçiyor.
Karar: Pencere içinde cezalı atlama (geri 3 s, ileri 2 s), unutma 0,985 — 5. ölçüdeki es ve benzer ölçüler (41–42, 44/46) yüzünden takılma/öne sıçrama vardı. Yanlışsa maliyeti: 2 s'den uzun atlanan pasajlarda otomatik toparlanma yok, dokunarak düzeltme gerekir.
Karar: Sessizlikte, 2 s içinde notada es varsa duraklama sayılmaz (es ölçüleri için).
Karar: Sayfa çevirme "son satıra gelince" yerine yarım sayfa çevirme (alt yarıya geçince üst yarıya sonraki sayfa gelir) — vokal kaydında son satır kuralı yalnız 0,1 s önce tetikleniyordu. Yanlışsa maliyeti: Tevfik tam sayfa çevirmeyi tercih ederse arayüzde küçük bir değişiklik.
Görev 7: kod tamamlandı (tsc temiz). Karar: Playwright sahte mikrofon testi Görev 9'a taşındı (arayüz olmadan sınanamıyor). Karar: Başlat'ta 1,5 s ortam ölçümüyle sessizlik eşiği ayarı (sabit eşik odaya göre yanlış olabilir).
Görev 8: tamamlandı (vitest src/store → 3 passed)
Görev 9: tamamlandı (node test/e2e/run.mjs → e2e: TAMAM; iPad 1024×1366 ve Android 800×1280: paket yükleme, yenileme sonrası kalıcılık, sahte mikrofonla gerçek zamanlı takip 8. ölçüye 31,7 s'de, yarım çevirme, 3. sayfaya geçiş, yatayda iki sayfa, dokunarak ölçü seçme). Görev 7'nin sahte mikrofon testi burada yapıldı.
Karar: Yarım çevirmede ayırma çizgisi sabit %50 yerine çalınan satırın üst sınırı; sonraki sayfadan yalnız tamamı sığan satırlar gösterilir — %50 çizgisi satırı kesiyordu.
Karar: Sayfa ileri/geri düğmeleri yalnız dururken görünür (çalarken dokunmatik karışıklığı önlemek için).
Görev 10: kod tamamlandı (manifest 3 simge, sw kayıtlı; e2e TAMAM; vitest tümü geçti). Yayın: push + Pages ayarı bekliyor.
Yayın: main gönderildi (74f5bf8 sonrası); Pages iş akışında build başarılı, deploy Pages kapalı olduğu için başarısız — Tevfik'in Settings → Pages → Source: GitHub Actions ayarı bekleniyor. API ile açma denemesi proxy tarafından reddedildi.
Yayın: Pages açıldı, iş akışı yeniden çalıştırıldı → build ve deploy başarılı. Canlı adres bu ortamdan açılamadı (ağ izni yok); aynı derleme yerelde e2e ile sınandı.
Düzeltme: oda uğultusunda kendi kendine ilerleme (Tevfik'in ilk gerçek denemesi). İlk tuş vuruşuna kadar konum donuk; son 1,5 s'de vuruş yoksa ilerleme eğilimi kaldırılır. Yeni 'hum' senaryosu (8 s uğultu + rubato) → ±1 ölçü %98,1; diğer 8 senaryo değişmedi; e2e TAMAM.
Düzeltme 2: Samsung tablette hâlâ kendi kendine ilerleme bildirildi. Ortam ölçümünde perde başına gürültü izi çıkarılıp canlı sesten düşülüyor; tuş vuruşu gürültü izinin üstünde olmalı. Yeni 'hum2' (şebeke/fan uğultusu + dalgalanan gürültü, 10 s) — önceki sürüm de geçiyor (%99,7), yani tabletteki durum burada yeniden üretilemedi. Üst çubukta sürüm etiketi ve Başlat–Durdur arası WAV indiren teşhis kaydı eklendi; e2e TAMAM, 10 senaryo geçti.
İstekler: satır çerçevesi (içi boş), yan sayfa düğmeleri + kaydırma + pedal tuşları (yatayda 2 sayfa), çalarken de sayfa çevirme; yeni sürüm uyarısı + 'Yenisini yükle' (version.json, 5 dk'da bir), service worker sayfayı her seferinde sunucuya sorar. e2e TAMAM.

## V:0.06 — dikeyde ilk sayfa
- Hata: kapaklı 1. sayfada tek satır (ö1–2) alt yarıda olduğu için yarım çevirme açılışta tetikleniyor, kapak yerine 2. sayfanın üstü görünüyordu.
- Karar: yarım çevirme hiçbir zaman sayfanın ilk ölçüsünde başlamaz; o durumda sayfanın ikinci ölçüsü kullanılır (1. sayfada ö2). Tek ölçülü sayfada yarım çevirme yok.
- Eval ölçütü: tetik ölçüsü sayfanın son ölçüsüyse, o ölçü bitmeden ulaşılması yeterli. Tüm senaryolar geçti (1. sayfa 4–9 sn önce).
