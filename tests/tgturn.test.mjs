// 텔방 속보 '판이 바뀌는 소식' 고르기(tools/tgturn.mjs) — AI는 가짜 답으로 대신
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { kst } from "./_helpers.mjs";
import { turnCand, judgeTurns, turnRule } from "../tools/tgturn.mjs";

const TRUCE = '[속보] 美재무 "미중 무역휴전 6개월 연장…내년 7월10일까지"';
describe("tgturn.turnCand 후보", () => {
  for (const t of [TRUCE, "美상원, '中 반도체 수출통제법' 만장일치 통과", '[속보] 트럼프 "美, 중국에 더 많은 반도체 수출 용의"<신화통신>', "[속보]일본은행 금리 1.50%로 인상…올해 세 번째, 31년 만에 최고"])
    test(`후보: ${t}`, () => assert.equal(turnCand(t), true));
  for (const t of ["일동제약, P-CAB 신약 '큐라잔' 식약처 품목허가 신청", "SK하이닉스, 강남 르메르디앙호텔 부지 매매계약 체결…신사옥 건립 추...", "경영권 지킨 메타바이오메드…주주환원 정책 이어간다", "[특징주] 삼성전자·SK하이닉스, 미중 무역휴전 연장에 동반 강세"])
    test(`후보 아님: ${t}`, () => assert.equal(turnCand(t), false));
});
describe("tgturn.judgeTurns", () => {
  const c = [{ t: kst("2026-12-24T05:56"), title: TRUCE, src: "뉴시스" }, { t: kst("2026-12-24T05:57"), title: "다른 기사", src: "뉴스1" }];
  test("1차와 확인을 모두 통과한 것만", async () => {
    let n = 0; const r = await judgeTurns(c, [], async () => (n++ ? { pick: [{ i: 0, kind: "시장", why: "휴전 연장" }] } : { pick: [{ i: 1 }, { i: 0 }] }));
    assert.deepEqual(r.map((x) => [x.title, x.kind]), [["다른 기사", "시장"]]);
  });
  test("1차가 비면 확인을 안 부름", async () => { let n = 0; assert.deepEqual(await judgeTurns(c, [], async () => (n++, { pick: [] })), []); assert.equal(n, 1); });
  test("AI 실패·이상한 답은 null(규칙으로 대신)", async () => { assert.equal(await judgeTurns(c, [], async () => null), null); assert.equal(await judgeTurns(c, [], async () => ({ x: 1 })), null); });
  test("없는 번호는 버림", async () => assert.deepEqual(await judgeTurns(c, [], async () => ({ pick: [{ i: 9 }, { i: "0" }] })), []));
  test("후보가 없으면 묻지 않음", async () => assert.deepEqual(await judgeTurns([], [], async () => { throw new Error("부르면 안 됨"); }), []));
});
describe("tgturn.turnRule AI 못 쓸 때", () => {
  const at = kst("2026-12-24T06:00"), c = { t: at, title: "[속보] 美재무 “中과 관세휴전 6개월 더 연장 합의”", src: "서울경제" };
  const rec = [{ t: at - 240e3, title: TRUCE, src: "뉴시스" }, { t: at - 60e3, title: '[속보] 베선트 美재무 "중국과 무역협정 내년 7월 10일까지 연장"', src: "머니투데이" }];
  test("언론사 3곳이 같은 결정을 전하면 보냄", () => assert.equal(turnRule(c, rec, []), true));
  test("2곳이면 아직", () => assert.equal(turnRule(c, rec.slice(0, 1), []), false));
  test("같은 주제를 이미 보냈으면 안 보냄", () => assert.equal(turnRule(c, rec, [{ at: at - 60e3, title: TRUCE }]), false));
  test("전망·비판은 안 보냄", () => assert.equal(turnRule({ ...c, title: "[속보] 미중 무역휴전 연장 합의 전망" }, rec, []), false));
});
