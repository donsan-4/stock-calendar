// 같이 오르는 테마(12-29 사용자가 준 태양광, 2차전지 증권사 묶음): 순위표에 없던 종목과 흩어진 종목이 한 카드로 모이는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWin, read } from "./_helpers.mjs";
import { coMove, dictGroups, ownGroups, wideRows } from "../tools/cothemes.mjs";

const SRC = `window.THEME_DICT=[{n:"신재생에너지",b:[["태양광",["가솔루션*","나홀딩스*=폴리실리콘","다이엔지","라루"]]]},{n:"우주항공",b:[["공급",["나홀딩스=공급","마","바","사","아"]]]}];window.THEME_DAYS={"신재생에너지":{"나홀딩스":[12,"2026-12-01"]}};`;
const list = ["가솔루션", "나홀딩스", "다이엔지", "라루", "마", "바", "사", "아", "자", "차"].map((name, i) => ({ code: String(i).padStart(6, "0"), name }));
const mk = (o) => new Map(list.map((x) => [x.code, [x.code, x.name, ...(o[x.name] || [0, 50]), null]]));
const G = dictGroups(SRC, list).groups;
const R = { 가솔루션: [7.7, 434], 나홀딩스: [6.5, 420], 다이엔지: [4.4, 7], 라루: [0.7, 6] };

test("절반 넘게 같이 오르면 그 테마, 덜 오른 종목은 빼고", () => assert.deepEqual(coMove(mk(R), G, "11:20").co, { 신재생에너지: ["000000*", "000001*", "000002"] }));
test("2종목뿐이거나 5% 넘는 종목이 없으면 안 묶음", () => {
  assert.deepEqual(coMove(mk({ ...R, 다이엔지: [1, 7] }), G, "11:20").co, {});
  assert.deepEqual(coMove(mk({ 가솔루션: [3, 434], 나홀딩스: [3, 420], 다이엔지: [3, 50], 라루: [3, 6] }), G, "11:20").co, {});
});
test("장 전체가 오르는 날은 시장 평균보다 더 올라야 함", () => {
  const all = Object.fromEntries(list.map((x) => [x.name, [3, 100]]));
  assert.deepEqual(coMove(mk({ ...all, ...R }), G, "11:20").co.신재생에너지, ["000000*", "000001*", "000002"]);
  assert.equal(coMove(mk({ ...all, ...R, 다이엔지: [1, 7], 마: [8, 100], 바: [1, 90], 사: [1, 90] }), G, "11:20").co.우주항공, undefined);
});
test("여러 테마에 걸친 종목은 시장이 자주 그 테마로 산 쪽", () => {
  const c = coMove(mk({ ...R, 마: [6, 100], 바: [5, 90], 사: [4, 90], 아: [3, 90] }), G, "11:20").co;
  assert.ok(c.신재생에너지.includes("000001*")); assert.ok(!c.우주항공.some((x) => x.startsWith("000001")));
});
test("한 번 묶인 테마는 경계에서 조금 밀려도 이어 가고, 크게 밀리면 풀림", () => {
  const prev = { 신재생에너지: ["000000*", "000001*", "000002"] }, soft = mk({ 가솔루션: [4.2, 434], 나홀딩스: [3.9, 420], 다이엔지: [1.4, 7], 라루: [0.7, 6] });
  assert.deepEqual(coMove(soft, G, "11:20").co, {});
  assert.deepEqual(coMove(soft, G, "11:20", prev).co, prev);
  assert.deepEqual(coMove(mk({ 가솔루션: [2.5, 434], 나홀딩스: [0.5, 420], 다이엔지: [-1, 7], 라루: [0, 6] }), G, "11:20", prev).co, {});
});
test("실을 줄: 순위표에 있는 것은 빼고, 한 번 실은 종목은 내려가도 실음", () => {
  const m = mk({ ...R, 자: [2.5, 40], 차: [-3, 40] }), w = wideRows(m, new Set(["000000"]), { 신재생에너지: ["000002"] }, new Set(["000009"])).map((r) => r[1]);
  assert.deepEqual(w, ["나홀딩스", "자", "차", "다이엔지"]);
});
test("실제 사전에 태양광, 양극재 갈래가 있음", () => {
  const g = dictGroups(read("data/themedict.js"), [{ code: "009830", name: "한화솔루션" }, { code: "086520", name: "에코프로" }, { code: "035900", name: "JYP Ent." }]);
  assert.ok(g.groups.some((x) => x.b === "태양광" && x.m[0]?.star)); assert.ok(g.groups.some((x) => x.b === "양극재" && x.m[0]?.code === "086520")); assert.ok(!g.miss.includes("JYPEnt."));
});

