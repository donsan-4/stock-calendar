// 돈쏠림 추적: 체결 시각 → 수집 서버 → 중계 → 화면까지 걸리는 시간 재기(12-25 사용자 "초단위를 다투니까, 진짜 중요함")
// 화면과 같은 주소를 0.3초마다 읽어, 새로 온 줄마다 세 가지를 잼. 로그가 공개라 열쇠, 종목, 가격, 금액은 찍지 않고 걸린 시간(ms)과 건수만
//   묶기 = 체결 초의 끝 → 서버가 그 1초를 닫은 때(키움이 늦게 준 만큼 + 다음 체결을 기다린 만큼)
//   나르기 = 서버가 닫은 때 → 여기서 처음 읽힌 때(서버가 중계로 보내는 간격 + 중계)
//   전체 = 체결 초의 끝 → 처음 읽힌 때. 화면은 1초마다 읽으니 평균 0.35초쯤 더 걸림
import { linkKey } from "./ticklink.mjs";
import { pathToFileURL } from "node:url";

export const secEnd = (day, hms) => Date.parse(`${day}T${hms.slice(0, 2)}:${hms.slice(2, 4)}:${hms.slice(4, 6)}+09:00`) + 1000;
export const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
export const sum = (a) => ({ n: a.length, p50: pct(a, 0.5), p90: pct(a, 0.9), max: pct(a, 1) });

async function main() {
  const token = (process.env.DATA_TOKEN || "").replace(/[\r\n\t "]/g, ""), secs = +(process.env.SECS || 90);
  if (!token) throw new Error("설정 없음");
  const key = linkKey(token, "view"), H = { Authorization: `Bearer ${key}`, Origin: "https://donsan.kr" };
  const get = async (since) => { const t0 = Date.now(), r = await fetch(`https://donsan-relay.donsan.workers.dev/v1/tick/get?since=${since}`, { headers: H }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); return [j, Date.now() - t0, Date.now()]; };
  let [j] = await get(0), seq = j.seq;
  const pack = [], carry = [], all = [], rt = [], skew = [], until = Date.now() + secs * 1000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 300));
    let took, seen; [j, took, seen] = await get(seq);
    rt.push(took); skew.push(seen - j.at);
    for (const e of j.ev) { if (e[6]) continue; const end = secEnd(j.day, e[1]); pack.push(e[0] - end); carry.push(seen - e[0]); all.push(seen - end); }
    seq = j.seq;
  }
  console.log(JSON.stringify({ day: j.day, 줄: all.length, 묶기: sum(pack), 나르기: sum(carry), 전체: sum(all), 한번읽기: sum(rt), 시계차: sum(skew) }));
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.log("실패:", e.cause ? "연결 오류" : e.message); process.exit(1); });
