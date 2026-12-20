// 해자 기록·통계: 판정 장부 해시 사슬(ledger.verify) · 반응일(outcome) · 뉴스 반응(newsreact) · 테마 정정 이력(themelog) · AI 비용(claude)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verify, kindOf, KINDS } from "../tools/ledger.mjs";
import { reactionOf, parseLedger, prevMove, OFFICIAL, WINS } from "../tools/outcome.mjs";
import { dayStat, themeOutcome, openReact, afterReact } from "../tools/newsreact.mjs";
import { diffFix } from "../tools/themelog.mjs";
import { costOf } from "../tools/claude.mjs";

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
function chain(rows) {
  let prev = "0";
  return rows.map((r) => { const row = { ...r, prev }; row.h = sha(prev + JSON.stringify(row)).slice(0, 16); prev = row.h; return row; });
}

describe("ledger.verify 판정 장부 위조 검사(가격 보기 전 판정 잠금)", () => {
  const rows = chain([{ id: "a", title: "가 수주", kind: "수주·계약" }, { id: "b", title: "나 실적", kind: "실적" }, { id: "c", title: "다", kind: "기타" }]);
  test("손대지 않은 장부 = 0", () => assert.equal(verify(rows), 0));
  test("빈 장부 = 0", () => assert.equal(verify([]), 0));
  test("판정을 나중에 고치면 잡힘", () => { const t = rows.map((r) => ({ ...r })); t[1].kind = "수주·계약"; assert.equal(verify(t), 1); });
  test("줄을 지우면 사슬이 끊겨 잡힘", () => assert.ok(verify([rows[0], rows[2]]) >= 1));
  test("순서를 바꾸면 잡힘", () => assert.ok(verify([rows[1], rows[0], rows[2]]) >= 1));
  test("해시만 바꿔도 잡힘", () => { const t = rows.map((r) => ({ ...r })); t[2].h = "0000000000000000"; assert.equal(verify(t), 1); });
  test("중간부터 잘라 온 장부(첫 줄 prev 기준)도 통과", () => assert.equal(verify(rows.slice(1)), 0));
});

describe("ledger.kindOf 재료 종류", () => {
  test("결과는 늘 KINDS 안", () => { for (const t of ["가 수주", "뉴욕증시 상승 마감", "비트코인 급락", "오늘 날씨", "트럼프 관세 25%"]) assert.ok(KINDS.includes(kindOf(t))); });
  test("미장 시황", () => assert.equal(kindOf("뉴욕증시, 나스닥 1.2% 상승 마감"), "미장 시황"));
  test("가상자산", () => assert.equal(kindOf("비트코인 시세 9만달러"), "가상자산"));
  test("관세·통상", () => assert.equal(kindOf("美 반도체 수출 통제 강화"), "관세·통상"));
  test("아무것도 아니면 기타", () => assert.equal(kindOf("오늘 날씨 맑음"), "기타"));
});

describe("outcome.reactionOf 판정 시각 → 반응일", () => {
  const td = ["2026-12-18", "2026-12-21", "2026-12-22"];
  test("거래일 09:00 전 = 그날 장전", () => assert.deepEqual(reactionOf("2026-12-21T08:59:00", td), { d0: "2026-12-21", mode: "pre" }));
  test("거래일 장중(09:00~15:19) = 그날 장중", () => { assert.deepEqual(reactionOf("2026-12-21T09:00:00", td), { d0: "2026-12-21", mode: "intra" }); assert.deepEqual(reactionOf("2026-12-21T15:19:59", td), { d0: "2026-12-21", mode: "intra" }); });
  test("15:20 이후 = 다음 거래일 장전", () => assert.deepEqual(reactionOf("2026-12-21T15:20:00", td), { d0: "2026-12-22", mode: "pre" }));
  test("주말 판정 = 다음 거래일 장전", () => assert.deepEqual(reactionOf("2026-12-19T12:00:00", td), { d0: "2026-12-21", mode: "pre" }));
  test("다음 거래일이 아직 없으면 null", () => assert.equal(reactionOf("2026-12-22T16:00:00", td), null));
  test("공식 기준 고정값(2027-03-31까지)", () => { assert.deepEqual({ ...OFFICIAL }, { win: 120, pace: 3, hi: 0.05 }); assert.ok(Object.isFrozen(OFFICIAL)); assert.deepEqual(WINS, [10, 30, 60, 120]); });
});