const D = "2026-11-10", W = loadWin("radar.js");
const build = (sn, w = {}, nw = {}) => W.Radar.build({ date: D, snaps: [{ t: "11:20", s: [["000100", "큰종목", 0.5, 9000]], ...sn }] }, { Radar: W.Radar, ...w }, nw);
const SN = { s: [["000100", "큰종목", 0.5, 9000], ["000000", "가솔루션", 7.7, 434], ["000001", "나홀딩스", 6.5, 420]], w: [["000002", "다이엔지", 4.4, 7]] };
const CO = { 신재생에너지: ["000000*", "000001*", "000002"] };
const card = (R, n) => [...(R.themes.find((t) => t.name === n)?.stocks || [])].map((x) => x.name).sort();

// 카드 이름은 12-29부터 '태양광/신재생'(사전 갈래 이름은 신재생에너지 그대로)
test("흩어진 종목이 한 카드로, 순위표 밖 작은 종목까지", () => {
  const w = { RADAR_GROUP: { groups: [{ name: "우주항공", stocks: ["나홀딩스"] }], out: { 가솔루션: null } } };
  assert.deepEqual(card(build(SN, w), "태양광/신재생"), []);
  const R = build({ ...SN, co: CO }, w);
  assert.deepEqual(card(R, "태양광/신재생"), ["가솔루션", "나홀딩스", "다이엔지"]);
  assert.equal(R.themes.find((t) => t.name === "태양광/신재생").together, true);
});
test("사용자가 정한 종목과 자기 재료가 다른 종목은 안 끌고 감", () => {
  const a = build({ ...SN, co: CO }, { SECTOR_TODAY: { [D]: { 나홀딩스: "우주항공" } } });
  assert.deepEqual(card(a, "태양광/신재생"), ["가솔루션", "다이엔지"]);
  assert.deepEqual(card(build({ ...SN, co: CO }, { SECTOR_FIX: { 나홀딩스: "우주항공" } }), "태양광/신재생"), ["가솔루션", "다이엔지"]);
  assert.deepEqual(card(build({ ...SN, co: CO }, {}, { 나홀딩스: { title: "[특징주] 나홀딩스, 신약 승인", th: "바이오", ai: 1, fit: 3 } }), "태양광/신재생"), ["가솔루션", "다이엔지"]);
});
test("순위표 밖 종목은 같이 오르지 않으면 혼자 안 띄움", () => assert.ok(!build(SN).solo.some((x) => x.name === "다이엔지")));
test("앞에서 옮긴 종목이 다음 번에 옛 테마로 되돌아가지 않음", () => {
  const w = { Radar: W.Radar, SECTOR_MAP: { 원전: ["나홀딩스", "마"], 신재생에너지: ["나홀딩스"] } }, sn = (t) => ({ t, s: [["000100", "큰종목", 0.5, 9000], ["000004", "마", 9, 2500], ["000003", "라루", 9, 2500], ["000000", "가솔루션", 7.7, 434], ["000001", "나홀딩스", 6.5, 420]], w: SN.w, co: CO });
  const ts = ["11:20", "11:21", "11:22", "11:23"].map(sn);
  for (let i = 1; i <= 4; i++) assert.ok(card(W.Radar.build({ date: D, snaps: ts.slice(0, i) }, w, {}), "태양광/신재생").includes("나홀딩스"), ts[i - 1].t);
});

test("남의 자료 없이 셀 때는 우리 근거가 있는 종목만, *는 우리 기록 두 날이나 사용자 지정", () => {
  const W = { Radar: loadWin("radar.js").Radar, THEME_HIST: { 가솔루션: ["태양광"], 다이엔지: "신재생에너지" }, SECTOR_MAP: {}, SECTOR_FIX: { 라루: "태양광/신재생" }, THEME_OWN: { 가솔루션: [["261228", "태양광/신재생"], ["261229", "태양광/신재생"], ["261230", "태양광/신재생"]], 나홀딩스: [["261230", "태양광/신재생", 1]] } };
  const g = ownGroups(G, list, W, "2026-12-30");
  assert.deepEqual(g.map((x) => x.th), ["신재생에너지"]);
  assert.deepEqual(g[0].m.map((x) => [x.code, x.star, x.days]), [["000000", true, 2], ["000002", false, 0], ["000003", true, 0]]);
});
