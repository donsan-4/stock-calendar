// 주요일정 장부(tools/eventcal.mjs): 공식 달력, 만기일 규칙, 뉴스 속 앞날 날짜, data/events.js 자동 칸
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { addNews, allAuto, diffOfficial, expiries, extractDate, loadEvents, mergeOfficial, newsEvent, parseIcs, problems, render, stripAuto } from "../tools/eventcal.mjs";

const text = fs.readFileSync(new URL("../data/events.js", import.meta.url), "utf8");
const cfg = JSON.parse(fs.readFileSync(new URL("../tools/eventcal/official.json", import.meta.url), "utf8"));

describe("data/events.js", () => {
  test("자동 칸이 장부와 같음(다르면 node tools/eventcal.mjs build)", () => assert.equal(render(text, allAuto()), text));
  test("날짜 형식, 두 번 들어간 일정 없음", () => assert.deepEqual(problems(loadEvents(text)), []));
  test("카테고리는 정해진 것만", () => { for (const e of loadEvents(text)) assert.match(e.cat, /^(us|fed|kr|earn|conf|issue|ipo|index)$/, e.title); });
  test("build 를 두 번 돌려도 그대로, 자동 칸을 걷으면 손으로 넣은 것만", () => { assert.equal(render(render(text, allAuto()), allAuto()), text); assert.ok(loadEvents(stripAuto(text)).every((e) => !e.src)); });
  test("공식 장부는 출처와 주소가 다 있음", () => { for (const s of cfg.series) { assert.ok(s.src && /^https:/.test(s.url), s.id); for (const [d] of s.dates) assert.ok(![0, 6].includes(new Date(d).getUTCDay()), `${s.id} ${d} 주말`); } });
  test("problems: 없는 날짜와 겹침을 잡음", () => assert.equal(problems([{ date: "2027-02-30", title: "a" }, { date: "2027-02-01", title: "b" }, { date: "2027-02-01", title: "b" }]).length, 2));
});

describe("합치기와 규칙", () => {
  test("손으로 넣은 같은 종류가 있으면 자동은 뺌, 여러 날 일정도", () => {
    const auto = [{ date: "2027-01-13", title: "美) 12월 소비자물가지수(CPI)", fam: "CPI" }, { date: "2027-02-11", title: "美) 1월 소비자물가지수(CPI)", fam: "CPI" }];
    assert.deepEqual(mergeOfficial([{ date: "2027-01-12", until: "2027-01-13", title: "美 CPI" }], auto).map((e) => e.date), ["2027-02-11"]);
  });
  test("만기일: 쉬는 날이면 앞 거래일", () => {
    const x = expiries(2027, new Set(["2027-05-13"]), new Set(["2027-06-18"]));
    assert.ok(x.some((e) => e.date === "2027-05-12" && e.title === "옵션 만기일"));
    assert.ok(x.some((e) => e.date === "2027-06-17" && /쿼드러플/.test(e.title)));
    assert.ok(x.some((e) => e.date === "2027-03-11" && e.title === "선물·옵션 동시만기일"));
  });
});

describe("뉴스 속 앞날 날짜", () => {
  const D = (title, t = "2026-12-17T09:00") => extractDate(title, t);
  test("내달, 내년, 오는, M월 D일", () => {
    assert.deepEqual(D("삼성전자, 내달 4일 '더 퍼스트룩'서 공개"), { date: "2027-01-04", prec: "day" });
    assert.deepEqual(D("카카오 인적분할 내년 3월 1일로"), { date: "2027-03-01", prec: "day" });
    assert.deepEqual(D("뉴로메카, 내년 3월 착공"), { date: "2027-03", prec: "month" });
    assert.deepEqual(D("제논, 오는 24일 상장"), { date: "2026-12-24", prec: "day" });
    assert.deepEqual(D("미·중 1월 10일 만료 예정"), { date: "2027-01-10", prec: "day" });
  });
  test("기간, 지난 날, 오늘, 없는 날짜는 아님", () => { for (const s of ["82일간 대책 가동", "운영 100일 공개", "30일 걸리던 업무", "심사 30일 단축", "11일 상장", "17일 출범", "2월 30일 시행", "12월 1일 시행된 법"]) assert.equal(D(s), null, s); });
  test("종류가 없거나 증시와 먼 소식은 뺌", () => { assert.equal(newsEvent({ title: "이마트, 30일까지 할인 행사 개최", t: "2026-12-17T09:00", url: "u" }), null); assert.equal(newsEvent({ title: "24일 눈 온다", t: "2026-12-17T09:00", url: "u" }), null); });
  test("같은 소식은 묶고, 날짜가 달라지면 표시, 같은 주소는 다시 안 셈", () => {
    const A = [["a", "SK이노 SKIET 합병 내년 2월 1일 완료"], ["b", "SK이노 SKIET 합병 내년 2월 1일 완료 예정"], ["c", "SK이노 SKIET 합병 내년 3월 1일 완료"]].map(([url, title], i) => ({ url, title, t: `2026-12-17T09:0${i}` }));
    const L = addNews(addNews({ items: [] }, A), A).items;
    assert.equal(L.length, 2); assert.equal(L[0].n, 2); assert.equal(L[0].st, "후보"); assert.deepEqual(L[1].moved, ["2027-02-01"]);
  });
});

test("공식 달력 대조: 없어진 날과 새 날", () => {
  const ics = parseIcs("BEGIN:VEVENT\r\nDTSTART;TZID=US-Eastern:20270113T083000\r\nSUMMARY:Consumer Price\r\n  Index\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20270212T133000Z\r\nSUMMARY:Consumer Price Index\r\nEND:VEVENT");
  assert.deepEqual(ics.map((e) => e.date), ["2027-01-13", "2027-02-12"]); assert.equal(ics[0].title, "Consumer Price Index");
  assert.deepEqual(diffOfficial(cfg, "us-cpi", ics.map((e) => e.date), "2027-01-01"), { gone: ["2027-02-11"], fresh: ["2027-02-12"] });
});
