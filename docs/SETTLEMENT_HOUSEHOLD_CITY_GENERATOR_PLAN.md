# Hane bazlı, SEED ile çeşitlenen şehir üretimi
**Durum:** 2 Ocak 2027, ürün planı ve kabul kriterleri. Bu belge yeni sürümde uygulanacak kuralları tarif eder; kaynak planı, gerçek native kabul ve canlı yayın aynı şey değildir.

## 1. Hedef

Gerçekçi şehir mekanikleri olan, oyuncu odaklı ve akıcı oyun. Yüksek sadakatli bir şehir/ekonomi simülasyonu kurulmayacak. Tek deterministik şehir üreticisi; yerleşim ölçeği, SEED, gerçek konum/arazi, yol ağı, yerleşim biçimi, tema ve doğrulanabilir işlev talebi ile parametrelenecek. Geçerli eski kayıt/ev/adres ve geometri değiştirilmeyecek. Yeni tarifler ayrı sürüm kimliğiyle, bir defa üretilip doğrulanacak ve yeniden kullanılacak. Ev hacmi ve şehir alanı gerçek ihtiyaca göre birlikte ölçeklenir: uygun stok yapı sınıfı, kat/oda/erişim ve doğrulanmış hane kapasitesi; şehirde toplam konut/ticaret/kamu/yol/üretim alanı ihtiyacı. Küçük eve zorla fazla kişi sığdırılmaz, fiziksel çarpışma keyfî oranla ölçeklenmez. Aynı hane tipi için SEED ile çeşitli desteklenen ev şekli, gerçek en-boy oranı, kat/çatı ve oda düzeni seçilebilir; birebir aynı brüt hacim şart değildir, ASGARİ kullanılabilir yaşam hacmi, gerçek oda/uyku kapasitesi ve erişim koşulları korunur. Uygun daha büyük varyasyon serbesttir, desteklenmeyen biçim/pseudo kapı ya da düşürülmüş kapasite kabul edilmez.

## 2. Onaylanan yerleşim ölçekleri

Hane hedefi NPC sayısından bağımsızdır. Önce şehir planı ve gerçekten oturulabilir evler, ardından gerçek hane üyeleri.

| Yerleşim | Hedef hane aralığı | Şematik örnek hane/nüfus/çalışan |
|---|---:|---:|
| Mezra | 5–19 | 12 / 24 / 15 |
| Köy | 20–79 | 50 / 100 / 60 |
| Küçük kasaba | 80–199 | 140 / 280 / 168 |
| Kasaba | 200–399 | 300 / 600 / 360 |
| Şehir | 400–699 | 550 / 1.100 / 660 |
| Başkent | 700–1.000 | 1.000 / 2.000 / 1.200 |

Bu örnekler planlama öngörüsüdür. H=gerçek kabul edilmiş oturulabilir hane sayısı; yeni mantıksal nüfus üst sınırı min(floor(2.5H), gerçek doğrulanmış toplam konut kapasitesi), referans 1.5–2.5×H; kapasite yetmezse açık şekilde eksik bildirilir. Öngörüde H1+H2+H3=H; P=H1+2H2+3H3 şeklinde SEED ile 1/2/3 kişilik hane tipi karışımı seçilir (250/500/250, H1000/P2000 için sadece örnek). Gerçek bir kişilik hane tam bir, iki kişilik tam iki, üç kişilik tam üç kabul edilmiş üyeye sahip olur. Uygun ev yoksa açık hane/kapasite eksiği; zorla fazla kişi yerleştirme veya sessizce küçültme yok. Yeni ev programı gerçekçi yaşam, uyku, yemek hazırlama, yıkanma, depolama, kapı/pencere ve mobilya erişimi içermeli; oda sayısı veya uyku paleti tek başına kapasite kanıtı değildir. Her iş sahibi hane üyesinin kendi kimliği/rolü/zaman çizelgesi vardır. En az bir potansiyel çalışan yetişkin/oturulan hane, yaklaşık %60 çalışan hedefi (W=max(H,ceil(0.6P)) öngörüsü); işyeri kapasitesi eksikse iş veya çalışan atanmış gibi gösterilmez. Eski yüksek sıralı kimlikler, mülk/adres ve etkileşimli kayıtlar korunur. Yeni aile üyeleri eski tekil NPC kodlarına takma ad olarak atanmaz.

