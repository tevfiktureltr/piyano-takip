# Piyano nota takibi uygulaması: tasarım

Tarih: 20 Aralık 2026
Durum: Onay bekliyor

## Amaç ve neden

Akustik piyano çalan bir piyanist için tablette (iPad ve Android) çalışan bir uygulama. Uygulama piyanisti mikrofondan dinler, notanın neresinde olduğunu bulur, çalınan ölçüyü sayfa üzerinde işaretler ve sayfayı kendiliğinden çevirir. Piyanist çalarken sayfa çevirmek için elini klavyeden kaldırmak zorunda kalmaz.

## Hedefler

- Ekranda orijinal PDF sayfası görünür. Nota yeniden dizilmez, piyanist alıştığı görüntüyü görür.
- Çalınan ölçü sayfa üzerinde renkli bir kutuyla işaretlenir.
- Piyanist sayfanın son satırına geldiğinde sayfa kendiliğinden çevrilir.
- Takip tempo değişikliklerine uyar: piyanist hızlanır, yavaşlar, rubato yapar ya da duraklarsa takip kopmaz.
- Takip şaşarsa piyanist ilgili ölçüye dokunarak konumu düzeltir ve takip oradan devam eder.
- Aynı kod hem iPad'de (Safari) hem Android tablette (Chrome) çalışır. Uygulama ana ekrana simge olarak eklenebilir.
- Çalarken ekran kararmaz.

## Hedef olmayanlar (ilk sürüm)

- Uygulamanın içinden yeni PDF yüklemek. Notaları ben çeviririm (aşağıdaki "Nota hazırlama" bölümüne bakın). Uygulama içinden yükleme ileride bir sunucu gerektirir.
- App Store ve Google Play'de yayımlamak.
- Çalınanı notaya dökmek (transkripsiyon), yanlış nota uyarısı ya da çalış puanlaması.
- Vokal partisini takip etmek. Yalnızca piyano partisi dinlenir.
- El yazısı ya da kötü taranmış notalar.
- Dijital piyanoyla MIDI bağlantısı.

## Başarısızlık sayılacak durumlar (teknik olarak çalışsa bile)

- Sayfa geç çevrilirse, yani piyanist sayfanın son ölçüsünü bitirdiği hâlde yeni sayfa gelmemişse.
- Piyanist duraklayınca ya da yavaş bir pasajda takip ileri kaçarsa.
- İşaret sürekli titreyip ölçüler arasında gidip gelirse.
- Sayfa çevirme gecikmesini önlemek için piyanistin ekrana bakıp dokunması gerekirse.

## Ölçülebilir başarı ölçütleri

- Sentezlenmiş test kayıtlarında (nominal tempo, %20 yavaş, %20 hızlı ve rubato) işaretlenen ölçü, zamanın en az %90'ında doğru ölçüde ya da bir ölçü yakınında olmalı.
- Sayfa çevirme, sayfanın son ölçüsü başlamadan önce gerçekleşmeli.
- Sesin gelmesiyle ekrandaki işaretin değişmesi arasındaki gecikme 0,5 saniyenin altında olmalı.
- Gerçek piyanoda son kabul testini Tevfik yapar.

## Kısıtlar

- Piyano akustik olduğu için giriş tablet mikrofonundan gelir. Mikrofon HTTPS ister. Uygulama HTTPS üzerinden sunulmalı.
- Nota kaynağı MuseScore.com'dan alınmış PDF. PDF'in üzerindeki "paylaşılması ve çoğaltılması yasaktır" notu nedeniyle uygulama herkese açık bir adreste notalarla birlikte yayımlanmamalı.
- Audiveris tarayıcıda çalışmaz. Nota çevirme işlemi uygulamanın dışında, bu ortamda yapılır.

## Seçilen yaklaşım

Web uygulaması (PWA). Mağaza uygulaması (Flutter) iPad derlemesi için Mac, Xcode ve Apple geliştirici hesabı gerektirdiği için elendi. Mağaza ileride gerekirse aynı kod Capacitor ile sarılarak mağazaya konabilir.

