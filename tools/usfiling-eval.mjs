// 실적 속보 시험(아무것도 안 올림): 지난 실적 공시를 다시 읽어 어떤 글이 나왔을지, 다가오는 발표의 예상치를 찾는지 로그에만 출력
//  node tools/usfiling-eval.mjs "MU NVDA" "JPM BAC"
import { cikOf, get } from "./secinfo.mjs";
import { earnings, estView } from "./usfiling.mjs";
import { gather, guessNext, research } from "./usest.mjs";
const [past = "", next = ""] = process.argv.slice(2);
const subs = async (s) => { const { cik } = await cikOf(s); return { cik, j: await get(`https://data.sec.gov/submissions/CIK${cik}.json`) }; };
for (const s of past.split(/\s+/).filter(Boolean)) {
  try {
    const { cik, j } = await subs(s), R = j.filings.recent, i = R.form.findIndex((f, k) => f === "8-K" && /2\.02/.test(R.items[k])), t0 = Date.now();
    const r = await earnings(s, cik, R.accessionNumber[i], Date.parse(R.acceptanceDateTime[i]));
    console.log(`## ${s} ${R.acceptanceDateTime[i]} (${((Date.now() - t0) / 1000).toFixed(1)}초)\n${r ? `${r.t}\n${r.body}\n${r.src[0].url}` : "글 없음"}`);
  } catch (e) { console.log(`## ${s} 실패 ${e.message}`); }
}
const one = async (s) => {
  try {
    const { cik, j } = await subs(s), g = guessNext(j.filings.recent), old = Date.now() - g.last < 30 * 864e5; // 막 발표한 곳은 발표 직전 예상치를 찾아 글까지
    const rr = await Promise.all([0, 1].map(() => research(s, j.name, old ? g.last : g.next, Date.now(), old))), r = { n: rr.map((x) => x?.list.length ?? -1), list: gather(null, [], rr.flatMap((x) => x?.list || [])) }, E = estView(r);
    console.log(`## 예상치 ${s} ${old ? "발표" : "어림"} ${new Date(old ? g.last : g.next).toISOString().slice(0, 10)}`, JSON.stringify(r), "\n화면", JSON.stringify(E && { rev: E.rev, eps: E.eps, n: E.n }));
    if (old) { const R = j.filings.recent, i = R.acceptanceDateTime.findIndex((t) => Date.parse(t) === g.last), x = await earnings(s, cik, R.accessionNumber[i], g.last, { est: r }); console.log(x ? `${x.t}\n${x.body}\n${JSON.stringify(x.er)}` : "글 없음"); }
  } catch (e) { console.log(`## 예상치 ${s} 실패 ${e.message}`); }
}
const Q = next.split(/\s+/).filter(Boolean);
await Promise.all([0, 1, 2].map(async () => { while (Q.length) await one(Q.shift()); })); // 세 곳씩 나란히