describe("outcome.parseLedger", () => {
  test("빈 줄·깨진 줄은 건너뜀", () => assert.deepEqual(parseLedger('{"a":1}\n\nnot json\n{"b":2}\n'), [{ a: 1 }, { b: 2 }]));
  test("null·빈 글 = 빈 배열", () => { assert.deepEqual(parseLedger(null), []); assert.deepEqual(parseLedger(""), []); });
});

describe("outcome.prevMove 전일 움직임(어제 돈이 들어왔나)", () => {
  // [날짜, 시, 고, 저, 종, 대금억]
  const dl = Array.from({ length: 22 }, (_, i) => [`d${i}`, 100, 100, 100, 100, 100]);
  dl[20] = ["d20", 100, 130, 100, 120, 500]; // 전일: 고가 +30%, 대금 평소 5배
  test("ph = 전일 고가 ÷ 그 전날 종가, pm = 전일 대금 ÷ 앞 20일 평균", () => assert.deepEqual(prevMove(dl, 21), { ph: 30, pm: 5 }));
  test("앞 자료 2일 미만이면 빈 객체", () => { assert.deepEqual(prevMove(dl, 1), {}); assert.deepEqual(prevMove(null, 5), {}); });
  test("평균 대금 0이면 pm null", () => { const z = dl.map((r) => [...r.slice(0, 5), 0]); assert.equal(prevMove(z, 21).pm, null); });
});

describe("newsreact.dayStat 하루 종목 결과", () => {
  const bars = [["20261215", 0, 0, 0, 100, 100], ["20261216", 0, 0, 0, 100, 100], ["20261217", 0, 0, 0, 100, 200], ["20261218", 100, 130, 95, 120, 900], ["20261219", 0, 0, 0, 132, 300]];
  test("종가%·고가%·대금·평소 대비·다음 날", () => assert.deepEqual(dayStat(bars, "2026-12-18"), { pc: 100, c: 20, h: 30, amt: 900, amt5: 133.3, amtX: 6.75, d1: 10 }));
  test("마지막 날은 d1 null", () => assert.equal(dayStat(bars, "2026-12-19").d1, null));
  test("첫날(전일 없음)·없는 날·빈 자료 = null", () => { assert.equal(dayStat(bars, "2026-12-15"), null); assert.equal(dayStat(bars, "2026-12-25"), null); assert.equal(dayStat([], "2026-12-18"), null); assert.equal(dayStat(null, "2026-12-18"), null); });
  test("전일 종가 0이면 null(거래정지)", () => assert.equal(dayStat([["20261217", 0, 0, 0, 0, 0], ["20261218", 1, 1, 1, 1, 1]], "2026-12-18"), null));
});

describe("newsreact.themeOutcome 테마 반응 합", () => {
  const S = (name, c, h, amt, amt5, d1) => ({ name, st: { c, h, amt, amt5, d1 } });
  test("평균·초과수익·5%↑·상한가 수·대장", () => {
    const r = themeOutcome([S("가", 30, 30, 5000, 1000, 5), S("나", 10, 15, 1000, 500, -5), S("다", 2, 4, 500, 500, null), { name: "라", st: null }], 1);
    assert.equal(r.n, 3); assert.equal(r.c, 14); assert.equal(r.exc, 13); assert.equal(r.up5, 2); assert.equal(r.upper, 1);
    assert.equal(r.amt, 6500); assert.equal(r.amtX, 3.25); assert.deepEqual(r.lead, { name: "가", c: 30, h: 30, amt: 5000 }); assert.equal(r.d1, 0);
  });
  test("시장 평균 모르면 exc null, 다음 날 자료 없으면 d1 칸 없음", () => { const r = themeOutcome([S("가", 5, 5, 100, 0, null)], null); assert.equal(r.exc, null); assert.equal("d1" in r, false); assert.equal(r.amtX, null); });
  test("결과 있는 종목이 없으면 null", () => assert.equal(themeOutcome([{ name: "a", st: null }], 0), null));
});

