// 화면을 사람처럼 읽어 찾은 것(12-23 두 번째 종합점검): 되풀이 브리핑, 카드 색, 5000억 종목 수, 미장 휴장 일정, 은/는
import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, pickFns, read } from "./_helpers.mjs";
import { divStats, krGap } from "../tools/usdiv.mjs";
import { dropRepeats, repeats } from "../tools/usflash.mjs";

const H = 36e5, b = (h, t, body = "") => ({ at: h * H, t, body });
const run = (file, names, ret, args = {}) => new Function(...Object.keys(args), `${names.map((n) => extract(read(file), n)).join("\n")}\nreturn ${ret};`)(...Object.values(args));

test("미장 주요뉴스: 제목만 바꾼 같은 사건은 뺌", () => {
  const l = [b(20, "하원, 반도체 수출통제 강화법 331대0 통과"), b(18, "중국, 희토류 수출 전면 금지 검토 보도"), b(20.5, "중국, 미국 칩법 대응 희토류 전면 수출금지 검토"), b(8, "AI칩 수출규제 강화법 하원 331대0 통과")];
  assert.deepEqual(dropRepeats(l).map((x) => x.at / H), [18, 8]);
});
test("미장 주요뉴스: 진행이 있거나 하루 지난 글, 사람이 고친 글은 남김", () => {
  const old = b(8, "AI칩 수출규제 강화법 하원 331대0 통과");
  assert.equal(repeats(b(12, "AI칩 수출규제 강화법 상원 통과"), [old]), false);
  assert.equal(repeats(b(33, "AI칩 수출규제 강화법 하원 통과"), [old]), false);
  assert.equal(dropRepeats([old, { ...b(9, old.t), ed: 1 }]).length, 2);
});
test("카드뉴스: 대금 뒤에 붙은 마이너스도 내림 색", () => {
  const isDn = run("tools/brief/render.mjs", ["isDn"], "isDn");
  assert.deepEqual(["1431억 -2.35%", "-0.5%", "1431억 +2.35%", "+1.2%"].map(isDn), [true, true, false, false]);
});
test("5000억 종목 수는 TOP10 띠와 같은 통합 대금으로, 날짜가 다르면 안 셈", () => {
  const FLOW = { date: "2026-12-23", snaps: [{ s: [["1", "가", 1, 6000], ["2", "KODEX 200", 1, 9000], ["3", "나", 1, 5000], ["4", "다", 1, 4999]] }] };
  const f = run("app.js", ["TK_BAD", "big5k"], "big5k", { FLOW });
  assert.equal(f("2026-12-23"), 2);
  assert.equal(f("2026-12-22"), null);
});
test("미장노트 일정에 미국 휴장·조기폐장이 나옴", () => {
  const f = run("app.js", ["US_EV"], "US_EV");
  assert.equal(f({ title: "성탄절 휴장 (한국·미국)", cat: "index" }), true);
  assert.equal(f({ title: "미국·영국·프랑스·홍콩 증시 조기폐장", cat: "index" }), true);
  assert.equal(f({ title: "독일 증시 휴장", cat: "index" }), false);
});
test("중계 결과: 받침에 맞춰 은/는", () => {
  const f = run("race-page.js", ["eunNeun"], "eunNeun");
  assert.deepEqual(["엠디에스코리아", "제논", "SK"].map(f), ["는", "은", "은(는)"]);
});
test("배당: 예상 입금일이 주말이나 휴장일이면 다음 평일", () => {
  const h = (ex, pay) => ({ ex, pay, a: 0.5 });
  const r = divStats("SPYI", "", [h("2026-11-18", "2026-11-20"), ...Array.from({ length: 10 }, (_, i) => h(`2026-${String(i + 1).padStart(2, "0")}-20`, "")), h("2025-12-24", "2025-12-26")], 50, "2026-12-23");
  assert.deepEqual([r.nx.ex, r.nx.pay], ["2026-12-24", "2026-12-28"]);
});
test("국장 배당: 입금 달 어림(삼성전자 5·8·11·4월, 결산은 4월), 반기 배당은 지난해 다음 회차", () => {
  const mo = (code, ex) => +new Date(Date.parse(ex) + krGap(code, ex) * 864e5).toISOString().slice(5, 7);
  assert.deepEqual(["2026-03-30", "2026-06-29", "2026-09-29", "2025-12-29"].map((d) => mo("005930", d)), [5, 8, 11, 4]);
  assert.deepEqual([mo("105560", "2026-02-26"), mo("105560", "2026-08-06")], [4, 9]);
  const r = divStats("024110", "기업은행", [{ ex: "2026-07-30", pay: "", a: 210 }, { ex: "2026-03-30", pay: "", a: 1048 }, { ex: "2025-03-28", pay: "", a: 1065 }], 18710, "2026-12-23");
  assert.deepEqual([r.nx.ex, r.nx.a], ["2027-03-30", 1048]);
  // 다음 입금 예상도 그 회차 달로(삼성전자 12월 배당락이 2월 입금, 금융지주 2월 배당락이 3월 입금으로 뜨던 것)
  const nx = (code, exs, today) => { const pay = (e) => new Date(Date.parse(e) + krGap(code, e) * 864e5).toISOString().slice(0, 10); return divStats(code, code, exs.map((ex) => ({ ex, pay: pay(ex), a: 1 })), 100, today, null, pay).nx.pay.slice(0, 7); };
  assert.equal(nx("005930", ["2026-09-29", "2026-06-29", "2026-03-30", "2025-12-29"], "2026-12-23"), "2027-04");
  assert.equal(nx("105560", ["2026-11-11", "2026-08-06", "2026-05-07", "2026-02-26"], "2026-12-23"), "2027-04");
});
test("테마사전: 같은 종목코드를 두 이름으로 담지 않음", () => {
  const w = {}; new Function("window", read("data/themedict.js"))(w);
  const own = {}, dup = [];
  for (const [n, c] of Object.entries(w.THEME_CODES)) { if (own[c]) dup.push(`${own[c]}=${n}`); own[c] = n; }
  assert.deepEqual(dup, []);
});
test("다음 시황: 주말과 휴장일을 건너뛰고 다음 거래일로", () => {
  const { nextBriefTxt: f, KR_OFF } = pickFns("lesson.js", ["KR_OFF", "nextBriefTxt"]);
  const at = (t) => new Date(t + ":00Z");
  assert.equal(f("2026-12-24", 2, at("2026-12-24T23:41")), "12.28(월) 장 전"); // 성탄절(금)+주말
  assert.equal(f("2026-12-24", 2, at("2026-12-25T07:00")), "12.28(월) 장 전"); // 휴장일 아침에 '오늘 장 전' 아님
  assert.equal(f("2026-12-30", 2, at("2026-12-30T18:00")), "1.4(월) 장 전"); // 31일 휴장, 새해 첫날, 주말
  assert.equal(f("2026-12-24", 2, at("2026-12-28T07:00")), "오늘 장 전");
  assert.equal(f("2026-12-28", 1, at("2026-12-28T12:00")), "오늘 장 후");
  assert.equal(f("2026-12-28", 2, at("2026-12-28T18:00")), "12.29(화) 장 전");
  assert.deepEqual([...KR_OFF], [...pickFns("race-page.js", ["KR_OFF"]).KR_OFF]);
  assert.deepEqual([...KR_OFF], [...pickFns("app.js", ["KR_OFF"]).KR_OFF]);
  assert.deepEqual([...KR_OFF], [...pickFns("radar-page.js", ["KR_OFF"]).KR_OFF]);
  assert.deepEqual([...KR_OFF], [...pickFns("trend.js", ["KR_OFF"]).KR_OFF]);
});
test("krLast: 휴장일과 주말이면 직전 거래일, 거래일이면 그대로", () => {
  const { krLast } = pickFns("app.js", ["KR_OFF", "krLast"]);
  for (const [d, w] of [["2026-12-25", "2026-12-24"], ["2026-12-27", "2026-12-24"], ["2027-01-01", "2026-12-30"], ["2027-02-09", "2027-02-05"], ["2026-12-28", "2026-12-28"]]) assert.equal(krLast(d), w);
});
