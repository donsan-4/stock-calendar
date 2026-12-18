// 미장 시총표(12-18): 미장노트 등락률 순위가 시총 약 4천억 원↑만 보이게, 서버(AWS)가 읽을 티커→시총 표를 만듦
// 서버에서 나스닥에 직접 가면 응답이 없어서(12-18 확인) GitHub에서 받아 market-data 브랜치 us-mcap.json 으로 올림
// 실행: node tools/usmcap.mjs <out> <old>   12시간 안 받은 게 있으면 그대로 복사
import fs from "node:fs";
const [out, old] = process.argv.slice(2);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
let prev = {};
try { prev = JSON.parse(fs.readFileSync(old, "utf8")); } catch {}
if (prev.at && Date.now() - prev.at < 12 * 36e5 && Object.keys(prev.mc || {}).length > 1000) {
  fs.writeFileSync(out, JSON.stringify(prev));
  process.exit(2); // 2 = 그대로
}
try {
  const r = await fetch("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true", {
    headers: { "User-Agent": UA, Accept: "application/json", Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" }, signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  const mc = {};
  for (const row of j?.data?.rows || []) {
    const v = +String(row.marketCap ?? "").replace(/[$,\s]/g, "");
    if (row.symbol && v > 0) mc[String(row.symbol).trim().toUpperCase()] = Math.round(v);
  }
  if (Object.keys(mc).length < 1000) throw new Error(`시총 ${Object.keys(mc).length}개뿐`);
  fs.writeFileSync(out, JSON.stringify({ at: Date.now(), mc }));
  console.log(`[미장 시총] ${Object.keys(mc).length}개`);
} catch (e) {
  console.warn(`[미장 시총] 실패: ${e.message} → 지난 표`);
  fs.writeFileSync(out, JSON.stringify(prev.mc ? prev : { at: 0, mc: {} }));
  process.exit(2);
}