describe("newsreact.openReact / afterReact 분봉 반응", () => {
  // 누적 대금 분봉(원)
  const m = [];
  let a = 0;
  for (let i = 0; i <= 60; i++) { const mm = 540 + i; a += 1e8; m.push({ t: String(Math.floor(mm / 60)).padStart(2, "0") + String(mm % 60).padStart(2, "0") + "00", p: 100 + i, h: 100 + i + 0.5, a }); }
  test("개장 30분: 시가%·30분%·고가%·대금", () => {
    const r = openReact(m, 100, 100);
    assert.equal(r.o, 0); assert.equal(r.r30, 30); assert.equal(r.h30, 30.5); assert.equal(r.a30, 30); assert.equal(r.a30pct, 30);
  });
  test("평소 대금 모르면 a30pct 없음", () => assert.equal("a30pct" in openReact(m, 100, 0), false));
  test("전일 종가 없거나 9시대 분봉 없으면 null", () => { assert.equal(openReact(m, 0, 1), null); assert.equal(openReact([{ t: "100000", p: 1, a: 1 }], 1, 1), null); });
  test("기사 뒤 5·30분 반응과 앞뒤 대금 배수", () => {
    const r = afterReact(m, "09:20");
    assert.equal(r.r5, Math.round(((125 / 120) - 1) * 1e4) / 100);
    assert.equal(r.r30, Math.round(((150 / 120) - 1) * 1e4) / 100);
    assert.equal(r.aAft, 30); assert.equal(r.aBef, 20); assert.equal(r.aX, 1.5);
  });
  test("기사 시각 전 분봉이 없으면 null", () => assert.equal(afterReact(m, "08:30"), null));
});

describe("themelog.diffFix 테마 정정 이력", () => {
  test("추가·변경·삭제만 기록", () => {
    const out = diffFix({ "sectormap|가": "로봇", "sectormap|나": "보안", "auto|다": "AI" }, { "sectormap|가": "로봇", "sectormap|나": "양자", "auto|라": "원전" }, "2026-12-20T10:00");
    const by = Object.fromEntries(out.map((x) => [x.name, x]));
    assert.equal(out.length, 3);
    assert.deepEqual(by.나, { at: "2026-12-20T10:00", name: "나", before: "보안", after: "양자", kind: "sectormap" });
    assert.equal(by.다.after, null); assert.equal(by.라.before, null); assert.equal(by.라.kind, "auto");
  });
  test("같으면 빈 배열", () => assert.deepEqual(diffFix({ "a|b": "c" }, { "a|b": "c" }, "t"), []));
});

describe("claude.costOf AI 비용(100만 토큰당 달러)", () => {
  test("Haiku: 입력 $0.10·출력 $0.50", () => assert.equal(costOf("claude-haiku-5-5", { input_tokens: 1e6, output_tokens: 1e6 }), 0.6));
  test("Sonnet: 입력 $2·출력 $10", () => assert.equal(costOf("claude-sonnet-5-5", { input_tokens: 1e6, output_tokens: 1e5 }), 3));
  test("캐시 쓰기 1.25배·캐시 읽기 0.1배", () => assert.ok(Math.abs(costOf("claude-sonnet-5-5", { cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 }) - 2.7) < 1e-9));
  test("모르는 모델은 비싸게(Opus 값)", () => assert.equal(costOf("unknown", { input_tokens: 1e6 }), costOf("claude-opus-5-5", { input_tokens: 1e6 })));
  test("usage 없으면 0", () => { assert.equal(costOf("claude-haiku-5-5"), 0); assert.equal(costOf("claude-haiku-5-5", {}), 0); });
});
