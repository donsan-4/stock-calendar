/* 장전뉴스 기사들의 발행 시각을 원문 페이지에서 읽어 data/newsdates.js 에 저장합니다.
 *   node tools/newsdates.mjs
 * GitHub Actions(build.yml)가 data/premarket.js 가 바뀔 때 자동으로 돌립니다.
 * 이미 저장된 주소는 다시 읽지 않고, 못 읽은 기사는 화면에서 주소 속 날짜(있으면)로 대신 표시합니다.
 * 기사 본문은 읽어서 저장하지 않습니다 (발행 시각만).
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rel = (p) => path.join(ROOT, p);
const loadWin = (file) => {
  const win = {};
  if (fs.existsSync(file)) vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: win });
  return win;
};

// "2026-11-30T21:52:31Z", "2026-11-30 06:52:31", "2026.11.30 06:52" … → "2026-11-30T06:52" (한국 시간)
export function toKst(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(s);
  // 12-20 시험에서 찾음: '2026.12.01. 07:15'(네이버·국내 언론 '입력' 꼴)처럼 날짜 뒤 점이 붙으면 시각을 못 읽고 00:00이 됐음 → 점 하나 허용
  const m = s.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [, y, mo, d, h = "0", mi = "0"] = m;
  if (hasZone) {
    const t = new Date(s.replace(" ", "T"));
    if (isNaN(t)) return null;
    const k = new Date(t.getTime() + 9 * 3600e3);
    return k.toISOString().slice(0, 16);
  }
  const p = (x) => String(x).padStart(2, "0");
  return `${y}-${p(mo)}-${p(d)}T${p(h)}:${p(mi)}`; // 시간대 표기가 없으면 한국 언론사 기준(KST)으로 봄
}

// HTML에서 발행 시각 찾기 (메타 태그 → JSON-LD → 네이버 → 흔한 표기)
export function findPublished(html) {
  const meta = (re) => { const m = html.match(re); return m && m[1]; };
  const candidates = [
    meta(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|og:published_time|datePublished|pubdate|publishdate|publish-date|date|dable:published_time|ds:published_time)["'][^>]*content=["']([^"']+)["']/i),
    meta(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|pubdate)["']/i),
    meta(/"datePublished"\s*:\s*"([^"]+)"/i),
    meta(/data-date-time=["']([^"']+)["']/i), // 네이버뉴스
    meta(/<time[^>]+datetime=["']([^"']+)["']/i),
    meta(/(?:입력|등록|기사입력|승인)\s*[:：]?\s*(?:<[^>]+>\s*)*(\d{4}[-.]\d{1,2}[-.]\d{1,2}\.?\s+\d{1,2}:\d{2})/),
  ];
  for (const c of candidates) { const k = toKst(c); if (k) return k; }
  return null;
}

async function main() {
  const P = loadWin(rel("data/premarket.js")).PREMARKET || {};
  const file = rel("data/newsdates.js");
  const dates = { ...(loadWin(file).NEWS_DATES || {}) };
  const urls = [...new Set(Object.values(P).flatMap((d) => (d.news || []).map((n) => n.url)))].filter((u) => !dates[u] && !Object.values(P).some((d) => d.news?.some((n) => n.url === u && n.date)));
  let ok = 0;
  const UA = {
    pc: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    mo: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  };
  // 한 번 실패하면 모바일 브라우저처럼 + 더 길게 한 번 더
  const get = async (u) => {
    let last;
    for (const [ua, ms] of [[UA.pc, 20000], [UA.mo, 35000]]) {
      try {
        const res = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(ms), headers: { "user-agent": ua, "accept-language": "ko-KR,ko;q=0.9", accept: "text/html,*/*" } });
        if (res.ok) return res;
        last = res;
      } catch (e) { last = e; }
    }
    if (last instanceof Error) throw last;
    return last;
  };
  for (const u of urls) {
    try {
      const res = await get(u);
      const buf = Buffer.from(await res.arrayBuffer());
      let html = buf.toString("utf8");
      if (/charset=["']?(euc-kr|ks_c_5601)/i.test(html)) html = new TextDecoder("euc-kr").decode(buf);
      const d = findPublished(html.slice(0, 400000));
      if (d) { dates[u] = d; ok++; console.log("✓", d, u); } else console.log("· 못 찾음", res.status, u);
    } catch (e) {
      console.log("· 실패", e.message, u);
    }
  }
  const sorted = Object.fromEntries(Object.entries(dates).sort());
  fs.writeFileSync(file, `/* 장전뉴스 기사 발행 시각 (한국 시간) — tools/newsdates.mjs 가 원문 페이지에서 자동으로 채움 · 직접 고쳐도 됨 */\nwindow.NEWS_DATES = ${JSON.stringify(sorted, null, 2)};\n`);
  console.log(`✓ 발행 시각 ${ok}/${urls.length}건 새로 찾음 (총 ${Object.keys(sorted).length})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
