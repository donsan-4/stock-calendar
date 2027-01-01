// 시장 체력(20일선 위 종목 비율, tools/breadth.mjs)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { breadthDays, forScreen, isCommon, mergeDays, pickSource, withToday } from "../tools/breadth.mjs";

const D = (i) => String(20261201 + i);
const bars = (vals) => vals.map((v, i) => [D(i), v]);
const up = bars(Array.from({ length: 20 }, (_, i) => 100 + i)), down = bars(Array.from({ length: 20 }, (_, i) => 100 - i));

describe("breadthDays", () => {
  test("코스피·코스닥 따로, 20일선 위만 셈", () => {
    assert.deepEqual(breadthDays([{ market: "KOSPI", bars: up }, { market: "KOSPI", bars: down }, { market: "KOSDAQ", bars: up }]),
      [{ d: "2026-12-20", kospi: [1, 2], kosdaq: [1, 1] }]);
  });
  test("상장 20거래일 미만과 거래정지(값이 그대로)는 전체 수에서도 빠짐", () => {
    assert.deepEqual(breadthDays([{ market: "KOSPI", bars: up.slice(1) }, { market: "KOSPI", bars: bars(Array(20).fill(100)) }, { market: "KOSPI", bars: up }]),
      [{ d: "2026-12-20", kospi: [1, 1], kosdaq: [0, 0] }]);
  });
  test("종가가 20일선과 똑같으면 위가 아님", () => {
    const v = [...Array(9).fill(90), ...Array(9).fill(110), 100, 100];
    assert.deepEqual(breadthDays([{ market: "KOSDAQ", bars: bars(v) }])[0].kosdaq, [0, 1]);
  });
});

describe("withToday", () => {
  test("어제 값(시간외)을 오늘 기준가로 바꾸고 오늘 종가를 붙임", () => {
    assert.deepEqual(withToday([["20261222", 100], ["20261223", 110]], "20261224", 109, 107), [["20261222", 100], ["20261223", 107], ["20261224", 109]]);
  });
  test("오늘 날짜가 이미 있으면 겹치지 않게 바꿈", () => {
    assert.deepEqual(withToday([["20261223", 100], ["20261224", 999]], "20261224", 101, 100), [["20261223", 100], ["20261224", 101]]);
  });
  test("5대1 분할이면 지난 값도 5분의 1", () => {
    assert.deepEqual(withToday([["20261222", 500], ["20261223", 1000]], "20261224", 210, 200), [["20261222", 100], ["20261223", 200], ["20261224", 210]]);
  });
});

describe("화면 값·기록", () => {
  const a = { d: "2026-12-23", kospi: [60, 80], kosdaq: [90, 150] }, b = { d: "2026-12-24", kospi: [56, 80], kosdaq: [96, 150] };
  test("퍼센트와 전일 대비", () => assert.deepEqual(forScreen([a, b]), { d: "2026-12-24", kospi: { p: 70, up: 56, n: 80, chg: -5 }, kosdaq: { p: 64, up: 96, n: 150, chg: 4 } }));
  test("하루치뿐이면 전일 대비 없음, 없으면 null", () => { assert.equal("chg" in forScreen([a]).kospi, false); assert.equal(forScreen([]), null); assert.equal(forScreen(undefined), null); });
  test("같은 날은 새 값으로 덮고 날짜 순", () => assert.deepEqual(mergeDays([a, b], [{ ...a, kospi: [61, 80] }]).map((x) => [x.d, x.kospi[0]]), [["2026-12-23", 61], ["2026-12-24", 56]]));
  test("우선주 제외", () => { assert.equal(isCommon("005930"), true); assert.equal(isCommon("005935"), false); assert.equal(isCommon("0015G0"), true); });
});

describe("키움 메인, 한투 예비", () => {
  const f = (d) => ({ days: [{ d }] });
  test("하루 늦은 건 키움 그대로(한투는 정규장 기준), 이틀 넘게 늦으면 한투", () => {
    const k = f("2026-12-24"), h = f("2026-12-24");
    const h2 = { days: [{ d: "2026-12-24" }, { d: "2026-12-28" }] };
    assert.equal(pickSource(k, h), k); const y = f("2026-12-23"); assert.equal(pickSource(y, h), y); assert.equal(pickSource(f("2026-12-23"), h2), h2);
    assert.equal(pickSource(null, h), h); assert.equal(pickSource(null, null), null);
  });
  test("키움 서버(파이썬) 셈법이 여기와 같음", () => {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const list = Array.from({ length: 40 }, (_, i) => { let p = 1000; const n = 15 + i; return { market: i % 3 ? "KOSDAQ" : "KOSPI", bars: Array.from({ length: n }, (_, j) => [String(20260101 + 60 - n + j), i === 9 ? 500 : (p = Math.max(100, Math.round(p * (0.9 + rnd() * 0.2))))]) }; });
    const code = "import sys, json; sys.path.insert(0, 'server/kiwoom/src'); import donsan_breadth as B; print(json.dumps(B.breadth_days([(x['market'], x['bars']) for x in json.load(sys.stdin)])))";
    const py = JSON.parse(execFileSync("python3", ["-B", "-c", code], { input: JSON.stringify(list), cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" }));
    assert.ok(py.length > 10); assert.deepEqual(py, breadthDays(list));
  });
  test("파이썬 보통주 거르기", () => {
    const code = "import sys; sys.path.insert(0, 'server/kiwoom/src'); from donsan_breadth import is_common as f; print([f(*x) for x in (('005930','삼성전자'),('005935','삼성전자우'),('069500','KODEX 200'),('0015G0','그린광학'),('483000','키움제11호스팩'),('001360','파워로직스'))])";
    assert.equal(execFileSync("python3", ["-B", "-c", code], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" }).trim(), "[True, False, False, True, False, True]");
  });
});
