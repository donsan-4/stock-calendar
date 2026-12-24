// 실시간 주도테마 되감기 08:00부터(12-24 사용자 "8시부터 되게"): NXT 프리를 정규장 앞에 붙여도 09:00 뒤 계산은 그대로
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

createRequire(import.meta.url)("../radar.js");
const { withPre, build } = globalThis.Radar;
const DAY = "2026-12-24", W = { SECTOR_FIX: { 가: "로봇", 나: "로봇" } };
const s = (r, a) => [["1", "가", r, a], ["2", "나", r - 1, a / 2]];
const krx = { date: DAY, snaps: [{ t: "09:00", s: s(6, 900) }, { t: "09:20", s: s(8, 2000) }] };
const pre = { date: DAY, market: "NXT 프리마켓", snaps: [{ t: "08:00", s: [] }, { t: "08:05", s: s(3.5, 200) }, { t: "08:50", s: s(30, 700) }] };
const strip = ({ times, ...R }) => R;

describe("NXT 프리 붙이기", () => {
  test("08시대가 앞에 오고, 빈 스냅샷은 뺌", () => {
    assert.deepEqual(withPre(krx, pre).snaps.map((x) => x.t), ["08:05", "08:50", "09:00", "09:20"]);
  });
  test("날짜가 다르거나 프리가 없으면 그대로, 정규장이 없으면 프리만", () => {
    assert.equal(withPre(krx, { ...pre, date: "2026-12-23" }), krx);
    assert.equal(withPre(krx, null), krx);
    assert.equal(withPre(null, pre).src, "pre");
    assert.equal(withPre(null, null), null);
  });
  test("09:00 뒤 결과는 프리를 붙이기 전과 똑같음(상한가 시각·30분 유입 포함)", () => {
    const m = withPre(krx, pre);
    for (const t of ["09:00", "09:20", null]) assert.deepEqual(strip(build(m, W, null, t)), strip(build(krx, W, null, t)));
  });
  test("08시대는 프리 기준(대장 3%↑)으로 카드가 생김", () => {
    const R = build(withPre(krx, pre), W, null, "08:05");
    assert.equal(R.t, "08:05"); assert.equal(R.themes[0]?.name, "로봇");
  });
});
