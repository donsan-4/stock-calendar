// 1분시황 '주도테마·재료' 카드(app.js themeReacts) — 12-23 사용자 "뉴스 안 맞는다": 세종시/건설 아래 SMR 기사, 건설 대금에 원전주가 섞임
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns, loadWin } from "./_helpers.mjs";

const { themeReacts, rxFam, rxForeign, rxGuard } = pickFns("app.js", ["AMT_HL_MIN", "RATE_HL_MIN", "isAmtHl", "isLead", "leadOrder", "LINK_AMT_MIN", "RX_STOP", "rxWords", "RX_FAM", "rxFam", "rxForeign", "rxGuard", "themeReacts"], { window: {} });
const art = (theme, title) => ({ n: { theme, title }, s: { tags: [] } });
const SMR = art("전력·에너지", "아마존, 美 SMR 12기 추가 추진…두산에너빌리티, 또 한 번의 기회");
const NUKE = "EU 체코 원전 보조금 승인 기대감 등에 관련주 강세";
const day = (over = {}) => ({
  themes: [
    { name: "세종시/건설", reason: "공공기관 174곳 지방 이전 발표 속 건설사 수주 확대 기대감", stocks: [{ name: "삼표시멘트" }, { name: "현대건설" }] },
    { name: "원전", reason: "EU, 체코 원전 정부보조금 승인 소식 등에 상승", stocks: [{ name: "두산에너빌리티" }, { name: "한전기술" }] },
  ],
  features: [
    { name: "삼표시멘트", rate: 25, amount: 1360, reason: "인프라 투자와 재건 기대감 등에 강세" },
    { name: "현대건설", rate: 8, amount: 1174, reason: NUKE },
    { name: "두산에너빌리티", rate: 7, amount: 6010, reason: NUKE },
    { name: "한전기술", rate: 10, amount: 902, reason: NUKE },
  ],
  ...over,
});
const by = (out, name) => out.find((r) => r.theme === name);

describe("테마 종목·대금", () => {
  test("다른 테마 이유로 오른 종목 하나 때문에 그 테마 종목이 딸려 오지 않음", () => {
    const g = by(themeReacts(day(), []), "세종시/건설");
    assert.deepEqual(g.members, ["삼표시멘트", "현대건설"]);
    assert.equal(g.amt, 1360 + 1174);
    assert.equal(g.rep.name, "삼표시멘트");
  });
  test("같은 이유로 오른 특징주는 그 이유의 주인 테마에는 그대로 붙음", () => {
    const L = day(); L.features.push({ name: "비에이치아이", rate: 5, amount: 904, reason: NUKE });
    const out = themeReacts(L, []);
    assert.ok(by(out, "원전").members.includes("비에이치아이"));
    assert.ok(!by(out, "세종시/건설").members.includes("비에이치아이"));
  });
  test("표마다 대금이 다르면 큰 쪽(통합)을 씀", () => {
    const L = day(); L.sectors = [{ name: "원전", reason: "체코 원전", stocks: [{ name: "두산에너빌리티", amount: 3300 }] }];
    assert.equal(by(themeReacts(L, []), "원전").amt, 6010 + 902 + 1174);
    L.sectors[0].stocks[0].amount = 6020;
    assert.equal(by(themeReacts(L, []), "원전").amt, 6020 + 902 + 1174);
  });
  test("이름만 다른 같은 테마가 두 자리를 다 차지하지 않음", () => {
    const st = [{ name: "안랩" }, { name: "지니언스" }], why = "잇따른 해킹에 보안 투자 확대 기대감";
    const L = day();
    L.themes.push({ name: "정보보안", reason: why, stocks: st }, { name: "양자암호/보안", reason: why, stocks: st });
    L.features.push({ name: "안랩", rate: 9, amount: 9000, reason: why }, { name: "지니언스", rate: 9, amount: 5000, reason: why });
    assert.deepEqual(themeReacts(L, []).map((r) => r.theme), ["정보보안", "원전"]);
  });
});