## 3. Şehir biçimi ve tema (bağımsız parametreler)

Aynı üretici üç uygun biçimden seçim yapabilir:

- A — merkezî pazar ve organik bağlı mahalleler.
- B — mevcut ana yol/arazi omurgası boyunca bağlı yan mahalleler.
- C — birden çok bağlantılı yerel merkez ve dağıtılmış pazar/su noktaları.

Seçim gerçek SEED, yerleşim ölçeği, mevcut yol bağlantıları, fiziksel arazi eğimi/hidrografya ve desteklenen kaynak özellikleriyle deterministik olmalıdır. Uygun olmayan biçim reddedilir; ev/yol/tesis çakışması için sahte geçiş veya 16 rastgele aday döngüsü kullanılmaz. Katı ev dizilimi veya her şehirde aynı halkalar şart değildir.

Üç temel tema ayrı bir parametredir:
- Savunma şehri: kurgusal şehir muhafızları, garnizon yaşam/çalışma mekânları, idari/kamusal hizmet ve destek işyerleri; gerçek taktik veya silah işlevi yok.
- Ticaret şehri: pazar, han, dükkân, depo, zanaat/ticaret meydanları ve ulaşılabilir hizmetler.
- Tarım şehri: tarla, bostan, meyve bahçesi, mera, çiftlik ve gıda işçilik alanları.

Tema, kanıtlanmış kaynak konumu ve desteklenen mekân türlerine göre role/işlev/alan/varyasyon önceliğini değiştirir; biçimi tek başına belirlemez. Her biçim temaya uyabilir; üç ayrı kod sistemi kurulmayacak. Bir kaynak veya mekân yoksa tema/işlev uygunluğu belirsiz kalır, uydurulmaz.

### Başkent için onaylanan ilk öngörü profili

1.000 hedef hane, yaklaşık 2.000 kişi, 1.200 öngörülen çalışan. Henüz hiçbir gerçek NPC oluşturulmaz.

| İşlev | Referans oran | Öngörü çalışan |
|---|---:|---:|
| Tarım/hayvancılık | %40 | 480 |
| Zanaat/üretim | %20 | 240 |
| Ticaret/taşıma | %12 | 144 |
| İnşaat/bakım/kamu altyapısı | %10 | 120 |
| Han/lokanta/kişisel hizmet | %7 | 84 |
| Kurgusal asker/şehir muhafızı | %6 | 72 |
| Yönetim ve kamu | %3 | 36 |
| Hekim/eğitim/dini hizmetler | %2 | 24 |
| Toplam | %100 | 1.200 |

Bu başkent referansı başka yerleşimlere zorla uygulanmaz. Tema/ölçek/SEED ile yapılandırılmış dağılım, tam sayı toplamlarını koruyan deterministik dağıtım ve gerekli gerçek hizmet rolleriyle uyumlu olmalı. Önerilen tema profil varyantları (henüz evrensel sabit değil): tarım ağırlıklı; ticaret/zanaat ağırlıklı; kurgusal muhafız/kamu ağırlıklı. Gerçek işyeri, çalışan/ziyaretçi kapasitesi ve rota kabulü sonrasında gerçek görev ataması yapılır. İnsan sayısından otomatik dükkan sayısı tahmin edilmez; gerçek/öngörülen şablon kapasitesi beyan edilir, yoksa açık eksik. Ticaret ve kamusal/hizmet binalarında da SEED şekil çeşitliliği mümkündür, ancak asgari kullanılabilir hacim/alan ve erişim gereken EŞZAMANLI çalışan+ziyaretçi kapasitesiyle orantılıdır. Hem uygun bina büyüklüğü hem de işlev/mekân sayısı değerlendirilir; ayrı tepe saatlerini gerçek eşzamanlı sayı gibi toplama, nominal metadata fiziksel kapasite değildir. Gerçek sınıf/oda/kapı kapasitesi kabulünden sonra iş ve ziyaretçi atanır. Meslek adı tek başına fiziksel işyeri kanıtı değildir.

