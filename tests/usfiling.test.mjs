// 미국 기업 실적 속보(tools/usfiling.mjs)와 예상치(tools/usest.mjs): 원문에 없는 숫자가 글에 못 들어가는지
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, pickExhibit, textOf, proven, range, clean, story, usd, pace, prevEarn, fresh, crosscheck, flat, estView } from "../tools/usfiling.mjs";
import { guessNext, due, gather } from "../tools/usest.mjs";

const DOC = textOf("<p>Revenue of $63.61&#160;billion versus $54.23 billion for the prior quarter and $13.64 billion for the same period last year</p><p>GAAP net income of $47.21 billion, or $41.19 per diluted share</p><p>Revenue $68.0 billion &#177; $1.5 billion</p><p>Non-GAAP net income of $45.90 billion, or $39.93 per diluted share</p><p>Revenue is expected to be $130.0 billion, plus or minus 3%.</p>");
const J = { ko: "마이크론", period: "2027 회계연도 1분기", cur: "USD",
  rev: { v: 63.61e9, y: 13.64e9, q: "Revenue of $63.61 billion versus $54.23 billion for the prior quarter and $13.64 billion for the same period last year" },
  ni: { v: 47.21e9, y: 5.2e9, q: "GAAP net income of $47.21 billion, or $41.19 per diluted share" },
  eps: { v: 39.93, adj: true, q: "Non-GAAP net income of $45.90 billion, or $39.93 per diluted share" },
  nq: { mid: 68e9, pm: 1.5e9, q: "Revenue $68.0 billion ± $1.5 billion" }, fy: null };

