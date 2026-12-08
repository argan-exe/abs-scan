/**
 * Code.gs — penerima data LJK untuk Google Sheet.
 * Deploy sebagai Web App. Token disimpan di Script Property "TOKEN".
 */

var NAMA_SHEET = 'Hasil';
var HEADER = ['Waktu', 'Nama', 'Kelas', 'Jawaban', 'Sumber'];

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // Periksa token
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token) return keluar({ ok: false, error: 'Script Property TOKEN belum diatur.' });
    if (body.token !== token) return keluar({ ok: false, error: 'Token salah.' });

    if (body.action === 'ping') return keluar({ ok: true, message: 'Koneksi OK.' });
    if (body.action === 'save') return keluar(simpan(body));
    return keluar({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return keluar({ ok: false, error: String((err && err.message) || err) });
  }
}

// Dipakai hanya untuk memeriksa bahwa Web App aktif lewat peramban
function doGet() {
  return keluar({ ok: true, message: 'Web App aktif. Gunakan metode POST.' });
}

function simpan(body) {
  var nama = String(body.nama || '').toUpperCase().replace(/\s+/g, ' ').trim();
  var kelas = String(body.kelas || '').toUpperCase().replace(/\s+/g, ' ').trim();
  var jawaban = String(body.jawaban || '').toUpperCase().replace(/[^A-E ]/g, '').slice(0, 40);
  while (jawaban.length < 40) jawaban += ' ';
  var sumber = String(body.sumber || '');
  if (!nama) return { ok: false, error: 'Nama tidak boleh kosong.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000); // hindari tabrakan saat banyak simpan berurutan
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(NAMA_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(NAMA_SHEET);
      sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);
      sheet.setFrozenRows(1);
    }

    // Cari baris dengan nama + kelas yang sama
    var baris = 0;
    var last = sheet.getLastRow();
    if (last > 1) {
      var data = sheet.getRange(2, 2, last - 1, 2).getDisplayValues();
      for (var i = 0; i < data.length; i++) {
        if (String(data[i][0]).toUpperCase() === nama && String(data[i][1]).toUpperCase() === kelas) {
          baris = i + 2;
          break;
        }
      }
    }

    var timpa = baris > 0;
    if (!timpa) baris = Math.max(last, 1) + 1;

    sheet.getRange(baris, 4).setNumberFormat('@'); // kolom D teks biasa
    sheet.getRange(baris, 1, 1, 5).setValues([[new Date(), nama, kelas, jawaban, sumber]]);
    return { ok: true, message: timpa ? 'Data diperbarui.' : 'Data disimpan.', baris: baris };
  } finally {
    lock.releaseLock();
  }
}

function keluar(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
