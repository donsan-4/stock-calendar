// PCE 발표 순간 바로 올리기(12-23 사용자 "pce 실시간으로 바로 나올 수 있게"). market.yml 의 nap()이 부름
//  node tools/econfast.mjs <market.json> <쉬는 초>
//  쉬는 동안(+2분 30초 여유) PCE 발표 시각이 끼면 그때까지 기다렸다가 BEA 보도자료를 5초마다(3분 뒤부터 10초마다) 8분까지 봄
//  종료 0 = 값 채워 market.json 을 고쳐 씀(올릴 것), 1 = 할 일 없음·아직 안 나옴(파일 그대로)
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { beaActual, econFlash, etMs, isBea } from "./econcal.mjs";

const LEAD = 150e3, LONG = 8 * 60e3, LATE = 30 * 60e3;
// 지금부터 gap 안에 발표되거나, 나온 지 30분 안인데 실제 값이 빈 PCE 묶음
export function due(list, now, gapMs) {
  const L = (list || []).filter((x) => !x.a && x.t && isBea(x.n)).map((x) => ({ x, ts: etMs(x.d, x.t) })).filter(({ ts }) => ts <= now + Math.max(gapMs, LEAD) && now < ts + LATE);
  return L.length ? { ts: L[0].ts, d: L[0].x.d, items: L.filter((o) => o.ts === L[0].ts).map((o) => o.x) } : null;
}
export function fill(items, v) {
  let n = 0;
  for (const x of items) if (!x.a && v?.[x.n]) { x.a = v[x.n]; x.as = "bea"; n++; }
  return n;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

async function main(file, gap) {
  const M = JSON.parse(await readFile(file, "utf8")), D = due(M.econ?.list, Date.now(), gap * 1000);
  if (!D) return 1;
  console.log(`[지표 빠른 길] ${D.items.map((x) => x.n).join(", ")} ${new Date(D.ts).toISOString()} 발표 기다림`);
  await sleep(D.ts + 1000 - Date.now());
  for (;;) {
    try {
      if (fill(D.items, await beaActual(D.d))) {
        M.usflash = econFlash(M.usflash, M.econ);
        await writeFile(file, JSON.stringify(M));
        console.log(`[지표 빠른 길] 발표 ${Math.round((Date.now() - D.ts) / 1000)}초 뒤 채움: ${D.items.map((x) => `${x.n} ${x.a}`).join(", ")}`);
        return 0;
      }
    } catch (e) { console.warn(`[지표 빠른 길] ${e.message}`); }
    const late = Date.now() - D.ts;
    if (late > LONG) { console.log("[지표 빠른 길] 아직 안 나옴, 평소 길로"); return 1; }
    await sleep(late < 3 * 60e3 ? 5000 : 10000);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(process.argv[2], +process.argv[3] || 0).then((c) => process.exit(c), (e) => { console.warn(`[지표 빠른 길] ${e.message}`); process.exit(1); });
