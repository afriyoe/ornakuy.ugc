// ORNA KUY — ambil link TikTok dari channel Discord ke spreadsheet (gratis, tanpa Apify)
// File ini TAMBAHAN di proyek Apps Script yang sama dengan Code.gs (memakai TT_MENTION, TT_ZONA, tulisUrut_, setStamp_, log_ dari sana).
// Pasang:
// 1. Project Settings (ikon ⚙) → Script properties → Add: DISCORD_BOT_TOKEN = token bot (jangan dibagikan ke siapa pun).
// 2. Pilih fungsi pasangDiscord → Run (sekali saja, izinkan akses). Setelah itu otomatis cek tiap 10 menit.
// Pesan dari bot GitHub ORNA (webhook) membawa angka: link view like komentar share save.
// Pesan dari bot notifikasi (PingSync, FreshTok, dll.) ikut dibaca.
// Di Discord: ✅ masuk · 🔁 sudah ada · ❌ tidak menyebut ORNA KUY · ⚠️ link tidak bisa dibaca

const DC_CHANNEL = '1578067240656314461';
const DC_MENIT = 10;

function pasangDiscord() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'cekDiscordLinks').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cekDiscordLinks').timeBased().everyMinutes(DC_MENIT).create();
  return cekDiscordLinks();
}