describe("숫자 확인", () => {
  const src = flat(DOC);
  test("원문 구절과 숫자가 맞아야 씀", () => {
    assert.ok(proven(63.61e9, "Revenue of $63.61 billion", src));
    assert.ok(!proven(63.71e9, "Revenue of $63.61 billion", src));
    assert.ok(!proven(63.61e9, "Total revenue of $63.61 billion", src));
  });
  test("± 금액과 %", () => {
    assert.deepEqual(range(J.nq, src), { lo: 66.5e9, hi: 69.5e9 });
    const r = range({ mid: 130e9, pct: 3, q: "Revenue is expected to be $130.0 billion, plus or minus 3%" }, src);
    assert.equal(Math.round(r.lo / 1e8), 1261);
    assert.equal(range({ mid: 130e9, pct: 5, q: "Revenue is expected to be $130.0 billion, plus or minus 3%" }, src), null);
  });
  test("표 점선과 달러 표시가 빠져도 같은 구절로 봄", () => assert.ok(clean({ ...J, rev: { v: 112032e6, y: 111616e6, q: "Total revenues ... 112,032 111,616" } }, "Total revenues ............. $ 112,032 $ 111,616 223,753").rev));
  test("조정이라면서 근거 말이 없으면 주당순이익을 안 씀", () => assert.equal(clean({ ...J, eps: { v: 41.19, adj: true, q: "GAAP net income of $47.21 billion, or $41.19 per diluted share".replace("GAAP ", "") } }, DOC).eps, null));
  test("1년 전 값이 원문에 없으면 그 값만 뺌", () => { const f = clean(J, DOC); assert.equal(f.ni.y, null); assert.equal(f.rev.y, 13.64e9); });
});
describe("정식 보고와 맞춰 보기", () => {
  const at = Date.parse("2026-12-17T21:02:00Z"), q = (start, end, val) => ({ start, end, val });
  const facts = (r, n) => ({ facts: { "us-gaap": { Revenues: { units: { USD: r } }, NetIncomeLoss: { units: { USD: n } } } } });
  const f = { rev: { v: 63.61e9, y: 13.64e9 }, ni: { v: 47.21e9, y: 5.24e9 } };
  test("1년 전 값이 다르면 그 값만 뺌", () => {
    const x = crosscheck(f, facts([q("2025-08-29", "2025-11-27", 13.643e9)], [q("2025-08-29", "2025-11-27", 3.2e9)]), at);
    assert.equal(x.rev.y, 13.64e9); assert.equal(x.ni.y, null);
  });
  test("지난 분기 숫자면 안 씀", () => assert.equal(crosscheck({ rev: { v: 41.456e9, y: 1 }, ni: { v: 28.243e9, y: 1 } }, facts([q("2026-02-27", "2026-05-28", 41.456e9)], [q("2026-02-27", "2026-05-28", 28.243e9)]), at), null));
  test("발표문에 1년 전 값이 없으면 정식 보고로 채움, 다른 분기와는 안 맞춰 봄", () => {
    assert.equal(crosscheck({ rev: { v: 9e9, y: null } }, facts([q("2025-08-29", "2025-11-27", 13.643e9)], []), at).rev.y, 13.643e9);
    assert.equal(crosscheck({ rev: { v: 9e9, y: 6e9 } }, facts([q("2025-05-30", "2025-08-28", 5e9)], []), at).rev.y, 6e9);
  });
  test("자료가 없으면 그대로", () => assert.equal(crosscheck(f, null, at), f));
});
describe("글", () => {
  const f = clean(J, DOC);
  const E = estView({ list: [{ u: "https://www.cnbc.com/1", v: 62.1e9, e: 38.3 }, { u: "https://finance.yahoo.com/2", v: 61.9e9 }, { u: "https://a.com/3", v: 45e9 }, { u: "https://b.com/4", v: 62e9 }] });
  test("예상치와 회사 전망 비교", () => {
    const s = story("MU", f, { lo: 60e9, hi: 63e9 }, E);
    assert.equal(s.t, "마이크론 매출 636억 달러, 예상보다 +2.6%");
    assert.equal(s.body, "마이크론(MU) 2027 회계연도 1분기 매출은 636억 달러로 1년 전보다 366% 늘었습니다. 시장 예상치(3곳 기사, 약 620억 달러)보다 2.6% 많습니다. 조정 주당순이익은 39.93달러, 예상치는 38.30달러였습니다. 순이익은 472억 달러입니다. 지난 분기에 회사가 내놓은 매출 전망(600억~630억 달러)보다 높습니다. 회사가 밝힌 다음 분기 매출 전망은 665억~695억 달러입니다.");
  });
  test("화면 막대", () => {
    const e = story("MU", { ...f, ni: { v: 47.21e9, y: 5.24e9 } }, null, E).er;
    assert.deepEqual(e.bars.map((b) => [b[0], b[1]]), [["1년 전", "136억"], ["예상", "620억"], ["이번", "636억"], ["다음 전망", "665억~695억"]]);
    assert.deepEqual(e.etc, [["순이익", "472억", "1년 전 52.4억"], ["주당순이익", "39.93달러", "예상 38.30달러"]]);
    assert.deepEqual(e.es, [["621억", "CNBC"], ["619억", "야후파이낸스"], ["620억", "b"]]);
    assert.deepEqual([e.p, e.d, e.kr], ["2027 회계연도 1분기", 2.6, ["SK하이닉스", "삼성전자"]]);
  });
  test("한 곳뿐이면 제목은 1년 전과 비교하고 매체를 밝힘", () => {
    const s = story("MU", f, null, estView({ list: [{ u: "https://www.cnbc.com/1", v: 62e9 }] }));
    assert.match(s.t, /1년 전보다 \+366%$/); assert.match(s.body, /CNBC 기사에 나온 예상치\(620억 달러\)보다 2\.6% 많습니다/); assert.deepEqual(s.er.es, [["620억", "CNBC"]]);
  });
  test("둘뿐인데 크게 다르면 안 씀", () => assert.equal(estView({ list: [{ u: "https://a.com/1", v: 62e9 }, { u: "https://b.com/1", v: 41e9 }] }), null));
  test("예상치가 없으면 1년 전과 비교", () => assert.equal(story("MU", f, null, null).t, "마이크론 매출 636억 달러, 1년 전보다 +366%"));
  test("둘 다 없거나 달러가 아니면 안 씀", () => { assert.equal(story("X", { ...f, rev: null, ni: null }), null); assert.equal(story("X", { ...f, cur: "EUR" }), null); });
  test("매출이 없으면 순이익으로", () => {
    const s = story("XOM", { ko: "엑슨모빌", period: "2026년 3분기", cur: "USD", rev: null, ni: { v: 15.413e9, y: 7.548e9 }, eps: null }, null, null);
    assert.equal(s.t, "엑슨모빌 순이익 154억 달러, 1년 전 75.5억 달러");
    assert.equal(s.body, "엑슨모빌(XOM) 2026년 3분기 순이익은 154억 달러, 1년 전에는 75.5억 달러였습니다.");
  });
  test("단위를 잘못 읽은 전망은 안 씀", () => assert.ok(!/전망/.test(story("MU", { ...f, nq: null, fy: { lo: 450, hi: 455 } }, { lo: 60, hi: 63 }, null).body)));
  test("값 하나짜리 전망과 거의 같으면 비슷하다고", () => assert.match(story("MU", f, { lo: 63.5e9, hi: 63.5e9 }, null).body, /전망\(635억 달러\)과 비슷합니다/));
  test("금액", () => { assert.equal(usd(-7.25e8), "-7.3억 달러"); assert.equal(usd(5e6), "500만 달러"); });
});
describe("언제, 어느 공시", () => {
  test("동부 시각 기준", () => {
    assert.equal(pace(Date.parse("2026-12-17T21:02:00Z")), 5000);
    assert.equal(pace(Date.parse("2026-12-17T17:00:00Z")), 20000);
    assert.equal(pace(Date.parse("2026-12-17T08:00:00Z")), 0);
    assert.equal(pace(Date.parse("2026-12-19T21:00:00Z")), 0);
  });
  test("목록 읽기", () => {
    const x = parseFeed(`<feed><entry><title>8-K - MICRON (0000723125) (Filer)</title><summary>Item 2.02: Results</summary><updated>2026-12-17T16:02:00-05:00</updated><category term="8-K"/><id>urn:tag:sec.gov,2008:accession-number=0000723125-26-000042</id></entry></feed>`);
    assert.deepEqual(x, [{ form: "8-K", cik: "0000723125", acc: "0000723125-26-000042", at: Date.parse("2026-12-17T21:02:00Z"), earn: true }]);
  });
  test("첨부 가운데 99.1", () => assert.equal(pickExhibit(`<tr><td><a href="/a/92.htm">x</a></td><td>EX-99.2</td></tr><tr><td><a href="/a/91.htm">x</a></td><td>EX-99.1</td></tr>`), "/a/91.htm"));
  const T = ["2026-12-17", "2026-09-30", "2026-06-24", "2026-03-18", "2025-12-17"], R = { form: T.map(() => "8-K"), items: T.map(() => "2.02,9.01"), accessionNumber: T, acceptanceDateTime: T.map((d) => `${d}T21:00:00.000Z`) };
  test("직전 분기와 다음 발표 어림", () => {
    assert.equal(prevEarn(R, "2026-12-17", Date.parse("2026-12-17T21:00:00Z")), "2026-09-30");
    assert.equal(new Date(guessNext(R).next).toISOString().slice(0, 10), "2027-03-17");
  });
  test("예상치는 발표 5일 전부터, 다섯 번까지", () => {
    const c = guessNext(R), d = (s) => Date.parse(`${s}T12:00:00Z`);
    assert.ok(!due(c, null, null, d("2027-03-01"))); assert.ok(due(c, null, null, d("2027-03-14")));
    assert.ok(due(c, { at: d("2027-03-13"), list: [{}] }, null, d("2027-03-14"))); assert.ok(!due(c, { at: d("2027-03-13"), list: [{}, {}, {}, {}] }, null, d("2027-03-14"))); assert.ok(!due(c, null, { next: c.next, n: 5, at: 0 }, d("2027-03-14")));
  });
  test("지난 분기 예상치는 안 씀", () => { assert.equal(fresh({ at: 0 }, 30 * 864e5), null); assert.ok(fresh({ at: 864e5 }, 5 * 864e5)); });
});
describe("예상치 모으기", () => {
  test("시세 사이트의 표 화면은 안 씀", () => {
    const t = ["https://finance.yahoo.com/quote/FDX/analysis/", "https://in.investing.com/pro/NYSE:JPM/earnings", "https://stocknear.com/stocks/STZ/forecast", "https://nexqual.com/FDX", "https://api.x.net/api/news/1"], a = "https://www.tradingkey.com/analysis/stocks/us-stocks/262345704-accenture";
    assert.deepEqual(gather({ rev: [...t, a].map((url) => ({ v: 1e9, url })) }, [...t, a]).map((x) => x.u), [a]);
  });
  test("인도량, 비용 예고 같은 2.02 는 실적 발표로 안 봄", () => {
    const L = [["10-Q", "2026-10-22"], ["8-K", "2026-10-21"], ["8-K", "2026-10-02"], ["10-Q", "2026-07-23"], ["8-K", "2026-07-22"], ["10-Q", "2026-04-23"], ["8-K", "2026-04-22"], ["10-K", "2026-01-29"], ["8-K", "2026-01-28"], ["8-K", "2026-01-02"]];
    const mk = (A) => ({ form: A.map((x) => x[0]), items: A.map((x) => (x[0] === "8-K" ? "2.02,9.01" : "")), acceptanceDateTime: A.map((x) => `${x[1]}T21:00:00Z`) }), d = (t) => new Date(t).toISOString().slice(0, 10);
    assert.deepEqual([d(guessNext(mk(L)).last), d(guessNext(mk(L)).next)], ["2026-10-21", "2027-01-27"]);
    assert.equal(d(guessNext(mk([["8-K", "2027-01-02"], ...L])).next), "2027-01-27"); // 인도량이 새로 떠도 그대로
    assert.equal(d(guessNext(mk([["8-K", "2027-01-27"], ["8-K", "2027-01-02"], ...L])).last), "2027-01-27"); // 연간 보고서가 아직 없어도 새 발표로
  });
  test("1년 전 짝이 없으면 석 달 뒤로 어림", () => assert.equal(guessNext({ form: ["8-K"], items: ["2.02"], acceptanceDateTime: ["2026-10-20T20:00:00Z"] }).next, Date.parse("2027-01-19T20:00:00Z")));
  const u = ["https://www.a.com/1", "https://b.com/2", "https://c.com/3", "https://m.a.com/4"];
  test("검색 결과에 있던 주소만, 매체마다 한 줄, 앞서 모은 것과 합침", () => {
    const j = { rev: [{ v: 62e9, url: u[0] }, { v: 61e9, url: u[3] }, { v: 62e9, url: "https://x.com/9" }, { v: 50, url: u[2] }], eps: [{ v: 38.3, url: u[0] }, { v: 38, url: u[1] }] };
    assert.deepEqual(gather(j, u, [{ u: "https://b.com/9", v: 1e9 }, { u: "https://d.com/1", v: 63e9 }]), [{ u: u[0], v: 62e9, e: 38.3 }, { u: u[1], e: 38 }, { u: "https://d.com/1", v: 63e9 }]);
  });
});