## 4. Surlar, kapılar ve üretim kuşağı

Bütün yerleşim tipleri bir gerçek çevre korumasına sahiptir. Aynı mevcut duvar/kapı sisteminde ölçek ve tema varyasyonları: mezra basit kesilmiş kütük çevre duvarı; köy ahşap palisade; küçük kasaba/kasaba uygun ahşap-taş biçim; şehir/başkent taş sur, mevcut desteklenen kule ve kurgusal muhafız/kamu noktası görünümü. Gerçek geçilebilir kapılar, yerel bağlantılar ve görünür fiziksel çarpışma doğrulanacak. Desteklenmeyen model/özellik açıkça eksik kalır; taktik tasarım veya ayrı güvenlik simülasyonu kurulmaz.

Yerleşim çekirdeği dışında, dış sur/çevre koruması İÇİNDE üretim kuşağı (tarla, bostan, meyve bahçesi, mera, çiftlik). İç feeder yollarla erişim, sur dışı kapıya çıkmadan. Gerçek kaynak/topografya/uygun zemin ve erişim ölçülür. Üretim alanı görsel varlığı, bütün şehrin beslenme kapasitesi veya canlı hayvan sayısı kanıtı değildir.

## 5. Üretim sırası (plan ilk, NPC son)

1. Yerleşim ölçeğini, uygun biçimi/temayı ve hedef haneleri SEED ve gerçek konum verisiyle belirle.
2. Öngörülen nüfus/iş gücü/rol grupları ve talep tablosunu üret; NPC oluşturma. İşlevlerin **sayı ve büyüklük** önceliklerini mevcut desteklenen şablonların açık öngörülen kapasitesine göre çıkar; belirsiz/verisi yoksa eksik bırak.
3. Ana yol/bağlantı ve araziye göre mahalle/kamusal/ticari/üretim alanlarını ayır; pazar, dağıtılmış kuyu/meydan, işyeri, kamu/guard, park/bahçe, iç tarım kuşağı, duvar ve girişleri planla. Öncelikli saha rezervleri sokak/konutla çakışmaz. Konutlar tek tip sabit ayak izi yerine SEED ve mahalleye uygun, desteklenen gerçek yapı sınıfı/hacim karışımıyla planlanır; her birinin tam döndürülmüş zarfı, saçak, giriş, yaklaşım ve uygun bahçe ihtiyacı korunur. Uygun alan yoksa ölçülmüş kapasite eksikliği kadar en küçük meşru plan genişlemesi; sabit +%10 yok.
4. Gerçek geometriden legal, birbirine çakışmayan konut ve tesis adaylarını kabul et. Yol cephesi, gerçek giriş, geçilebilir bağlantı, doğal zemin, duvar/kapı ve kamu/komşu alanları korunur. Kaynak aday sayısı, native fiziksel kabul, gerçek oturulabilir ev ve gerçek atanmış hane ayrı sayaçlardır.
5. Kabul edilmiş dış ev konumu, SEED, dış biçim/minimum hacim, kapı ve yaklaşım, desteklenen hane sınıfının doğrulanmış tarif kapasitesiyle gerçek kişi kimlikleri oluştur. **Mevcut lazy iç mekân davranışı korunur:** şehir kurulurken tek tek evlerin iç oda/mobilya geometrisi oluşturulmaz ve bütün şehir için native oda testi zorlanmaz. Gerçek desteklenen sınıf tarifini temsili native fiziksel kanıtla doğrula, her evin detayını oyuncu yaklaştığında aynı SEED ile mevcut on-demand iç mekân sistemi tarafından üretip yerel fit/erişim kontrolü yap. Geçerli oda/eşya kaydını mevcut #1461 cache üzerinden yeniden kullan. Uygun olmayan tarif/yerel durum açık eksik, kapasite uydurulmaz. Eski kayıtlara müdahale etme.
6. Gerçek ve yasal işyeri/venue kapasitesi, rol uygunluğu ve planlanmış çalışma/ziyaretçi zaman aralıklarına göre gerçek iş/rol/yakın erişim ve boş zaman mekânlarını ata. Yeni talep ve yerleşim farklıysa eksikliği kaydet, ihtiyaç kadar bölgesel alan ayır veya gerçek üye sayısını sınırla. Yeni kaynak verisi olmadan bitmeyen denemeler yok.
7. Geçerli statik planı mevcut cache ve işçi altyapısında doğrulanmış sürüm/SEED/settlement/terrain/roads/reservations/household/demand revizyonu ile bir kere kaydet. Yalnızca girdi değişen bağımlı kayıt geçersizleşir. Mutable oyuncu profili/etkileşim/değişiklikler ayrı.
8. Oyun sırasında yalnızca mevcut saat ve oyuncunun yakın/etkileşim alanındaki NPC’lerin indeks kayıtlarını oku, gerekli yerel actor/animasyon/fizik/diyalog çalışsın. Oyuncu teması olmayan dünyada rota geçmişi, her kare bütün şehir için meslek/ekonomi veya tüm NPC'nin fizik hesabı yok. Aktif NPC bütçesi mantıksal nüfus sınırı değildir.