function cekDiscordLinks() {
  const props = PropertiesService.getScriptProperties(), tok = props.getProperty('DISCORD_BOT_TOKEN');
  if (!tok) throw new Error('Isi dulu Script property DISCORD_BOT_TOKEN');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return 'sedang berjalan';
  try {
    const api = 'https://discord.com/api/v10', H = { Authorization: 'Bot ' + tok };
    const last = props.getProperty('dcLast');
    const r = UrlFetchApp.fetch(api + '/channels/' + DC_CHANNEL + '/messages?limit=100' + (last ? '&after=' + last : ''), { headers: H, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) { log_('Discord', 'Gagal baca channel: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 150)); return 'gagal ' + r.getResponseCode(); }
    const msgs = JSON.parse(r.getContentText()).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    if (!msgs.length) return 'tidak ada pesan baru';

    const ss = SpreadsheetApp.getActiveSpreadsheet(), shE = ss.getSheetByName('Postingan Eksternal'), shI = ss.getSheetByName('Postingan Internal'), shA = ss.getSheetByName('Akun Internal');
    const E = shE.getDataRange().getValues(), I = shI.getDataRange().getValues(), A = shA ? shA.getDataRange().getValues() : [];
    const user = s => String(s || '').trim().replace(/^@/, '').toLowerCase();
    const pid = u => (String(u || '').match(/(\d{15,})/) || [])[1] || '';
    const ada = new Set(E.slice(1).map(x => pid(x[3])).concat(I.slice(1).map(x => pid(x[4]))));
    const negara = new Map(A.slice(1).map(x => [user(x[0]), x[1]])), akunInt = new Set(A.slice(1).map(x => user(x[0])));
    const now = Utilities.formatDate(new Date(), TT_ZONA, 'yyyy-MM-dd HH:mm');
    let nE = 0, nI = 0;

    msgs.forEach(m => {
      const teks = [m.content || ''].concat((m.embeds || []).map(e => (e.url || '') + ' ' + (e.description || '') + ' ' + (e.title || ''))).join(' ');
      const links = [...new Set(teks.match(/https?:\/\/(?:www\.|vt\.|vm\.|m\.)?tiktok\.com\/[^\s<>)"']+/gi) || [])];
      if (!links.length) return;
      let tanda = '';
      const dariBot = !!m.webhook_id;   // dari bot GitHub ORNA (sudah disaring ORNA KUY, membawa angka statistik)
      links.forEach(raw => {
        const esc = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mn = (m.content || '').match(new RegExp(esc + '\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)'));
        const p = postInfo_(raw, m, mn ? mn.slice(1, 6).map(Number) : null);
        if (!p) { tanda = tanda || '⚠️'; return; }
        if (ada.has(p.id)) { tanda = tanda || '🔁'; return; }
        const internal = /\.roblox$/.test(p.user) || akunInt.has(p.user);
        if (!internal && !dariBot && !TT_MENTION.test(p.cap)) { tanda = tanda || '❌'; return; }
        const S = [p.v, p.l, p.c, p.s, p.sv, p.v ? (p.l + p.c + p.s + p.sv) / p.v : 0];
        const jenis = p.foto ? 'Foto slide' : 'Video', d = new Date(p.t * 1000);
        if (internal) I.push([Utilities.formatDate(d, TT_ZONA, 'yyyy-MM-dd HH:mm'), '@' + p.user, negara.get(p.user) || '', jenis, p.url, p.cap.slice(0, 60)].concat(S, [now])), nI++;
        else E.push([Utilities.formatDate(d, TT_ZONA, 'yyyy-MM-dd'), '@' + p.user, jenis, p.url].concat(S, [now, 'Endorse · ' + jenis.toLowerCase() + ' (Discord)'])), nE++;
        ada.add(p.id); tanda = '✅';
      });
      if (tanda) try { UrlFetchApp.fetch(api + '/channels/' + DC_CHANNEL + '/messages/' + m.id + '/reactions/' + encodeURIComponent(tanda) + '/@me', { method: 'put', headers: H, muteHttpExceptions: true }); Utilities.sleep(300); } catch (e) {}
    });

    props.setProperty('dcLast', msgs[msgs.length - 1].id);
    if (nE) tulisUrut_(shE, E, [1, 3], (a, b) => key_(a[0]).localeCompare(key_(b[0])));
    if (nI) tulisUrut_(shI, I, [1, 4, 5], (a, b) => key_(b[0]).localeCompare(key_(a[0])));
    if (nE || nI) { setStamp_(ss, Date.now(), 'Discord'); log_('Discord', nE + ' eksternal, ' + nI + ' internal ditambahkan'); }
    return nE + ' eksternal, ' + nI + ' internal';
  } finally { lock.releaseLock(); }
}

// Baca satu link: link pendek (vt.tiktok.com) dibuka dulu, caption dari oEmbed TikTok (gratis),
// statistik dicoba dari halaman TikTok; kalau diblokir, statistik 0 (isi manual di dashboard).
function postInfo_(raw, m, angka) {
  let url = raw.split('?')[0];
  try {
    for (let i = 0; i < 3 && !/\/(video|photo)\/\d{15,}/.test(url); i++) {
      const r = UrlFetchApp.fetch(url, { followRedirects: false, muteHttpExceptions: true }), loc = r.getHeaders().Location || r.getHeaders().location;
      if (!loc) break; url = String(loc).split('?')[0];
    }
  } catch (e) {}
  const mm = url.match(/tiktok\.com\/@([^/]+)\/(video|photo)\/(\d{15,})/); if (!mm) return null;
  const p = { url: 'https://www.tiktok.com/@' + mm[1] + '/' + mm[2] + '/' + mm[3], user: mm[1].toLowerCase(), foto: mm[2] === 'photo', id: mm[3], cap: '', v: 0, l: 0, c: 0, s: 0, sv: 0, t: Number(BigInt(mm[3]) / BigInt(4294967296)) };
  if (angka) { [p.v, p.l, p.c, p.s, p.sv] = angka; return p; }
  try {
    const o = UrlFetchApp.fetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent('https://www.tiktok.com/@' + mm[1] + '/video/' + mm[3]), { muteHttpExceptions: true });
    if (o.getResponseCode() === 200) p.cap = JSON.parse(o.getContentText()).title || '';
  } catch (e) {}
  if (!p.cap) p.cap = ((m.embeds || []).map(e => (e.description || '') + ' ' + (e.title || '')).join(' ')) || '';
  try {
    const h = UrlFetchApp.fetch('https://www.tiktok.com/@' + mm[1] + '/video/' + mm[3], { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'id-ID,id;q=0.9' } }).getContentText();
    const j = h.match(/id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
    const it = j && ((JSON.parse(j[1]).__DEFAULT_SCOPE__ || {})['webapp.video-detail'] || {}).itemInfo;
    const x = it && it.itemStruct;
    if (x) { const s = x.statsV2 || x.stats || {}; p.v = +s.playCount || 0; p.l = +s.diggCount || 0; p.c = +s.commentCount || 0; p.s = +s.shareCount || 0; p.sv = +s.collectCount || 0; if (x.desc) p.cap = x.desc; if (x.imagePost) p.foto = true; }
  } catch (e) {}
  if (p.foto) p.url = p.url.replace('/video/', '/photo/');
  return p;
}
