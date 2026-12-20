# İlerleme: docs/superpowers/plans/2026-12-20-nota-takibi.md

Görev 1: tamamlandı (npm run build → dist/index.html oluştu; test yok)
Görev 2: tamamlandı (pytest tools → 4 passed; paket data/i-have-nothing.zip, 1,0 MB). Karar: 5. ölçü notada tam es; test beklentisi düzeltildi — notadan doğrulandı.
Görev 3: tamamlandı (vitest src/audio → 5 passed)
Görev 4: tamamlandı (vitest src/score → 4 passed). Karar: score.json tipleri src/score/types.ts'te; measureAtBeat yerine measureIndexAt (dizin döner) — UI dizinle çalışıyor.
Görev 5: tamamlandı (vitest src/follow → 6 passed). Karar: Dixon OLTW yerine pencereli soldan sağa DTW/Viterbi (adım 0/1/2, unutma katsayısı) — daha basit, aynı tempo aralığını kapsıyor; sentez testleri yetersiz kalırsa değiştirilir.
