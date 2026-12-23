// 1분시황 '주도테마·재료' 카드(app.js themeReacts) — 12-23 사용자 "뉴스 안 맞는다": 세종시/건설 아래 SMR 기사, 건설 대금에 원전주가 섞임
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns, loadWin } from "./_helpers.mjs";

const { themeReacts, rxFam } = pickFns("app.js", ["AMT_HL_MIN", "RATE_HL_MIN", "isAmtHl", "isLead", "leadOrder", "LINK_AMT_MIN", "RX_STOP", "rxWords", "RX_FAM", "rxFam", "themeReacts"]);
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
