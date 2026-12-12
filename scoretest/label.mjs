// 일회성 채점 시험(12-12): 기사 제목만 보고(가격 없이) Claude가 라벨·확률 매기기
import fs from "node:fs";
const m = await import(process.env.ANTHROPIC_SDK);
const Anthropic = m.default?.default || m.default || m.Anthropic;
const c = new Anthropic();
const titles = JSON.parse(fs.readFileSync("scoretest/titles.json", "utf8"));
const SYS = `너는 한국 주식 단기 트레이더다. 2026년 12월 국내 뉴스 제목과 발행 시각(한국시간), 제목 속 상장사 이름만 보고 판정한다. 주가 정보는 없다. 결과를 모르는 상태에서 진짜 믿는 대로 매겨라.
각 기사마다 1~5점 정수:
f 신선함: 처음 나온 재료인가(1 이미 여러 번 나옴, 5 완전히 처음)
c 연속성: 같은 회사·소식의 후속 뉴스가 이어질 구조인가(1 단발, 5 후속 일정 확정)
e 확장성: 다른 종목·테마로 번지는가(1 그 종목만, 5 섹터 전체)
k 구체성: 숫자·금액·상대방·일정이 있는가(1 추상적 MOU·전망, 5 금액·수량·일정 명시)
s 수급여력: 움직일 체급(1 초대형주, 5 소형주) — 종목 이름으로 아는 체급 기준
그리고 p: 이 기사 때문에 그 종목이 '진입가(장전 기사는 그날 시가, 장중 기사는 발행 직후 가격) 대비 (발행 뒤 고가+종가)/2 가 +3% 이상'이 될 확률(0~1, 소수 둘째 자리). 평범한 기사 대부분은 낮다. 시황·업황 기사, 단순 주가 동향 기사, 기자 추측 기사는 낮게.
상장사가 여럿이면 종목마다 따로: 결과 배열에 {"tid","stock","f","c","e","k","s","p"}.
출력은 JSON 하나만: {"r":[...]}`;
const B = 40, batches = [];
for (let i = 0; i < titles.length; i += B) batches.push(titles.slice(i, i + B));
const res = [];
let bi = 0;
async function run(batch) {
  const user = batch.map((t) => `${t.tid} | ${t.time} | ${t.stocks.join(", ")} | ${t.title}`).join("\n");
  for (let a = 0; a < 3; a++) {
    try {
      const r = await c.messages.create({ model: "claude-opus-5-5", max_tokens: 16000, system: SYS, messages: [{ role: "user", content: "tid | 시각 | 종목 | 제목\n" + user }] });
      const text = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const j = JSON.parse(text.match(/\{[\s\S]*\}/)[0]);
      res.push(...j.r); return;
    } catch (e) { console.log("재시도", a, e.message); await new Promise((s) => setTimeout(s, 3000)); }
  }
}
await Promise.all(Array.from({ length: 6 }, async () => { while (bi < batches.length) { const b = batches[bi++]; await run(b); if (bi % 10 === 0) console.log(bi, "/", batches.length); } }));
console.log("라벨", res.length);
fs.writeFileSync("scoretest/out/labels.json", JSON.stringify(res));