describe("기사 붙이기", () => {
  test("SMR 기사는 원전에만, 건설은 비워 둠", () => {
    const out = themeReacts(day(), [SMR]);
    assert.equal(by(out, "원전").also, SMR.n);
    assert.equal(by(out, "세종시/건설").n, null);
    assert.equal(by(out, "세종시/건설").also, null);
  });
  test("회사 이름의 '건설'은 기사 성격으로 안 침: 현대건설 원전 수주는 건설이 아니라 원전", () => {
    const x = art("전력·에너지", "현대건설, 불가리아 원전 본계약 임박");
    const L = day(); L.themes[1].stocks.push({ name: "현대건설" });
    const out = themeReacts(L, [x]);
    assert.equal(by(out, "세종시/건설").also, null);
    assert.equal(by(out, "원전").also, x.n);
  });
  test("건설에 맞는 기사는 건설에 붙음", () => {
    const x = art("증시·정책", "공공기관 지방 이전 명단 오늘 발표");
    assert.equal(by(themeReacts(day(), [SMR, x]), "세종시/건설").n, x.n);
  });
  test("단어가 2개 겹쳐도 성격이 다르면 안 붙음", () => {
    const L = day({ themes: [{ name: "정보보안", reason: "AI 해킹 우려에 보안주로 돈 집중, 리벨리온 투자", stocks: [{ name: "안랩" }] }], features: [{ name: "안랩", rate: 9, amount: 3000 }] });
    const bad = art("반도체", "삼성전자, 토종 AI 반도체 리벨리온에 3000억 투자 추진"), ok = art("양자·보안", "美 AI 해킹 비상, 보안 점검 지시");
    assert.equal(themeReacts(L, [bad])[0].n, null);
    assert.equal(themeReacts(L, [bad, ok])[0].n, ok.n);
  });
  test("성격 판별: 여러 성격이면 모두", () => assert.deepEqual(rxFam("로봇/자동차 부품"), ["로봇", "자동차"]));
});

test("지난 장마감 기록 전체: 한 기사가 두 테마에 안 겹치고, 붙은 기사는 테마와 성격이 맞음", () => {
  const W = loadWin("data/premarket.js", loadWin("data/leaders.js"));
  let seen = 0;
  for (const [d, L] of Object.entries(W.LEADERS)) {
    const out = themeReacts(L, (W.PREMARKET[d]?.news || []).map((n) => ({ n, s: { tags: [] } })));
    const arts = out.flatMap((r) => [r.n, r.also]).filter(Boolean);
    assert.equal(new Set(arts).size, arts.length, d);
    for (const r of out) if (r.also) assert.ok([...rxFam(r.also.title), ...rxFam(r.also.theme)].some((k) => r.fam.includes(k)), `${d} ${r.theme}: ${r.also.title}`);
    seen += arts.length;
  }
  assert.ok(seen > 5);
});

// 12-23 사용자 "다음부터 그런 실수 안 하게 해라": 화면에 나가기 전 마지막 점검 + 실제 있었던 두 날
const recs = (() => {
  const W = loadWin("data/sectormap.js", loadWin("data/premarket.js", loadWin("data/leaders.js")));
  return (d) => themeReacts(W.LEADERS[d], (W.PREMARKET[d]?.news || []).map((n) => ({ n, s: { tags: [] } })), W.SECTOR_FIX);
})();
describe("실제 사례 다시 안 나게", () => {
  test("12-23: 건설 1조(원전주 섞임)로 안 나오고, SMR 기사는 원전에만", () => {
    const out = recs("2026-12-23");
    const g = by(out, "세종시/건설");
    if (g) for (const n of ["두산에너빌리티", "한전기술", "비에이치아이"]) assert.ok(!g.members.includes(n), n);
    assert.equal(by(out, "원전").amt, 9523);
    for (const r of out) for (const n of [r.n, r.also]) if (n && /SMR/.test(n.title)) assert.equal(r.theme, "원전");
  });
  test("12-21: 5G/통신장비에 안랩 등 보안주 대금이 안 섞임", () => {
    const g = by(recs("2026-12-21"), "5G/통신장비");
    if (g) for (const n of ["안랩", "엑스게이트", "윈스테크넷"]) assert.ok(!g.members.includes(n), n);
    assert.ok(!recs("2026-12-21").some((r) => r.amt === 16194));
  });
});
describe("마지막 점검", () => {
  const FIX = { 두산에너빌리티: "원전", 안랩: "보안" };
  test("정해 둔 테마도 상승 이유도 다르면 남의 종목", () => {
    assert.equal(rxForeign({ name: "두산에너빌리티", reason: NUKE }, ["건설"], FIX), true);
    assert.equal(rxForeign({ name: "안랩", reason: "잇따른 해킹에 강세" }, ["통신"], FIX), true);
  });
  test("정해 둔 테마가 같거나, 오늘 이유가 이 테마면 그대로", () => {
    assert.equal(rxForeign({ name: "두산에너빌리티", reason: "" }, ["원전"], FIX), false);
    assert.equal(rxForeign({ name: "두산에너빌리티", reason: "재건 기대감에 강세" }, ["건설"], FIX), false);
    assert.equal(rxForeign({ name: "모르는종목", reason: NUKE }, ["건설"], FIX), false);
  });
  test("묶기 규칙을 지나온 남의 종목도 빠지고 기록에 남음", () => {
    // 이유의 주인이 건설뿐인 날(원전 표가 없음): 묶기 규칙만으로는 두산에너빌리티가 딸려 옴
    const L = day(); L.themes = [L.themes[0]];
    assert.equal(themeReacts(L, [])[0].amt, 1360 + 1174 + 6010 + 902);
    const out = themeReacts(L, [], { ...FIX, 한전기술: "원전" });
    assert.equal(out[0].amt, 1360 + 1174);
    assert.equal(out.skip.length, 2);
  });
  test("성격 다른 기사와, 주소만 다른 같은 제목 기사는 빠짐", () => {
    const a = { title: "원전 수주 임박", url: "a" }, b = { title: "원전 수주, 임박", url: "b" }, c = { title: "반도체 급등", url: "c" };
    const top = [{ theme: "원전", fam: ["원전"], n: a, also: c }, { theme: "원전주", fam: ["원전"], n: b, also: null }], skip = [];
    rxGuard(top, (n) => rxFam(n.title), skip);
    assert.deepEqual([top[0].n, top[0].also, top[1].n], [a, null, null]);
    assert.equal(skip.length, 2);
  });
});
describe("컨트롤타워 '주도테마 묶음·기사 점검' 칸", () => {
  const { themeCheck } = pickFns("relay/src/watch.js", ["themeCheck"]);
  const P = (o) => ({ results: [{ id: "kr-theme", day: "2026-12-23", ok: true, skip: [], ...o }] });
  test("없음 = 회색, 깨끗 = 초록, 걸러 냄 = 노랑, 점검 실패 = 빨강", () => {
    assert.equal(themeCheck(null).lv, "off");
    assert.equal(themeCheck(P()).lv, "ok");
    const w = themeCheck(P({ skip: ["세종시/건설: 두산에너빌리티 종목 뺌(원전)"] }));
    assert.equal(w.lv, "warn"); assert.match(w.v, /두산에너빌리티/);
    assert.equal(themeCheck(P({ ok: false, checks: [{ name: "점검이 돎", ok: false }] })).lv, "bad");
  });
});

