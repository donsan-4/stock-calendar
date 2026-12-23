// PCE 발표값 바로 읽기(tools/econcal.mjs parseBea, tools/econfast.mjs) — 엉뚱한 달·날짜 값이 올라가지 않는지
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseBea, beaUrl, etMs } from "../tools/econcal.mjs";
import { due, fill } from "../tools/econfast.mjs";

const page = (day, months, core) => `<p>EMBARGOED UNTIL RELEASE AT 8:30 a.m. EST, Wednesday, ${day}</p><p>Excluding food and energy, the PCE price index also increased 9.9 percent.</p>
<table><tr><th>[Percent change from preceding month]</th></tr><tr><td>&nbsp;</td>${months.map((m) => `<th><strong>${m}</strong></th>`).join("")}</tr>
<tr><td>Current-dollar personal income</td><td>0.3</td><td>0.7</td></tr><tr><td>Current-dollar PCE</td><td>0.6</td><td>0.3</td></tr>
<tr><td>PCE price index</td><td>0.5</td><td>&minus;0.1</td></tr><tr><td>PCE price index excluding food and energy</td>${core.map((v) => `<td>${v}</td>`).join("")}</tr></table>`;
const ok = page("November 25, 2026", ["September", "October"], ["0.2", "0.3"]);

describe("BEA 보도자료 읽기", () => {
  test("주소: 발표 전달, 1월 발표는 지난해 12월", () => {
    assert.equal(beaUrl("2026-12-23"), "https://www.bea.gov/news/2026/personal-income-and-outlays-november-2026");
    assert.equal(beaUrl("2027-01-29"), "https://www.bea.gov/news/2027/personal-income-and-outlays-december-2026");
  });
  test("표의 마지막 달 값", () => assert.deepEqual(parseBea(ok, "2026-11-25"), { "Core PCE Price Index m/m": "0.3%", "PCE Price Index m/m": "-0.1%", "Personal Income m/m": "0.7%", "Personal Spending m/m": "0.3%" }));
  test("발표일이 다르면 안 씀", () => assert.equal(parseBea(ok, "2026-12-23"), null));
  test("달이 다르면 안 씀", () => assert.equal(parseBea(page("December 23, 2026", ["September", "October"], ["0.2", "0.3"]), "2026-12-23"), null));
  test("칸 수가 안 맞으면 그 줄은 안 씀", () => assert.equal(parseBea(page("November 25, 2026", ["September", "October"], ["0.2"]), "2026-11-25")["Core PCE Price Index m/m"], undefined));
  test("빈 페이지", () => assert.equal(parseBea("<html></html>", "2026-12-23"), null));
});
describe("발표 기다리기", () => {
  const ts = etMs("2026-12-23", "08:30"), L = () => [{ d: "2026-12-23", t: "08:30", n: "Core PCE Price Index m/m", a: null }, { d: "2026-12-23", t: "08:30", n: "Final GDP q/q", a: null }];
  test("22:30 KST", () => assert.equal(new Date(ts).toISOString(), "2026-12-23T13:30:00.000Z"));
  test("쉬는 시간 안에 끼거나 지난 지 30분 안이면", () => {
    assert.equal(due(L(), ts - 290e3, 300e3).items.length, 1);
    assert.equal(due(L(), ts - 140e3, 0).ts, ts);
    assert.ok(due(L(), ts + 20 * 60e3, 0));
    assert.equal(due(L(), ts - 400e3, 300e3), null);
    assert.equal(due(L(), ts + 31 * 60e3, 300e3), null);
  });
  test("채우면 다시 안 기다림", () => { const l = L(); assert.equal(fill(due(l, ts, 0).items, { "Core PCE Price Index m/m": "0.2%" }), 1); assert.equal(l[0].as, "bea"); assert.equal(due(l, ts, 0), null); });
});
