// ORNA KUY — bot gratis (GitHub Actions): buka profil TikTok dengan Playwright, ambil postingan + statistik,
// simpan ke tiktok-bot/postingan.json. Dashboard membaca file ini saat dibuka: postingan baru ditambahkan,
// statistik postingan lama diperbarui. Tanpa Apify, tanpa token.
import { chromium } from 'playwright';
import fs from 'fs';
const HARI = +process.env.HARI || 7, SIMPAN_HARI = 30, now = Date.now() / 1000, cut = now - HARI * 86400;
const MENTION = /orna\s*kuy|ornakuy/i, FILE = 'tiktok-bot/postingan.json';
const akun = fs.readFileSync('tiktok-bot/akun.txt', 'utf8').split('\n').map(s => s.replace(/#.*/, '').trim().replace(/^@/, '')).filter(Boolean);
const lama = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { posts: [] };
const all = new Map(lama.posts.filter(p => p.t > now - SIMPAN_HARI * 86400).map(p => [p.id, p]));
const browser = await chromium.launch({ args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({ locale: 'id-ID', timezoneId: 'Asia/Jakarta', viewport: { width: 1280, height: 900 },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' });
const log = []; let baru = 0, total = 0;
for (const u of akun) {
  const page = await ctx.newPage(), items = new Map();
  page.on('response', async r => { if (!r.url().includes('/api/post/item_list')) return; try { (await r.json()).itemList?.forEach(it => items.set(String(it.id), it)); } catch {} });
  try {
    await page.goto('https://www.tiktok.com/@' + u, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(5000);
    for (let k = 0; k < 15; k++) { if (items.size && [...items.values()].some(it => +it.createTime < cut)) break; await page.mouse.wheel(0, 4000); await page.waitForTimeout(1500); }
  } catch (e) { log.push(`@${u}: gagal dibuka (${String(e.message).slice(0, 60)})`); }
  const internal = /\.roblox$/i.test(u); let n = 0;
  for (const it of items.values()) {
    const id = String(it.id), t = +it.createTime; if (t < cut) continue;
    if (!internal && !MENTION.test(it.desc || '')) continue;
    const s = it.statsV2 || it.stats || {}, uu = it.author?.uniqueId || u, type = it.imagePost ? 'photo' : 'video';
    if (!all.has(id)) baru++;
    all.set(id, { id, u: uu, int: internal, type, t, url: `https://www.tiktok.com/@${uu}/${type}/${id}`, cap: String(it.desc || '').slice(0, 80),
      v: +s.playCount || 0, l: +s.diggCount || 0, c: +s.commentCount || 0, s: +s.shareCount || 0, sv: +s.collectCount || 0 });
    n++;
  }
  total += items.size; log.push(`@${u}: ${items.size} postingan terbaca, ${n} cocok`);
  await page.close(); await new Promise(r => setTimeout(r, 2000));
}
await browser.close();
console.log(log.join('\n'));
if (!total) { console.log('Tidak ada postingan terbaca sama sekali (kemungkinan diblokir TikTok). File tidak diubah.'); process.exit(1); }
fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), posts: [...all.values()].sort((a, b) => b.t - a.t) }));
console.log(`${all.size} postingan di file, ${baru} baru`);
