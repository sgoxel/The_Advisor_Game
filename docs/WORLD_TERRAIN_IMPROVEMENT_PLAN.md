# Dünya topoğrafyası — sonlu iyileştirme planı (2 Ocak 2027)

## Hedef ve mevcut kanıt
Gerçekçi düz/yokuşlu araziler, dağlar, tepeler, sırtlar, vadiler, kıyılar, nehirler ve şehirler SEED ile ortak fiziksel yüzeyden üretilir. Oyun yüksek sadakatli jeoloji simülasyonu değildir. Gerçek dünyanın 1/10 yarıçapındaki dünyada oyuncu ve yerel metreler korunur. Mevcut kaynak: 620m anakara, 180m ada yumuşak üst sınırı; 90 source-unit kıyı rampası; 6 source-unit yaklaşık92m dry riverbank; 1400m şehir tesviye alanı; 12–27m izole küçük landform. Geçmiş Kerran gerçek FPS ova8.4/tepe8.2/vadi5.8/dağ5.2. Vadi R2 6.7; yayınlanmadı. Kerran 0/78 yatak9m, ±100m89–91m; 2/65 yatak−0.45m, ±100m222–224m. Örnekler tüm dünyayı temsil etmez.

## Ölçüm ve iş sırası
[USGS arazi biçimleri](https://pubs.usgs.gov/sim/3085/downloads/SIM3085.pdf), [USGS drenaj ve arazi türevleri](https://www.usgs.gov/ngp-standards-and-specifications/elevation-derived-hydrography-data-acquisition-specifications-16) referansı. 50,250,1000m pencereleri; ham ve birleştirilmiş yükselti, min/max farkı, medyan/p90/p95 eğim, yön, eğrilik, sırt/zirve/etek/çukur/vadi sınıfı, doğal su akışı, gerçek render/çarpışma karşılaştırması. A/K/M SEED, sabit gerçek FPS 1280×720/1000m, 2000m yalnız tanı. Referans yerler önceden sabitlenir. Yükseklik artırarak tüm ovayı değiştirmeyiz; kabul edilen eski SEED/kayıt kimliği korunur. Yeni dünya tarifinde ortak sürüm; cache anahtarı SEED+terrain/recipe revision, eşleşen ikinci çağrıda 0 tekrar üretim. SG ajan, işlev/native, EVPC performans/Blender, Cloud son fallback, görsel GitHub testi yok; yalnız zorunlu CI.

| İş | Ölçülebilir kapanış |
|---|---|
| #1163 / WP-S003-004-004 | 3 SEED × 4 sabit örnek, gerçek referans + ham/final/native ölçümleri; her gerçek FPS >8/10, var olan geçerli davranış ve cache korunmuş; diğer işler aynı kanıtları tekrar çalıştırmaz. |
| #1498 / WP-S003-004-005 | 4 kesit, her yapay kesitte p95 fazla kuru kıyı eğimi ≥%50 azalma, su/bed/bridge aynen; 3 gerçek vadi görüntüsü >8. |
| #1499 / WP-S003-004-006 | 9 ölçüm (dağ/tepe/ova × 3 SEED), uygun dağ sınıfı 1km² >150m relief ve ≥%50 alan ≥%8 eğim ya da mevcut sınıfı koruyan kanıt; tepe 31–90m sınıfı, ova değişmez; 6 gerçek görüntü >8, gömülü native kaya/uçurum. |
| #1501 / WP-S003-004-007 | 6 sabit kıyı kesiti, uygun iki sınıfta medyan geçiş genişliği ≥%25 ayrışma; 2 gerçek sahne >8, deniz seviyesi/korunan kıyı ve bağlantılar aynı. |
| #1500 / WP-S003-003-002 | Yeni tarif 9 gerçek kaynak havzası, 0 döngü/çıkışsız yanlış kol, ≥%95 düşük bağlı hücre uyumu, yasal çıkış ya da gerçek kapalı havza, 3 native sahne, cache/sınır tutarlılığı, eski dünyalar değişmez. |
| #1486/#1487 | Doğal yokuşlu ana yollar; gerçek kapı sayısı ve yönleri; tüm kabul edilen dış bağlantılar ana arter; yerel ev temel tesviyesi; uygun olmayan alan kapasite dışı; fiziksel kaynak/yerel native. |

Her iş önce finite kaynak ölçümü, sonra en küçük uygulanabilir düzeltme, ilgili kod/fizik testi, iki olumlu bağımsız kontrol ve normal yayın doğrulaması. Sonuç kayıt ile eşleşmiyorsa tamamlandı denmez; gerekli bağımlılık açıkça kaydedilir. Bir işlem aynı oyuncu etkisini korumuyorsa geri alınır. Fazladan ucu açık görev veya yeni sistem açılmaz. Agent: Agent #1
