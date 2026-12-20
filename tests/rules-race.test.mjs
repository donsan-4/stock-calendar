// 실시간 주도주 중계(race-page.js) 단계 규칙 — 12-19 사용자 확정:
//  입장 500억+8% / 결승 진출(q) = 12시 전 고가 15% + 대금 1,500억 / 돌파 = 결승 진출 종목이 15:30 전 고가 20% + 대금 2,000억
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const R = pickFns("race-page.js", ["START", "ENTER_A", "lvOf", "fmtA", "sg", "dLabel", "tm", "fmtT", "STN"]);
const M = (hm) => R.tm(hm);

describe("lvOf 단계", () => {
  test("결승 진출 + 고가 20% + 2,000억 + 15:30 이전 = 5(돌파)", () => assert.equal(R.lvOf(20, 2000, M("13:00"), 1), 5));
  test("돌파는 15:30 정각까지 인정", () => assert.equal(R.lvOf(25, 3000, M("15:30"), 1), 5));
  test("15:31(연장전 NXT)엔 돌파 아님 → 4", () => assert.equal(R.lvOf(25, 3000, M("15:31"), 1), 4));
  test("결승 진출 못 한 종목은 20%+2,000억이어도 돌파 아님(12시 지남) → 4", () => assert.equal(R.lvOf(25, 5000, M("14:00"), 0), 4));
  test("결승 진출 + 대금 1,999억 → 4(대금 미달)", () => assert.equal(R.lvOf(25, 1999, M("11:00"), 1), 4));
  test("결승 진출 + 고가 19.9% → 4(등락률 미달)", () => assert.equal(R.lvOf(19.9, 9000, M("11:00"), 1), 4));
  test("결승 진출 표시만 있어도 4(고가가 내려와도 단계 유지)", () => assert.equal(R.lvOf(9, 600, M("11:00"), 1), 4));
  test("고가 20%↑(결승 미진출) → 4", () => assert.equal(R.lvOf(20, 100, M("10:00"), 0), 4));
  test("고가 15%~20% → 3(준결승)", () => { assert.equal(R.lvOf(15, 100, M("10:00"), 0), 3); assert.equal(R.lvOf(19.99, 100, M("10:00"), 0), 3); });
  test("고가 10%~15% → 2(본선)", () => { assert.equal(R.lvOf(10, 100, M("10:00"), 0), 2); assert.equal(R.lvOf(14.99, 100, M("10:00"), 0), 2); });
  test("고가 10% 미만 → 1(예선)", () => { assert.equal(R.lvOf(9.99, 9000, M("10:00"), 0), 1); assert.equal(R.lvOf(-5, 9000, M("10:00"), 0), 1); });
  test("q 가 undefined 여도 동작", () => assert.equal(R.lvOf(16, 100, M("10:00")), 3));
});

describe("단계 이름표", () => {
  test("판정 말 대신 사실(12-19 '딱지 달지 말고')", () => {
    assert.equal(R.STN[5], "20%+2,000억 돌파");
    assert.ok(!R.STN.some((x) => /주도주 확정/.test(x)));
  });
  test("중계 시작 08:00(NXT 프리, 12-21 사용자 \"8시로 바꿔\"), 입장 대금 500억", () => { assert.equal(R.START, 480); assert.equal(R.ENTER_A, 500); });
});

describe("표시 도우미", () => {
  test("fmtA: 1만억 미만은 억(천 단위 쉼표)", () => { assert.equal(R.fmtA(1500), "1,500억"); assert.equal(R.fmtA(9999.4), "9,999억"); });
  test("fmtA: 1만억 이상은 조(소수 1자리)", () => { assert.equal(R.fmtA(10000), "1.0조"); assert.equal(R.fmtA(23456), "2.3조"); });
  test("fmtA: 반올림", () => assert.equal(R.fmtA(1499.6), "1,500억"));
  test("sg: 부호 붙임", () => { assert.equal(R.sg(15.04), "+15.0%"); assert.equal(R.sg(0), "+0.0%"); assert.equal(R.sg(-3.26), "-3.3%"); });
  test("tm/fmtT 왕복", () => { for (const s of ["09:00", "12:00", "15:30", "20:00"]) assert.equal(R.fmtT(R.tm(s)), s); });
  test("fmtT: 소수 분은 버림", () => assert.equal(R.fmtT(540.9), "09:00"));
  test("dLabel: 요일 붙은 짧은 날짜", () => { assert.equal(R.dLabel("2026-12-21"), "12.21(월)"); assert.equal(R.dLabel("2026-12-19"), "12.19(토)"); assert.equal(R.dLabel("2027-01-03"), "1.3(일)"); });
});
