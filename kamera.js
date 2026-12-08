/* kamera.js — scan LJK langsung dari kamera; kunci otomatis saat 40 jawaban lengkap dan stabil */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const STABIL_MIN = 3;      // jumlah bacaan identik berturut-turut sebelum mengunci
  const JEDA_MS = 600;       // jeda antar bacaan

  function el(tag, props = {}, kids = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of [].concat(kids)) if (c) e.append(c);
    return e;
  }

  /* ---------- OpenCV ---------- */
  const SUMBER_CV = [
    'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@5.0.0-release.1/dist/opencv.js',
    'https://docs.opencv.org/4.10.0/opencv.js',
  ];
  let cvPromise = null;
  const muatScript = (url) => new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = url; s.async = true; s.onload = ok;
    s.onerror = () => { s.remove(); gagal(new Error('Tidak bisa mengunduh ' + url)); };
    document.head.append(s);
  });
  const tungguCV = (ms) => new Promise((ok, gagal) => {
    const t0 = Date.now(), c0 = window.cv;
    if (c0 && !c0.Mat && typeof c0.then === 'function') {
      try { c0.then((m) => { if (m && m.Mat) window.cv = m; }); } catch (e) { /* abaikan */ }
    }
    const cek = () => {
      if (window.cv && window.cv.Mat) return ok(window.cv);
      if (Date.now() - t0 > ms) return gagal(new Error('OpenCV tidak siap.'));
      setTimeout(cek, 200);
    };
    cek();
  });
  function muatCV() {
    if (cvPromise) return cvPromise;
    cvPromise = (async () => {
      for (const url of SUMBER_CV) {
        try { await muatScript(url); return await tungguCV(90000); } catch (e) { /* coba sumber berikutnya */ }
      }
      cvPromise = null;
      throw new Error('OpenCV.js gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.');
    })();
    return cvPromise;
  }

  /* ---------- status sesi ---------- */
  let sesi = [];
  try { sesi = JSON.parse(localStorage.getItem('ljk_sesi') || '[]'); } catch (e) { sesi = []; }
  const simpanSesi = () => localStorage.setItem('ljk_sesi', JSON.stringify(sesi));
  const getTarget = () => Math.max(1, parseInt($('inTarget').value, 10) || 1);

  let mode = 'mati';        // mati | mencari | terkunci
  let stream = null, sibuk = false;
  let stabil = { kunci: '', n: 0 };
  let terakhir = '';        // kunci bacaan yang baru dimasukkan (jangan dikunci lagi sebelum LJK diganti)
  let hasilKunci = null, kunciAsli = '';
  const video = $('video'), grab = document.createElement('canvas');
  const gctx = grab.getContext('2d', { willReadFrequently: true });

  const setStatus = (t) => { $('status').textContent = t; };
  const kunciHasil = (h) => h.jawaban + '|' + h.nama + '|' + h.kelas;

  /* ---------- kamera ---------- */
  async function mulaiKamera() {
    $('infoKamera').textContent = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
    } catch (e) {
      $('infoKamera').className = 'info bad';
      $('infoKamera').textContent = 'Kamera tidak bisa dibuka: ' + (e.message || e.name) + '. Izinkan akses kamera dan buka lewat https.';
      return;
    }
    $('videoWrap').hidden = false; $('btnKamera').hidden = true; $('btnStop').hidden = false;
    mode = 'mencari'; setStatus('Memuat mesin pembaca…');
    try { await muatCV(); setStatus('Arahkan seluruh LJK ke kamera, posisi rata.'); }
    catch (e) { setStatus(e.message); }
  }

  function matikanKamera() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null; video.srcObject = null; mode = 'mati';
    $('videoWrap').hidden = true; $('btnKamera').hidden = false; $('btnStop').hidden = true;
    setStatus('Kamera dimatikan.'); setProgres(0);
  }

  function setProgres(n) {
    $('terbaca').textContent = n + '/40';
    $('bar').style.width = (n / 40 * 100) + '%';
  }

  /* ---------- siklus pembacaan ---------- */
  async function siklus() {
    if (mode !== 'mencari' || sibuk || !video.videoWidth || !(window.cv && window.cv.Mat)) return;
    sibuk = true;
    try {
      const s = Math.min(1, 1600 / video.videoWidth);
      grab.width = Math.round(video.videoWidth * s);
      grab.height = Math.round(video.videoHeight * s);
      gctx.drawImage(video, 0, 0, grab.width, grab.height);
      const d = gctx.getImageData(0, 0, grab.width, grab.height);
      let h;
      try { h = LJK.readSheet(window.cv, { data: d.data, width: grab.width, height: grab.height }); }
      catch (e) {
        stabil = { kunci: '', n: 0 }; terakhir = ''; setProgres(0);
        setStatus('Mencari lembar… arahkan seluruh LJK, rata, tanpa terpotong.');
        return;
      }
      proses(h);
    } finally { sibuk = false; }
  }

  function proses(h) {
    const terisi = h.jawaban.split('').filter((c) => c !== ' ').length;
    setProgres(terisi);
    const key = kunciHasil(h);
    if (key === terakhir) { stabil = { kunci: '', n: 0 }; setStatus('Ganti dengan LJK berikutnya.'); return; }
    terakhir = '';
    if (terisi < 40) { stabil = { kunci: '', n: 0 }; setStatus('Terbaca ' + terisi + ' dari 40 jawaban. Tahan sebentar…'); return; }
    if (h.flags.jawaban.length) { stabil = { kunci: '', n: 0 }; setStatus('Ada tanda ganda di soal ' + h.flags.jawaban.join(', ') + '. Periksa LJK.'); return; }
    if (!h.nama) { stabil = { kunci: '', n: 0 }; setStatus('Nama belum terbaca. Perbaiki posisi kamera.'); return; }
    stabil = key === stabil.kunci ? { kunci: key, n: stabil.n + 1 } : { kunci: key, n: 1 };
    setStatus('Lengkap, menstabilkan… ' + stabil.n + '/' + STABIL_MIN);
    if (stabil.n >= STABIL_MIN) kunci(h, key);
  }

  /* ---------- kunci & konfirmasi ---------- */
  function kunci(h, key) {
    mode = 'terkunci'; hasilKunci = h; kunciAsli = key;
    if (navigator.vibrate) navigator.vibrate(120);
    $('videoWrap').hidden = true;
    $('inNama').value = h.nama; $('inKelas').value = h.kelas; $('inJaw').value = h.jawaban;
    $('peringatan').textContent = h.warnings.join(' ');
    gambarPratinjau(h); gambarChips();
    $('panelKonfirmasi').hidden = false;
    setStatus('Terkunci. Cek hasil lalu konfirmasi.');
    $('panelKonfirmasi').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function gambarPratinjau(h) {
    const c = $('pratinjau'), W = 800, k = W / LJK.W0;
    const h1277 = grab.height * LJK.W0 / grab.width;
    c.width = W; c.height = Math.round(h1277 * k);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.scale(k, k); ctx.translate(LJK.W0 / 2, h1277 / 2);
    ctx.rotate(-h.debug.skew * Math.PI / 180);
    ctx.drawImage(grab, -LJK.W0 / 2, -h1277 / 2, LJK.W0, h1277);
    ctx.restore();
    const kotak = (list, warna, s) => {
      ctx.strokeStyle = warna; ctx.lineWidth = 2;
      for (const m of list) ctx.strokeRect((m.x - s / 2) * k, (m.y - s / 2) * k, s * k, s * k);
    };
    kotak(h.marks.answers, '#16a34a', 24); kotak(h.marks.names, '#2563eb', 20); kotak(h.marks.kelas, '#9333ea', 24);
  }

  function gambarChips() {
    const box = $('chips'); box.replaceChildren();
    const j = $('inJaw').value.padEnd(40, ' ');
    for (let i = 0; i < 40; i++) {
      const ganda = hasilKunci && hasilKunci.flags.jawaban.includes(i + 1);
      box.append(el('span', { class: 'chip' + (ganda ? ' ganda' : ''), text: (i + 1) + ':' + (j[i] === ' ' ? '·' : j[i]) }));
    }
  }

  function lanjutScan() {
    $('panelKonfirmasi').hidden = true; $('videoWrap').hidden = false;
    stabil = { kunci: '', n: 0 }; mode = 'mencari';
    setStatus('Arahkan LJK berikutnya.'); setProgres(0);
  }

  function cocok() {
    const nama = $('inNama').value.trim().replace(/\s+/g, ' ');
    const kelas = $('inKelas').value.trim().replace(/\s+/g, ' ');
    if (!nama) { $('peringatan').textContent = 'Nama tidak boleh kosong.'; return; }
    const rec = { nama, kelas, jawaban: $('inJaw').value.padEnd(40, ' ').slice(0, 40), sumber: 'kamera', terkirim: false, galat: '' };
    const sama = sesi.findIndex((r) => r.nama.toUpperCase() === nama.toUpperCase() && r.kelas.toUpperCase() === kelas.toUpperCase());
    if (sama >= 0) sesi[sama] = rec; else sesi.push(rec); // nama+kelas sama: timpa
    simpanSesi();
    terakhir = kunciAsli; // cegah LJK yang sama terkunci lagi
    renderDaftar(); lanjutScan();
    setStatus('Tersimpan di daftar. Ganti dengan LJK berikutnya.');
  }

  /* ---------- daftar & pengiriman ---------- */
  function renderDaftar() {
    const box = $('daftar'); box.replaceChildren();
    sesi.forEach((r, i) => {
      const kiri = el('div', { class: 'nm' }, [
        el('strong', { text: (i + 1) + '. ' + r.nama }),
        el('small', { text: (r.kelas || '(tanpa kelas)') + (r.terkirim ? ' · terkirim ✓' : '') + (r.galat ? ' · ' + r.galat : '') }),
      ]);
      box.append(el('div', { class: 'daftar-item' }, [kiri,
        el('button', { class: 'sekunder', type: 'button', text: 'Hapus', onclick: () => { sesi.splice(i, 1); simpanSesi(); renderDaftar(); } })]));
    });
    $('kosong').hidden = sesi.length > 0;
    perbaruiCounter();
  }

  function perbaruiCounter() {
    const t = getTarget(), n = sesi.length;
    $('hitung').textContent = n + ' / ' + t;
    $('sisa').textContent = n >= t ? 'Semua siswa sudah ter-scan' : 'Kurang ' + (t - n) + ' siswa';
    $('btnKirim').disabled = !(n >= t && sesi.some((r) => !r.terkirim));
    localStorage.setItem('ljk_target', String(t));
  }

  async function kirim(payload) {
    const url = (localStorage.getItem('ljk_url') || '').trim(), token = (localStorage.getItem('ljk_token') || '').trim();
    if (!url || !token) throw new Error('URL/Token belum diisi. Atur di halaman Pengaturan (index.html).');
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token }, payload)) });
    let j;
    try { j = JSON.parse(await r.text()); } catch (e) { throw new Error('Respons bukan JSON. Periksa URL /exec.'); }
    if (!j.ok) throw new Error(j.error || 'Gagal menyimpan.');
  }

  async function kirimSemua() {
    const info = $('infoKirim'); info.className = 'info';
    $('btnKirim').disabled = true;
    const antre = sesi.filter((r) => !r.terkirim);
    let ok = 0, gagal = 0;
    for (let i = 0; i < antre.length; i++) {
      info.textContent = 'Mengirim ' + (i + 1) + ' dari ' + antre.length + '…';
      try { await kirim({ action: 'save', nama: antre[i].nama, kelas: antre[i].kelas, jawaban: antre[i].jawaban, sumber: antre[i].sumber }); antre[i].terkirim = true; antre[i].galat = ''; ok++; }
      catch (e) { antre[i].galat = e.message; gagal++; }
      simpanSesi(); renderDaftar();
    }
    info.className = 'info ' + (gagal ? 'bad' : 'ok');
    info.textContent = gagal ? ok + ' terkirim, ' + gagal + ' gagal. Klik "Masukkan ke Sheet" untuk mencoba lagi yang gagal.' : 'Selesai: ' + ok + ' data masuk ke Sheet.';
    perbaruiCounter();
  }

  function sesiBaru() {
    if (sesi.length && !confirm('Hapus semua daftar scan sesi ini? Data yang sudah terkirim ke Sheet tidak terhapus.')) return;
    sesi = []; simpanSesi(); terakhir = ''; $('infoKirim').textContent = ''; renderDaftar();
  }

  /* ---------- inisialisasi ---------- */
  function init() {
    $('inTarget').value = localStorage.getItem('ljk_target') || '30';
    $('inTarget').addEventListener('input', perbaruiCounter);
    $('btnKamera').addEventListener('click', mulaiKamera);
    $('btnStop').addEventListener('click', matikanKamera);
    $('btnCocok').addEventListener('click', cocok);
    $('btnUlang').addEventListener('click', lanjutScan);
    $('btnKirim').addEventListener('click', kirimSemua);
    $('btnReset').addEventListener('click', sesiBaru);
    $('inJaw').addEventListener('input', () => {
      const v = $('inJaw').value.toUpperCase().replace(/[^A-E ]/g, '').slice(0, 40);
      $('inJaw').value = v; gambarChips();
    });
    renderDaftar();
    setInterval(siklus, JEDA_MS);
    muatCV().catch(() => { /* galat ditampilkan saat kamera dimulai */ });
  }

  init();
})();
