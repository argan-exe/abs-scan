/* ljk-core.js — mesin pembaca LJK (UMD: global `LJK` di browser, modul di Node) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LJK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W0 = 1277; // lebar baku setelah normalisasi

  /* ---------- utilitas ---------- */
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const median = (a) => {
    if (!a.length) return NaN;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // Kelompokkan item berdasarkan nilai 1D; tiap grup punya properti .c (rata-rata)
  function cluster(items, key, gap) {
    const s = [...items].sort((p, q) => key(p) - key(q)), out = [];
    for (const it of s) {
      const g = out[out.length - 1];
      if (g && key(it) - key(g[g.length - 1]) <= gap) g.push(it); else out.push([it]);
    }
    out.forEach((g) => { g.c = mean(g.map(key)); });
    return out;
  }

  // Median selisih berurutan yang berada dalam rentang [lo, hi]
  function medianGap(centers, lo, hi, def) {
    const d = [];
    for (let i = 1; i < centers.length; i++) {
      const g = centers[i] - centers[i - 1];
      if (g >= lo && g <= hi) d.push(g);
    }
    return d.length ? median(d) : def;
  }

  // Rata-rata gelap (255 - biru) dalam cakram berjari-jari r
  function ink(blue, w, h, cx, cy, r) {
    let s = 0, n = 0;
    const x0 = Math.round(cx), y0 = Math.round(cy);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const x = x0 + dx, y = y0 + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        s += blue[y * w + x]; n++;
      }
    }
    return n ? 255 - s / n : 0;
  }

  /* ---------- lattice affine ---------- */
  function solve3(A, b) { // eliminasi Gauss-Jordan 3x3
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < 3; i++) {
      let p = i;
      for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-9) return null;
      [M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < 3; r++) {
        if (r === i) continue;
        const f = M[r][i] / M[i][i];
        for (let c = i; c < 4; c++) M[r][c] -= f * M[i][c];
      }
    }
    return M.map((r, i) => r[3] / r[i]);
  }

  const proj = (p, u, v) => [p.a[0] + p.a[1] * u + p.a[2] * v, p.b[0] + p.b[1] * u + p.b[2] * v];

  // x = a0 + a1*u + a2*v ; y = b0 + b1*u + b2*v, dicocokkan dari lingkaran terdeteksi
  function fitLattice(pts, nodes, p, tol, iter) {
    for (let k = 0; k < iter; k++) {
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
      let n = 0;
      for (const c of pts) {
        let best = null, bd = tol * tol;
        for (const nd of nodes) {
          const q = proj(p, nd[0], nd[1]);
          const d = (q[0] - c.x) ** 2 + (q[1] - c.y) ** 2;
          if (d <= bd) { bd = d; best = nd; }
        }
        if (!best) continue;
        n++;
        const f = [1, best[0], best[1]];
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) A[i][j] += f[i] * f[j];
          bx[i] += f[i] * c.x; by[i] += f[i] * c.y;
        }
      }
      if (n < 4) break;
      const a = solve3(A, bx), b = solve3(A, by);
      if (!a || !b) break;
      p = { a, b };
    }
    return p;
  }

  /* ---------- deskew ---------- */
  // Cari tepi atas bar biru tebal di sejumlah kolom, lalu ambil median kemiringan antar pasangan
  function hitungSkew(px, w, h) {
    const biru = (x, y) => { const i = (y * w + x) * 4; return px[i + 2] - px[i] > 40 && px[i + 2] > 120; };
    const pts = [];
    for (let xp = 0.06; xp <= 0.94 + 1e-9; xp += 0.02) {
      const x = Math.round(xp * w);
      for (let y = Math.round(0.02 * h); y <= Math.round(0.15 * h) - 2; y++) {
        if (biru(x, y) && biru(x, y + 1) && biru(x, y + 2)) { pts.push([x, y]); break; }
      }
    }
    const sl = [];
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) sl.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
    if (sl.length < 3) return 0;
    return Math.atan(median(sl)) * 180 / Math.PI;
  }

  /* ---------- kisi jawaban ---------- */
  function kisiJawaban(circ, W, H, blue) {
    const err = () => new Error('Kisi jawaban tidak ditemukan. Pindai ulang LJK dalam posisi rata, satu halaman penuh, dengan resolusi 200 dpi.');
    const c = circ.filter((o) => o.y >= 0.745 * H && o.y <= 0.93 * H);
    const cols = cluster(c, (o) => o.x, 10).filter((g) => g.length >= 6).sort((a, b) => a.c - b.c);
    const blocks = [];
    for (const g of cols) {
      const last = blocks[blocks.length - 1];
      if (last && g.c - last[last.length - 1].c <= 100) last.push(g); else blocks.push([g]);
    }
    if (blocks.length !== 5 || blocks.some((b) => b.length !== 5)) throw err();

    const nodes = [];
    for (let u = 0; u < 5; u++) for (let v = 0; v <= 10; v++) if (v !== 5) nodes.push([u, v]);

    const cells = []; // {q, opt, x, y, ink} untuk soal 1-40
    for (let bi = 0; bi < 4; bi++) {
      const blk = blocks[bi], members = blk.flat();
      const kolomTerdekat = (x) => blk.reduce((bi2, g, i) => (Math.abs(g.c - x) < Math.abs(blk[bi2].c - x) ? i : bi2), 0);
      const rows = cluster(members, (o) => o.y, 8)
        .filter((g) => new Set(g.map((o) => kolomTerdekat(o.x))).size >= 4);
      if (rows.length < 3) throw err();
      const top = rows[0].c, ys = rows.map((g) => g.c);
      let step = Infinity;
      for (let i = 1; i < ys.length; i++) { const d = ys[i] - ys[i - 1]; if (d > 8 && d < step) step = d; }
      if (!isFinite(step)) throw err();
      let num = 0, den = 0;
      for (const y of ys) {
        const s = Math.round((y - top) / step);
        if (s < 0 || s > 10) continue;
        num += s * (y - top); den += s * s;
      }
      const pitch = den ? num / den : step;
      let p = { a: [blk[0].c, (blk[4].c - blk[0].c) / 4, 0], b: [top, 0, pitch] };
      p = fitLattice(members, nodes, p, 9, 3);
      for (let r = 0; r < 10; r++) {
        const v = r < 5 ? r : r + 1; // satu slot kosong di antara baris 5 dan 6
        for (let u = 0; u < 5; u++) {
          const [x, y] = proj(p, u, v);
          cells.push({ q: bi * 10 + r, opt: u, x, y, ink: ink(blue, W, H, x, y, 6) });
        }
      }
    }
    return cells;
  }

  /* ---------- nama ---------- */
  function kisiNama(circ, W, H, blue) {
    const c = circ.filter((o) => o.x >= 0.03 * W && o.x <= 0.52 * W && o.y >= 0.29 * H && o.y <= 0.70 * H);
    const dx = medianGap(cluster(c, (o) => o.x, 6).map((g) => g.c), 22, 34, 28);
    const dy = medianGap(cluster(c, (o) => o.y, 6).map((g) => g.c), 20, 35, 27);
    const nodes = [];
    for (let u = 0; u < 20; u++) for (let v = 0; v < 26; v++) nodes.push([u, v]);
    let p = { a: [0.0587 * W, dx, 0], b: [0.306 * H, 0, dy] };
    p = fitLattice(c, nodes, p, 7, 3);
    const cells = [];
    for (const [u, v] of nodes) {
      const [x, y] = proj(p, u, v);
      cells.push({ u, v, x, y, ink: ink(blue, W, H, x, y, 4) });
    }
    return cells;
  }

  /* ---------- kelas ---------- */
  const LABEL_KELAS = [['X', 'XI', 'XII'], ['TKR', 'TJKT', 'TSM', 'HTL', 'ACP'], ['1', '2', '3', '4']];

  function kisiKelas(circ, W, H, blue) {
    const c = circ.filter((o) => o.x >= 0.84 * W && o.x <= 0.99 * W && o.y >= 0.33 * H && o.y <= 0.48 * H);
    const grup = cluster(c, (o) => o.x, 8);
    if (grup.length !== 3) return null;
    return grup.map((g, gi) => {
      // gabungkan lingkaran ganda yang sangat dekat, urut atas ke bawah
      const baris = cluster(g, (o) => o.y, 6).map((r) => ({ x: mean(r.map((o) => o.x)), y: r.c }));
      return baris.slice(0, LABEL_KELAS[gi].length).map((o, i) => ({
        label: LABEL_KELAS[gi][i], x: o.x, y: o.y, ink: ink(blue, W, H, o.x, o.y, 6),
      }));
    });
  }

  /* ---------- fungsi utama ---------- */
  function readSheet(cv, { data, width, height }) {
    const mats = [];
    const keep = (m) => { mats.push(m); return m; };
    try {
      const src = keep(new cv.Mat(height, width, cv.CV_8UC4));
      src.data.set(data);
      const nh = Math.round(height * W0 / width);
      let img = keep(new cv.Mat());
      cv.resize(src, img, new cv.Size(W0, nh), 0, 0, cv.INTER_AREA);

      // Deskew berdasarkan tepi atas bar biru
      const skew = hitungSkew(img.data, W0, nh);
      if (Math.abs(skew) >= 0.05) {
        const M = keep(cv.getRotationMatrix2D(new cv.Point(W0 / 2, nh / 2), skew, 1));
        const rot = keep(new cv.Mat());
        cv.warpAffine(img, rot, M, new cv.Size(W0, nh), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
        img = rot;
      }

      // Kanal biru sebagai "tinta": cetakan biru terang, pensil/spidol gelap
      const px = img.data, blue = new Uint8Array(W0 * nh);
      for (let i = 0; i < blue.length; i++) blue[i] = px[i * 4 + 2];

      // Deteksi lingkaran
      const gray = keep(new cv.Mat()), blur = keep(new cv.Mat()), circles = keep(new cv.Mat());
      cv.cvtColor(img, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, blur, new cv.Size(3, 3), 0);
      cv.HoughCircles(blur, circles, cv.HOUGH_GRADIENT, 1, 20, 100, 14, 8, 14);
      const circ = [];
      for (let i = 0; i < circles.cols; i++) {
        const x = circles.data32F[i * 3], y = circles.data32F[i * 3 + 1], r = circles.data32F[i * 3 + 2];
        if (r >= 8 && r <= 13) circ.push({ x, y, r });
      }

      const jw = kisiJawaban(circ, W0, nh, blue);
      const nm = kisiNama(circ, W0, nh, blue);
      const kl = kisiKelas(circ, W0, nh, blue);

      // Ambang per lembar dari celah terbesar antar nilai tinta
      const semua = jw.map((o) => o.ink).concat(nm.map((o) => o.ink));
      if (kl) kl.forEach((g) => g.forEach((o) => semua.push(o.ink)));
      semua.sort((a, b) => a - b);
      let gapMax = 0, thr = 58;
      for (let i = 1; i < semua.length; i++) {
        const a = semua[i - 1], b = semua[i];
        if (a >= 25 && b <= 110 && b - a > gapMax) { gapMax = b - a; thr = (a + b) / 2; }
      }
      thr = gapMax < 20 ? 58 : Math.min(72, Math.max(45, thr));

      const flags = { jawaban: [], nama: [] };
      const marks = { answers: [], names: [], kelas: [] };
      const warnings = [];

      // Jawaban: pilihan pertama yang terisi
      let jawaban = '';
      for (let q = 0; q < 40; q++) {
        const isi = jw.filter((o) => o.q === q && o.ink > thr).sort((a, b) => a.opt - b.opt);
        if (!isi.length) { jawaban += ' '; continue; }
        if (isi.length > 1) flags.jawaban.push(q + 1);
        jawaban += 'ABCDE'[isi[0].opt];
        marks.answers.push({ x: isi[0].x, y: isi[0].y });
      }

      // Nama: tanda terkuat per kolom
      let nama = '';
      for (let u = 0; u < 20; u++) {
        const isi = nm.filter((o) => o.u === u && o.ink > thr).sort((a, b) => b.ink - a.ink);
        if (!isi.length) { nama += ' '; continue; }
        if (isi.length > 1) flags.nama.push(u + 1);
        nama += String.fromCharCode(65 + isi[0].v);
        marks.names.push({ x: isi[0].x, y: isi[0].y });
      }
      nama = nama.replace(/\s+/g, ' ').trim();

      // Kelas
      let kelas = '';
      if (kl) {
        const bagian = [];
        kl.forEach((g) => {
          const isi = g.filter((o) => o.ink > thr).sort((a, b) => b.ink - a.ink);
          if (isi.length) { bagian.push(isi[0].label); marks.kelas.push({ x: isi[0].x, y: isi[0].y }); }
        });
        kelas = bagian.join(' ');
      } else {
        warnings.push('Kotak kelas tidak terbaca sempurna. Isi kelas secara manual.');
      }

      // Peringatan
      const kosong = jawaban.split('').filter((ch) => ch === ' ').length;
      if (!nama) warnings.push('Nama tidak terbaca.');
      if (kl && !kelas) warnings.push('Kelas tidak terisi.');
      if (flags.jawaban.length) warnings.push('Soal bertanda ganda (diambil pilihan pertama): ' + flags.jawaban.join(', ') + '.');
      if (flags.nama.length) warnings.push('Kolom nama bertanda ganda: ' + flags.nama.join(', ') + '.');
      if (kosong) warnings.push(kosong + ' soal tidak terisi.');
      if (Math.abs(skew) > 3) warnings.push('Kemiringan lembar besar (' + skew.toFixed(1) + '°). Sebaiknya pindai ulang rata.');

      return { nama, kelas, jawaban, flags, warnings, marks, debug: { thr, skew } };
    } finally {
      mats.forEach((m) => { try { m.delete(); } catch (e) { /* abaikan */ } });
    }
  }

  return { readSheet, W0 };
});
