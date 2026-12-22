// 간밤 미장 흐름(usflow): 미국 거래일 맞추기, 값 추리기, 낱말로 기사 잇기
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { lastUsDay, usFacts, cleanFlow, flowOf, flowText, narrowFlow } from "../tools/usflow.mjs";

const mk = (d) => ({
  us: { d, all: [{ n: "우주", pct: 2.6 }, { n: "반도체", pct: -0.99 }], mv: [["GM", "General Motors", "자동차·부품", 7.4, 1262]], vol: { ixic: { r: 0.88 } } },
  items: [{ id: "us10y", name: "미국채10년", price: 5.01, pct: 0.62 }], extra: [{ id: "vix", name: "VIX", price: 17, pct: -2.24 }],
  usnews: { list: [
    { t: Date.parse("2026-12-21T22:05:00Z"), s: 55, en: "AST SpaceMobile Jumps" },
    { t: Date.parse("2026-12-22T01:00:00Z"), s: 90, en: "장 시작 뒤 기사" },
    { t: Date.parse("2026-12-20T22:00:00Z"), s: 90, en: "지난 기사" }] },
  usbrief: { mode: "post", lines: ["**우주** 섹터가 강했어요."] },
});

describe("usflow.lastUsDay 아침에 볼 미국 거래일", () => {
  test("화요일 → 월요일", () => assert.equal(lastUsDay("2026-12-22"), "2026-12-21"));
  test("월·일요일 → 금요일", () => { assert.equal(lastUsDay("2026-12-21"), "2026-12-18"); assert.equal(lastUsDay("2026-12-20"), "2026-12-18"); });
});

describe("usflow.usFacts 간밤 값", () => {
  test("섹터·종목 돈·심리·그 밤 기사만", () => {
    const f = usFacts(mk("2026-12-21"), "2026-12-22");
    assert.deepEqual(f.sec, ["우주 +2.6%", "반도체 -0.99%"]);
    assert.deepEqual(f.stocks, ["General Motors(자동차·부품) +7.4% 1262백만달러"]);
    assert.deepEqual(f.mood, ["미국채10년 5.01 (+0.62%)", "VIX 17 (-2.24%)", "나스닥 거래량 평소의 0.88배"]);
    assert.deepEqual(f.news, ["AST SpaceMobile Jumps"]);
    assert.deepEqual(f.brief, ["우주 섹터가 강했어요."]);
  });
  test("미국 날짜가 안 맞거나(휴장·수집 멈춤) 자료가 없으면 null", () => {
    assert.equal(usFacts(mk("2026-12-18"), "2026-12-22"), null);
    assert.equal(usFacts({}, "2026-12-22"), null);
    assert.equal(usFacts(null, "2026-12-22"), null);
  });
});

describe("usflow.flowOf 기사 잇기", () => {
  const flow = cleanFlow({ flows: [{ name: "우주", us: "AST +17%", kr: ["우주항공"], words: ["위성", "AST", "차"] }, { name: "자동차", us: "GM +7%", kr: ["자동차"], words: ["GM", "리비안"] }], mood: "차분" }, "2026-12-21");
  test("흐름 번호", () => { assert.equal(flowOf("위성 70기 시대 앞둔 韓", flow), 0); assert.equal(flowOf("자동차주 순환매 랠리…리비안·GM 급등", flow), 1); });
  test("짧은 영문은 다른 낱말 속에 안 걸림, 한 글자 낱말은 버림", () => { assert.equal(flowOf("GMO 완전표시제 시행", flow), -1); assert.equal(flowOf("KGM 렉스턴 출시", flow), -1); assert.equal(flowOf("자율주행차 안전기반", flow), -1); });
  test("흐름이 없으면 -1·빈 글", () => { assert.equal(flowOf("위성", null), -1); assert.equal(flowText(null), ""); assert.equal(cleanFlow(null, "x"), null); assert.equal(cleanFlow({ flows: [] }, "x"), null); });
  test("그날 후보에 너무 흔한 낱말은 빠지고 드문 낱말은 남음", () => {
    const n = narrowFlow(flow, [...Array(5).fill("위성 기사"), "리비안 급등"], 3);
    assert.deepEqual(n.flows.map((f) => f.words), [["AST"], ["GM", "리비안"]]);
    assert.equal(narrowFlow(null, []), null);
  });
  test("프롬프트 글에 근거와 국장 테마", () => assert.match(flowText(flow), /1\) 우주: AST \+17% → 국장 우주항공/));
});