## Kararlaştırılan "nasıl"lar

### Nota hazırlama (çevrimdışı, bende)

1. PDF, Audiveris 5.9 ile MusicXML'e çevrilir (`score.mxl`). Audiveris ayrıca her ölçünün sayfadaki konumunu içeren proje dosyasını (`score.omr`) üretir.
2. Bir hazırlama betiği bu iki dosyadan uygulamanın okuyacağı tek bir `score.json` üretir: her ölçü için sayfa numarası ve sayfadaki kutu (x, y, genişlik, yükseklik); her ölçü için yalnızca piyano partisinden beklenen notalar ve vuruş cinsinden başlangıç zamanları; tempo ve ölçü bilgisi.
3. PDF sayfaları tablet ekranına uygun çözünürlükte resme çevrilir.

"I Have Nothing" için 1. adım tamamlandı: 63 ölçünün 63'ü bulundu, ton değişiklikleri doğru, piyano partisinde 126 porte ölçüsünden 4'ünde ritim süresi hatası var.

### Takip motoru (tarayıcıda)

- Mikrofon sesi Web Audio ile alınır. Her ~46 ms'de bir ses kesitinin kroma özelliği (12 perdenin enerjisi) ve yeni basılan tuşları yakalamak için başlangıç (onset) gücü hesaplanır.
- Notadan aynı biçimde beklenen bir kroma dizisi üretilir.
- Canlı dizi ile beklenen dizi, çevrimiçi dinamik zaman bükmeyle (online DTW) sürekli hizalanır. Bu yöntem tempo farklarını doğal olarak karşılar.
- Titremeyi önlemek için konum yumuşatılır. Sessizlikte (duraklamada) konum ilerlemez.
- Piyanist bir ölçüye dokunursa hizalama o ölçüden yeniden başlatılır.

### Arayüz

- Dikey kullanımda tek sayfa, yatay kullanımda yan yana iki sayfa.
- Başlat/Durdur düğmesi; eser seçimi (ilk sürümde tek eser).
- Sayfa çevirme: piyanist sayfanın son satırına geçtiğinde bir sonraki sayfa gösterilir.
- Ekranın kararmaması için Screen Wake Lock kullanılır.

### Test

- Burada piyano çalınamadığı için takip motoru, MusicXML'den piyano sesiyle sentezlenen kayıtlarla test edilir (farklı tempolar, rubato, duraklama ve arka planda gürültü). Testler Node ortamında, tarayıcı olmadan da çalışır.
- Arayüz Playwright ile iPad ve Android tablet ekran boyutlarında denenir.

### Teknoloji (benim önerim)

TypeScript ve Vite. Hazırlama betikleri Python (music21). Ağır bir arayüz kütüphanesi kullanılmaz.

## Uygulayıcıya bırakılanlar

- Kroma çözünürlüğü, DTW pencere boyutu ve yumuşatma parametreleri test sonuçlarına göre ayarlanır.
- Sayfa çevirmenin tam anı (son satır başı ya da son iki ölçü), sentez testleri sonrası belirlenir.

## Barındırma ve nota paketleri (karara bağlandı)

- Claude'daki özel sayfalar mikrofona erişemediği için kullanılmaz.
- Uygulama, içinde hiçbir nota olmadan, Tevfik'in GitHub hesabındaki bir depodan GitHub Pages ile HTTPS üzerinden yayımlanır.
- Her eser, sayfa görüntülerini ve `score.json`'u içeren tek bir nota paketi dosyası (`.zip`) olarak hazırlanır. Tevfik paketi tablette bir kez uygulamaya açar, uygulama paketi tarayıcının kendi depolama alanında (IndexedDB) saklar. Notalar hiçbir zaman depoya ya da yayına girmez. `data/` klasörü depodan hariç tutulur.
- Ek test ölçütü: Paket yükleme ve saklama iPad Safari'de ve Android Chrome'da çalışmalı. Uygulama kapatılıp açıldığında yüklenen eser kaybolmamalı.
