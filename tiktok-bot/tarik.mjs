// ORNA KUY — bot gratis (GitHub Actions): buka profil TikTok dengan Playwright, ambil postingan + statistik,
// simpan ke tiktok-bot/postingan.json. Dashboard membaca file ini saat dibuka: postingan baru ditambahkan,
// statistik postingan lama diperbarui. Tanpa Apify, tanpa token.
import { chromium } from 'playwright';
import fs from 'fs';
import { execFile } from 'child_process';
// yt-dlp (gratis, seperti di Emote Maker): statistik lengkap per postingan + daftar postingan akun yang embed-nya kosong
const T0 = Date.now(), BATAS_YT = 12 * 60000, ytHabis = () => Date.now() - T0 > BATAS_YT + 20 * 60000;
const ytdlp = (args) => new Promise(res => { const run = (a, retry) => execFile('timeout', ['-k', '5', '40', 'python3', '-m', 'yt_dlp', '--no-warnings', '--socket-timeout', '15', ...a], { timeout: 50000, maxBuffer: 64 << 20, killSignal: 'SIGKILL' }, (e, out) => { if (!e && out.trim()) return res(out); if (retry) return run(['--impersonate', 'chrome', ...a], false); res(''); }); run(args, true); });
async function ytInfo(url) { const o = await ytdlp(['-j', '--no-playlist', url]); try { return JSON.parse(o.split('\n')[0]); } catch { return null; } }
async function ytList(u, n) { const o = await ytdlp(['--flat-playlist', '-j', '--playlist-end', String(n), 'https://www.tiktok.com/@' + u]); return o.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(x => x && x.id); }
const HARI = +process.env.HARI || 7, SIMPAN_HARI = 30, now = Date.now() / 1000, cut = now - HARI * 86400;
const MENTION = /orna\s*kuy|ornakuy/i, FILE = 'tiktok-bot/postingan.json';
const akun = fs.readFileSync('tiktok-bot/akun.txt', 'utf8').split('\n').map(s => s.replace(/#.*/, '').trim().replace(/@/g, '')).filter(Boolean);
const pemilik = {}; akun.forEach((s, i) => { const m = s.split(/\s*=\s*/); if (m[1]) { akun[i] = m[0]; pemilik[m[0].toLowerCase()] = m[1]; } });   // akun cadangan: "akunB = akunA" → dihitung milik akunA
const lama = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { posts: [] };
const all = new Map(lama.posts.filter(p => p.t > now - SIMPAN_HARI * 86400).map(p => [p.id, p]));
const browser = await chromium.launch({ args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({ locale: 'id-ID', timezoneId: 'Asia/Jakarta', viewport: { width: 1280, height: 900 },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' });
const log = []; let baru = 0, total = 0;
// cadangan kalau profil diblokir: halaman embed (10 postingan terbaru, hanya view + caption)
async function embed(u) {
  try {
    const h = await (await fetch('https://www.tiktok.com/embed/@' + u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', 'Accept-Language': 'id-ID,id;q=0.9' } })).text();
    const m = h.match(/id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/); if (!m) return [];
    let L = []; const f = o => { if (L.length || !o || typeof o !== 'object') return; if (Array.isArray(o.videoList)) { L = o.videoList; return; } Object.values(o).forEach(f); }; f(JSON.parse(m[1]));
    return L.map(x => ({ id: String(x.id), desc: x.desc || '', createTime: Number(BigInt(x.id) >> 32n), author: { uniqueId: x.authorUniqueId || u },
      imagePost: !x.width || /photomode/.test(x.coverUrl || ''), stats: { playCount: x.playCount }, embed: true }));
  } catch { return []; }
}
for (const u of akun) {
  const page = await ctx.newPage(), items = new Map();
  page.on('response', async r => { if (!r.url().includes('/api/post/item_list')) return; try { (await r.json()).itemList?.forEach(it => items.set(String(it.id), it)); } catch {} });
  if (process.env.PROFIL === '1') try {
    await page.goto('https://www.tiktok.com/@' + u, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(5000);
    for (let k = 0; k < 15; k++) { if (items.size && [...items.values()].some(it => +it.createTime < cut)) break; await page.mouse.wheel(0, 4000); await page.waitForTimeout(1500); }
  } catch (e) { log.push(`@${u}: gagal dibuka (${String(e.message).slice(0, 60)})`); }
  let src = 'profil'; if (!items.size) { (await embed(u)).forEach(it => items.set(it.id, it)); src = 'embed'; }
  if (!items.size) { src = 'yt-dlp'; const t1 = Date.now(); for (const e of await ytList(u, 12)) { if (Date.now() - t1 > 120000) break; const d = await ytInfo(e.url || `https://www.tiktok.com/@${u}/video/${e.id}`); if (!d) continue;
    items.set(String(d.id), { id: String(d.id), desc: d.description || d.title || '', createTime: d.timestamp || Number(BigInt(String(d.id)) >> 32n), author: { uniqueId: d.uploader || u }, imagePost: false, stats: { playCount: d.view_count, diggCount: d.like_count, commentCount: d.comment_count, shareCount: d.repost_count, collectCount: d.save_count } }); } }
  const internal = /\.roblox$/i.test(u); let n = 0;
  for (const it of items.values()) {
    const id = String(it.id), t = +it.createTime; if (t < cut) continue;
    if (!internal && !MENTION.test(it.desc || '')) continue;
    const s = it.statsV2 || it.stats || {}, uu = it.author?.uniqueId || u, type = it.imagePost ? 'photo' : 'video';
    if (!all.has(id)) baru++;
    all.set(id, { id, u: uu, int: internal, type, t, url: `https://www.tiktok.com/@${uu}/${type}/${id}`, ...(pemilik[u.toLowerCase()] ? { own: pemilik[u.toLowerCase()] } : {}), cap: String(it.desc || '').slice(0, 80),
      v: +s.playCount || 0, ...(it.embed ? {} : { l: +s.diggCount || 0, c: +s.commentCount || 0, s: +s.shareCount || 0, sv: +s.collectCount || 0 }) });
    n++;
  }
  total += items.size; log.push(`@${u}: ${items.size} postingan terbaca (${src}), ${n} cocok`); console.log(log[log.length - 1]);
  if (total) fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), posts: [...all.values()].sort((a, b) => b.t - a.t) }));
  await page.close(); await new Promise(r => setTimeout(r, 500));
}
await browser.close();
const simpan = () => fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), posts: [...all.values()].sort((a, b) => b.t - a.t) }));
if (total) simpan();
// lengkapi like/komentar/share/save lewat yt-dlp untuk postingan HARI terakhir yang belum lengkap
let lengkap = 0, gagal = 0; const mulaiYt = Date.now();
for (const p of [...all.values()].sort((a, b) => b.t - a.t)) {
  if (Date.now() - mulaiYt > BATAS_YT || gagal >= 8) break;   // hemat waktu: berhenti kalau lama / diblokir
  if (p.t < cut || p.l != null) continue;
  const d = await ytInfo(`https://www.tiktok.com/@${p.u}/video/${p.id}`); if (!d) { gagal++; continue; } gagal = 0;
  if (d.view_count != null) p.v = Math.max(p.v || 0, +d.view_count);
  p.l = +d.like_count || 0; p.c = +d.comment_count || 0; p.s = +d.repost_count || 0; if (d.save_count != null) p.sv = +d.save_count;
  if (!p.cap && d.description) p.cap = String(d.description).slice(0, 80); lengkap++; if (lengkap % 5 === 0) { simpan(); console.log('yt-dlp lengkap', lengkap); }
}
log.push(`yt-dlp: ${lengkap} postingan dilengkapi like/komentar/share${gagal >= 8 ? ' (berhenti: 8 gagal berturut-turut)' : ''}`);
console.log(log.join('\n'));
if (!total) { console.log('Tidak ada postingan terbaca sama sekali (kemungkinan diblokir TikTok). File tidak diubah.'); process.exit(1); }
fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), posts: [...all.values()].sort((a, b) => b.t - a.t) }));
console.log(`${all.size} postingan di file, ${baru} baru`);
