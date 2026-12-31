// 장마감 자동 채움(tools/autolead-rows.mjs): 대금은 KRX+NXT 통합, 그날 사람 지정 테마 먼저, 주도 번호는 대금 순
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { closeRows, closeSnap, dayTheme, rankLeads, reasonPick, themeAmts } from "../tools/autolead-rows.mjs";

const SNAP = { t: "15:49", s: [["1", "가", 21, 4222, 25], ["2", "나", 3, 9000, 16]], up: [["1", "가", 21, 4300, 25], ["3", "다", 12, 700, 14]] };

describe("closeSnap 마감 스냅샷", () => {
  const f = { date: "2026-12-28", snaps: [{ t: "10:00", s: [["1", "가", 1, 1]] }, SNAP, { t: "17:00", s: [["1", "가", 1, 1]] }] };
  test("15:30~15:55 중 마지막", () => assert.equal(closeSnap(f, "2026-12-28").t, "15:49"));
  test("다른 날, 마감 전에 끊긴 파일, 없는 파일은 null", () => {
    assert.equal(closeSnap(f, "2026-12-24"), null);
    assert.equal(closeSnap({ ...f, snaps: f.snaps.slice(0, 1) }, "2026-12-28"), null);
    assert.equal(closeSnap(null, "2026-12-28"), null);
  });
});

describe("closeRows 통합 대금", () => {
  const M = { top_rate: [{ name: "가", ret: 21.78, high_ret: 25.1, amt_eok: 1546 }, { name: "라", ret: 11, high_ret: 12, amt_eok: 300 }] };
  const by = (rows) => new Map(rows.map((r) => [r.name, r]));
  test("KRX 대금을 통합으로, 등락률은 KRX 종가 그대로", () => {
    const x = by(closeRows(M, SNAP)).get("가");
    assert.deepEqual([x.amt_eok, x.ret, x.high_ret], [4222, 21.78, 25.1]);
  });
  test("목록에 없던 대금 상위는 더하고, 등락률 줄에만 있는 종목은 안 더함", () => {
    const m = by(closeRows(M, SNAP));
    assert.equal(m.get("나").amt_eok, 9000); assert.equal(m.has("다"), false);
  });
  test("스냅샷에 없거나 스냅샷이 없으면 KRX 그대로", () => {
    assert.equal(by(closeRows(M, SNAP)).get("라").amt_eok, 300);
    assert.equal(by(closeRows(M, null)).get("가").amt_eok, 1546);
  });
  test("목록 대금이 더 커도(장후에 다시 받음) 마감 값", () => assert.equal(by(closeRows({ top_rate: [{ name: "가", ret: 21, amt_eok: 5000 }] }, SNAP)).get("가").amt_eok, 4222));
  test("원래 목록은 안 바꿈", () => { closeRows(M, SNAP); assert.equal(M.top_rate[0].amt_eok, 1546); });
});

describe("dayTheme 그날 사람 지정", () => {
  test("지정이 먼저, 우선주는 본주 따라", () => { assert.equal(dayTheme({ 가: "신규주" }, "가", "AI"), "신규주"); assert.equal(dayTheme({ 가: "신규주" }, "가우", "AI"), "신규주"); });
  test("개별이슈는 안 묶음, 지정 없으면 원래 테마", () => { assert.equal(dayTheme({ 가: "개별이슈" }, "가", "AI"), null); assert.equal(dayTheme(undefined, "가", "AI"), "AI"); });
});

test("rankLeads 대장주 대금이 큰 테마가 주도1(테마 합이 아님), 앞 두 테마의 대장에만 번호", () => {
  const lead = (x) => x.amount >= 2000;
  const s = rankLeads([
    { name: "신규주", stocks: [{ name: "인터엑스", amount: 2893 }, { name: "데스틴파워", amount: 2799 }] },
    { name: "보안", stocks: [{ name: "작은", amount: 100 }, { name: "지니언스", amount: 4781 }] },
    { name: "셋째", stocks: [{ name: "라", amount: 2100 }] },
  ], lead);
  assert.deepEqual(s.map((g) => [g.name, ...g.stocks.map((x) => x.rank ?? 0)]), [["보안", 0, 1], ["신규주", 2, 0], ["셋째", 0]]);
  const none = rankLeads([{ name: "가", stocks: [{ amount: 600 }] }, { name: "나", stocks: [{ amount: 900 }] }], lead);
  assert.deepEqual(none.map((g) => [g.name, g.stocks[0].rank]), [["가", undefined], ["나", undefined]]);
});

test("reasonPick 신규주 이유는 새내기주를 말하는 기사만, 나머지 테마는 대금 큰 종목 기사", () => {
  const g = [
    { name: "제논", amount: 1069, nx: { title: "[특징주] 제논 등 '새내기주', 연말 성장주 순환매.. '급등'" } },
    { name: "인터엑스", amount: 2893, nx: { title: "[특징주] 소프트웨어株, AI 투자 열기에 보안 이슈.. '불기둥'" } },
    { name: "데스틴파워", amount: 2799, nx: { title: "데스틴파워 주가, 급등세" } },
  ];
  assert.equal(reasonPick(g, "신규주").name, "제논");
  assert.equal(reasonPick(g.slice(1), "신규주"), null);
  assert.equal(reasonPick(g, "AI·소프트웨어").name, "인터엑스");
});

test("themeAmts 특징테마 종목 중 대금이 어디에도 없는 것만", () => {
  const L = { features: [{ name: "가", amount: 10 }], themes: [{ stocks: [{ name: "가" }, { name: "나" }, { name: "다" }] }] };
  assert.deepEqual(themeAmts(L, [{ name: "가", amt_eok: 11 }, { name: "나", amt_eok: 6385.2 }]), { 나: 6385 });
  assert.deepEqual(themeAmts({}, []), {});
  assert.deepEqual(themeAmts({ themes: [{ stocks: [{ name: "삼성전자" }] }] }, [{ name: "삼성전자", amt_eok: 53571 }]), {}); // 반도체 대형주는 안 채움
});