## 6. Mevcut testten öğrenilenler (uygunluk kanıtı değil)

İlk Ashcrest 1.000 hane referans kaynak planında 1.020 aday, 59.62 ha çekirdek, yaklaşık 14.69 km kaynak yol, 1.613 m² kaynak park/meydan/bahçe alanı. Pazar varışına 2B kaynak ağında ortanca yaklaşık 506m/maksimum 945m; kuyu yaklaşık 488m/927m. Bu yüzden tek çevresel hizmet yerine erişilebilir dağıtılmış noktalar gerekli. Kaynak ağ tahmini fiziksel yol garantisi değildir.

Son sur içi tarım kaynak adayı 1.030 aday konut, 7/7 kaynak uygun tarım/farmstead alanı, altı iç bağlantı; çekirdek yarıçapı yaklaşık433m, dış sur tarifi yaklaşık496m. Örnek gerçek native testlerde seçilen mera giriş/çıkışı, seçilen ana kapı ve taş duvar birleşimleri, bir önceki kaynak planın 14/14 dış ev yaklaşımı ve bir geometrik parsel ayak izi başarılı. İkinci kapı yerel bağlantısı, tüm konut kabulü/hane kapasitesi, tüm venue/iş kapasitesi ve gerçek NPC ataması henüz tamamlanmadı. Kaynak uygunluk sayıları native-sertifikalı tamamlanmış konut sayısı değildir. Paylaşılan native alan parçalarının dedüplikasyonu önceki source kapsam tahmininde yaklaşık 825 benzersiz alan yerine 12.136 tekrarlı istekten kaçınabildi; kesin bütün şehir süresi ölçülmedi. Bu optimizasyonu üretim aşamasında kullan, frame başına değil.

## 7. İş paketleri, bağımlılıklar ve bitiş koşulları

| İş | GitHub | Somut çıktı |
|---|---|---|
| Gerçek oturulabilir hane ve nüfus | #1483 | Yeni/legacy kimlik ve kapasite ayrımı, iki SEED ve gerçek örnek konut kapasitesi, deterministik hane üyeliği/işgücü ihtiyacı |
| Mahalle, biçim, tema ve sur içi kuşak | #1487 | Altı ölçek, üç biçim ve üç uygun tema, source+native örnekler, legal yol/kapı/konut/üretim alanı, fiziksel lot ve topografi bağımlılıkları |
| Ticaret, kamu ve rol kapasitesi | #1485 | Öngörülen/gerçek worker+visitor/site talebi, gerçek admitted slot/alan/meslek, explicit shortage |
| Oyuncu odaklı işlemler | #1496 | Gerçek yerel actor indeks ve mevcut hareket/rotanın korunması, uzak NPC işleme sayısı 0 |
| Bir kerelik geçerli şehir planı cache | #1497 | Tek üretim/tek geçerli kayıt, tekrar 0 duplicate, exact invalidation/worker/kota |