describe("빠진 대금과 그날 지정 (12-29 삼성SDI, 인터엑스)", () => {
  const L = () => ({
    sectors: [{ name: "신규주", reason: "상장 뒤 이틀 연속 상한가", stocks: [{ name: "제논", rate: 29, high: 29, amount: 5918, rank: 1 }] }],
    themes: [
      { name: "2차전지/ESS 등", reason: "中 배터리 생산능력 조절 방침", stocks: [{ name: "서진시스템", rate: 29 }, { name: "삼성SDI", rate: 11 }] },
      { name: "로봇 관련주", reason: "CES 로봇 기대감", stocks: [{ name: "인터엑스", rate: 26 }, { name: "KH바텍", rate: 10 }] },
    ],
    features: [{ name: "서진시스템", rate: 29, amount: 2345, reason: "실적 전망" }, { name: "인터엑스", rate: 26, amount: 2779, reason: "산업용 플랫폼" }, { name: "KH바텍", rate: 10, amount: 2552, reason: "로봇 기대감" }],
  });
  test("표에 대금이 없는 종목은 마감 대금으로 채움", () => {
    assert.equal(by(themeReacts(L(), [], {}, { amt: { 삼성SDI: 6385 } }), "2차전지/ESS 등").amt, 2345 + 6385);
  });
  test("표에 적힌 대금은 안 바꿈", () => assert.equal(by(themeReacts(L(), [], {}, { amt: { 서진시스템: 9999 } }), "신규주").amt, 5918));
  test("그날 지정한 테마가 표에 있으면 그쪽으로만 셈", () => {
    const out = themeReacts(L(), [], {}, { today: { 인터엑스: "신규주" }, amt: { 삼성SDI: 100 } });
    assert.equal(by(out, "신규주").amt, 5918 + 2779);
    assert.equal(by(out, "신규주").rep.name, "제논");
    assert.equal(by(out, "로봇 관련주").amt, 2552);
  });
  test("지정 테마가 표에 없거나 같은 계열이면 그대로", () => {
    assert.equal(by(themeReacts(L(), [], {}, { today: { 인터엑스: "우주항공" } }), "로봇 관련주").amt, 2779 + 2552);
  });
  test("옛 날처럼 채울 값이 없어도 됨", () => assert.equal(themeReacts(L(), []).length, 2));
});
