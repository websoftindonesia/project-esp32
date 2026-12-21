# Project ESP32 — IoT Lab

Prototype IoT lokal berbasis ESP32 DevKit V1, Ebyte E01-ML01DP5 (nRF24L01+), dan dashboard web responsif HTML, CSS, serta vanilla JavaScript. Tidak membutuhkan internet untuk dashboard perangkat.

## Fitur

- ESP32 menjadi Wi-Fi Access Point yang melayani dashboard dari LittleFS.
- Status koneksi Wi-Fi, jumlah klien, alamat IP, uptime, dan deteksi modul radio.
- Pengujian paket RF24 secara manual, dengan statistik paket, ACK, kegagalan ACK, dan durasi transaksi sukses.
- Kontrol GPIO2 (LED onboard bila ada; tidak diasumsikan semua board memiliki LED tersebut).
- Log aktivitas pada sesi browser, polling setiap 3 detik.
- Mode demo yang jelas diberi label simulasi.
- Firmware penerima opsional untuk pengujian ACK antardua perangkat.

**Batasan:** tidak ada sensor tambahan pada daftar komponen. Persentase baterai, tegangan, arus, status pengisian, dan status saklar fisik tidak dapat diukur oleh firmware ini. Tombol di web bukan pengendali saklar daya fisik. Saat saklar memutus daya, dashboard tidak dapat dijangkau. Statistik reset saat ESP32 restart. ACK radio tidak menjamin aplikasi penerima telah memproses pesan.

## Struktur

```
project-esp32/
├── data/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── include/
│   └── radio_config.h
├── src/
│   ├── gateway.cpp
│   └── receiver.cpp
├── tests/
│   └── dashboard.test.cjs
├── platformio.ini
├── .gitignore
└── README.md
```

## Komponen

| Komponen | Peran |
|---|---|
| ESP32 DevKit V1 | Mikrokontroler & server web lokal |
| E01-ML01DP5 | Radio SPI 2,4 GHz |
| Penaik tegangan 5 V | Bagian suplai board jika kompatibel |
| Modul cas | Pengisian baterai sesuai jenis baterai/modul |
| Baterai | Sumber daya perangkat |
| Saklar ON/OFF | Memutus/menyambung rangkaian daya secara fisik |
| Kapasitor (asumsi dari istilah “kapasitas”) | Decoupling suplai sesuai rancangan |

### Sambungan sinyal SPI (uji prototipe)

Cabut daya sebelum merangkai. Cocokkan label pin pada modul yang sebenarnya, bukan orientasi gambar toko. Pasang antena yang sesuai sebelum menggunakan radio.

| Pin E01-ML01DP5 | ESP32 / suplai |
|---|---|
| GND | GND bersama |
| VCC | **Suplai 3,3 V stabil yang memadai** |
| CE | GPIO26 |
| CSN | GPIO27 |
| SCK | GPIO18 |
| MOSI | GPIO23 |
| MISO | GPIO19 |
| IRQ | Tidak terhubung (polling) |

E01-ML01DP5 memiliki suplai 2,0–3,6 V menurut pabrikan, dengan kebutuhan arus TX yang dapat mencapai 140 mA pada daya maksimal. **Jangan gunakan keluaran boost 5 V langsung untuk VCC radio.** Pastikan regulator 3,3 V memadai dan decoupling sesuai rekomendasi pabrikan. Bila regulator board tidak memadai, diperlukan regulator 3,3 V eksternal yang sesuai.

Mulai pengujian dengan suplai USB yang sesuai untuk ESP32 dan suplai radio 3,3 V yang telah diverifikasi. Tidak ada skema sambungan baterai, modul pengisian, boost, atau kapasitor dalam proyek ini karena spesifikasi dan tipe komponen daya belum diketahui. Jangan mengisi atau memakai baterai dengan modul yang tidak cocok; identifikasi kimia, tegangan, proteksi, arus beban, polaritas, dan nilai kapasitor terlebih dahulu. Hindari menyambungkan dua sumber daya pada board tanpa mengetahui rangkaian proteksinya. Gunakan pengaturan frekuensi/daya radio sesuai peraturan setempat.