Bağımlılıklar: #1482 legal parsel/giriş, #1486 gerçek topoğrafya ve yol, #1484 gerçek venue erişim/kapasitesi; #1457/#1458/#1478 yerel current-time lookup/rota; #1461/#1469 mevcut cache altyapısı. Mevcut işleri tekrarlayacak ikinci scheduler, geometri veya depolama sistemi kurulmayacak. #550 kapsam dışında.

Sıra: öngörü+uyumlu plan → gerçek geometri/kapasite → hane/rol ataması → geçerli cache ve yerel fiziksel çalışma → gerçek oyun kabulü. Her alt iş için kaynak/sentetik ile gerçek native/oyun ayrımı raporlanır. SEED formülleri hızlı olmalıdır: sabit parametreli üretim + mevcut yerel mekânsal indeks, aynı gerçek girişler için tekrar hesaplama sıfır, yalnızca ölçülen darboğazları optimize et. İzole ilk forecast örneğinde kaynak plan ~6.4s ve kaynak survey ~5.4s olarak ayrı ölçüldü; bunlar üretim başlangıç hedefi değildir. Aynı SEED/tarif ve cihazla soğuk üretim, geçerli tekrar okuması ve gerçek yerel sahne ölçülür; veri doğruluğu/çarpışma atlanarak hız iddiası yapılmaz. Actual örnekler: altı yerleşim ölçeği için deterministik source plan; uygun SEED/konumlarla üç biçim ve üç tema görünür veya uyumsuzluk açık; farklı ölçeklerde gerekli fiziksel örnek ve gerçek yerel erişim; önceki geçerli kayıt/geometry regression; gerçek native kabul sayaçları, kaynak vs actual NPC sayısı, worker/visitor kapasite açıkları. Gereksiz aynı test yeniden çalışmaz; değişen bağımlılık ve gerçek yeni özellik hedeflenir. SG işlevsel/native ve 1280×720 gerçek oyun; EVPC matched FPS/performans ve Blender için, Cloud son fallback. Mevcut iki bağımsız olumlu kontrol ve zorunlu CI sonra exact bare published oyun doğrulaması. Performans kötüleşirse optimize veya güvenli geri al. Kullanıcının sürüm seçimi/tema/yerleşim örnekleri roadmap üzerinden güncellenir.

## 2 Ocak 17:27–33 — gerçek dış yol ağı ve topoğrafya

Şehirlerarası gerçek yol sayısı, yönleri ve kesişimleri kapı ve iç ana cadde ağını belirler. 180° varsayımı yoktur. Ashcrest örneğinde iki dış yol ~73° açıyla ayrılır; ikinci kapının kaynak planda yerel bağlantısı eksiktir. Her geçerli dış yol, gerçek kapıdan fiziksel genişlik ve eğim uyumlu bir ana caddeye devam eder; patika/tarla yolu yerine ana ağ, ardından sokak ve parseller. Doğal yükselti, eğim, vadi, su ve uçurumlar önce bir kez ölçülüp önbelleğe alınır. Yamaçtaki veya uçurum kenarındaki şehir yalnızca gerçek uygun SEED arazi/erişim varsa üretilir; eğimli/erişilemez parseller kullanılabilir kapasiteden düşer, uygun yönde genişleme veya açık eksik kapasite raporu. Mevcut şehir çapında merkez kotuna tesviye (1400 m, ±3 m) ve düşük-eğim siting bias tanılanmıştır; yeni tarifte genel tesviye yerine yalnızca ihtiyaç duyulan sınırlı ev/tesis temel kotu ve güvenli yol koridoru düzeltmesi. Ana yolların doğal yokuşları korunur; eski dünyalar değişmez. Ortak yükseklik/çarpışma kaynağı main ve worker'da aynı olmalıdır. #1163, #1486, #1487, #1482. Kabul: gerçek düz ve uygun eğimli SEED örneği, ölçülen ham/son yükseklik ve eğim, dış-ana yol kesintisizliği ve genişlik, geçerli parsel/temel/kapı, tekrar cache, gerçek göz hizası FPS görüntüsü; varsayımsal çizim fiziksel kanıt değildir.

Agent: Agent #1