## Upload dengan PlatformIO (VS Code)

1. Pasang VS Code dan extension PlatformIO IDE (atau PlatformIO Core).
2. Buka folder proyek ini. Pilih environment `gateway`.
3. Di `src/gateway.cpp`, ubah `AP_PASSWORD` menjadi password kuat (minimal 8 karakter) sebelum dipakai. SSID default: `ESP32-IoT-Lab`.
4. Sambungkan ESP32 melalui USB dan buka terminal PlatformIO.

```bash
pio run -e gateway
pio run -e gateway -t upload
pio run -e gateway -t uploadfs
pio device monitor -b 115200
```

`uploadfs` mengunggah folder `data/` sebagai LittleFS. Ulangi upload filesystem bila HTML/CSS/JS berubah. Pastikan monitor serial ditutup saat melakukan upload apabila port sedang digunakan.

5. Hubungkan laptop/HP ke Wi-Fi `ESP32-IoT-Lab` dengan password yang sudah ditentukan pada firmware.
6. Buka `http://192.168.4.1/` (atau IP aktual dari serial monitor). Jika ponsel memperingatkan jaringan tanpa internet, tetap pilih jaringan lokal.
7. Periksa indikator modul radio dan uji kontrol output GPIO2. 

### Uji perangkat kedua (opsional)

Untuk ACK nyata, gunakan **ESP32 kedua serta modul RF24 kompatibel kedua** yang telah diberi suplai sesuai spesifikasi. Firmware `receiver` menggunakan pin, alamat, channel, bitrate, dan ukuran paket yang sama dengan gateway.

```bash
pio run -e receiver -t upload
pio device monitor -b 115200
```

Kirim paket melalui tombol pengujian di dashboard. Jika ACK diterima, receiver seharusnya mencatat paket pada Serial Monitor. Tanpa receiver, hasil normal adalah “tanpa ACK”; hal tersebut tidak membuktikan modul gateway rusak.

## Preview tanpa ESP32

Buka `data/index.html` langsung di browser. Mode demo aktif otomatis untuk `file://`. Alternatif:

```bash
python -m http.server 8080 --directory data
```

Buka `http://localhost:8080/?demo=1`. Mode demo mensimulasikan kontrol, paket, ACK, dan status perangkat. Data demo tidak berasal dari perangkat keras. Jika endpoint perangkat tidak tersedia dalam mode normal, dashboard menampilkan status offline, tidak beralih diam-diam ke simulasi.

## API lokal

| Metode | Endpoint | Keterangan |
|---|---|---|
| GET | /api/status | Status JSON perangkat |
| POST | /api/ping | Kirim satu paket RF24, dibatasi sekali per 1,5 detik |
| POST | /api/output | Body form: `state=on` atau `state=off` |

POST meminta header `X-ESP32-Control: 1` dan hanya menerima nilai output valid. Ini pembatas browser lintas-origin sederhana, **bukan autentikasi penuh**; prototipe hanya untuk jaringan Wi-Fi lokal yang dipercaya. Jangan buka port ke internet. Gunakan metode POST melalui dashboard, bukan GET, untuk mengubah perangkat.

## Pengujian

```bash
node --test tests/dashboard.test.cjs
node --check data/script.js
```

Uji ini memeriksa konsistensi aset, UI, endpoint, konfigurasi dan batasan; tidak menggantikan kompilasi firmware atau pengujian perangkat fisik.

## Referensi

- Ebyte E01-ML01DP5 (spesifikasi dan pin): https://www.cdebyte.com/products/E01-ML01DP5/1 dan https://www.cdebyte.com/products/E01-ML01DP5/2
- RF24 library: https://rf24.readthedocs.io/
- ESP32 Arduino Wi-Fi: https://docs.espressif.com/projects/arduino-esp32/en/latest/api/wifi.html
- PlatformIO ESP32 / LittleFS: https://docs.platformio.org/en/latest/platforms/espressif32.html
