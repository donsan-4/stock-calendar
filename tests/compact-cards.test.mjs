// 주도테마 카드 배치(radar-live.js compact) — 12-24 사용자 "가로 길게 하는 건 왜 그런 거니", "신규상장 그걸 개별이슈로 다 넣던지 몰아", "앞으로도 그렇게 해"
import { test } from "node:test";
import assert from "node:assert/strict";
import { read, extract } from "./_helpers.mjs";

const compact = new Function("ETC", "ETC_MIN", "MAXS", "CARDS", `${extract(read("radar-live.js"), "compact")}; return compact;`)("개별이슈", 200, 6, 6);
const c = (name, n, o = {}) => ({ name, sum: 300 * n, stocks: Array.from({ length: n }, (_, i) => ({ name: name + i, rate: 7, amt: 300, ...o })) });
const show = (L, solo = [], more = []) => compact(L, solo, more).map((t) => (t.etc ? `개별이슈(${t.stocks.map((x) => x.name + (x.day1 ? ":신규상장" : x.tag ? `:${x.tag}` : "")).join(",")})` : t.name));

test("한 종목 테마는 몇 개든 개별이슈 카드 하나로 맨 끝에, 신규상장·테마 이름은 종목 옆에", () => assert.deepEqual(show([c("원전", 3), c("신규상장주", 1, { day1: true }), c("로봇", 3), c("게임", 1), c("반도체", 3)]), ["원전", "로봇", "반도체", "개별이슈(신규상장주0:신규상장,게임0:게임)"]));
test("1위가 한 종목이어도 개별이슈로", () => assert.deepEqual(show([c("창투사", 1), c("로봇", 2)]), ["로봇", "개별이슈(창투사0:창투사)"]));
test("엔진 개별이슈는 5%↑·200억↑만, 카드에 이미 있는 종목은 빼고 대금 순", () => {
  const s = (name, rate, amt, th) => ({ name, rate, amt, th });
  assert.deepEqual(show([c("로봇", 2)], [s("가", 9, 250, "수소"), s("나", 9, 900), s("다", 3, 900), s("라", 9, 90), s("로봇1", 9, 900)]), ["로봇", "개별이슈(나,가:수소)"]);
});
test("개별이슈를 넣어 홀수가 되면 2종목 이상 테마를 하나 더, 없으면 비워 둠", () => {
  const L = [c("원전", 3), c("로봇", 3), c("게임", 1)];
  assert.deepEqual(show(L, [], [c("원전", 3), c("수소", 1), c("조선", 2), c("방산", 2)]), ["원전", "로봇", "조선", "개별이슈(게임0:게임)"]);
  assert.deepEqual(show(L), ["원전", "로봇", "개별이슈(게임0:게임)"]);
});
test("한 종목 테마도 개별이슈도 없으면 카드 그대로", () => assert.deepEqual(show([c("원전", 3), c("로봇", 2)]), ["원전", "로봇"]));
test("카드는 여섯 종목까지, 가로로 늘리는 카드는 없음", () => {
  assert.equal(compact([c("로봇", 2), ...Array.from({ length: 9 }, (_, i) => c("테마" + i, 1))], [], []).at(-1).stocks.length, 6);
  assert.ok(!/rd-card\.(wide|one)/.test(read("radar.css")));
});

test("반도체 대형주는 테마 카드 뒤 개별이슈 옆, 앞 자리(12-29부터 여섯)가 비면 다음 테마로 채움(12-24 사용자)", () => {
  const M = { ...c("반도체 대형주", 4), mega: true };
  const T = ["로봇", "보안", "AI", "우주", "수소", "조선"].map((n) => c(n, 2));
  assert.deepEqual(show([...T.slice(0, 3), c("제논", 1), M], [], T), ["로봇", "보안", "AI", "우주", "수소", "조선", "반도체 대형주", "개별이슈(제논0:제논)"]);
  assert.deepEqual(show([...T.slice(0, 4), M], [], T), ["로봇", "보안", "AI", "우주", "수소", "조선", "반도체 대형주"]);
  assert.deepEqual(show([...T.slice(0, 2), c("제논", 1), M], [], T.slice(0, 2)), ["로봇", "보안", "반도체 대형주", "개별이슈(제논0:제논)"]);
});

test("같은 이름 카드는 한 장만, 종목 많은 쪽으로(12-29 신규주 두 장)", () => {
  const uniq = new Function(`${extract(read("radar-live.js"), "uniqCards")}; return uniqCards;`)();
  const out = uniq([c("보안", 3), c("신규주", 3), c("바이오", 2), c("신규주", 4), { ...c("반도체 대형주", 2), mega: true }]);
  assert.deepEqual(out.map((t) => t.name + t.stocks.length), ["보안3", "신규주4", "바이오2", "반도체 대형주2"]);
});

test("카드 9종목 안에 오늘 지정, 조회순위 종목(오르는 것)을 먼저, 순서는 원래대로(12-29 뷰노)", () => {
  const W = { SECTOR_TODAY: { "2026-12-29": { 뷰노: "바이오" } }, VR_NOW: { date: "2026-12-29", rows: [{ name: "씨어스" }, { name: "하락주" }] } };
  const topN = new Function("window", "FILE", "MAXS", "mapDay", `${extract(read("radar-live.js"), "topN")}; return topN;`)(W, { date: "2026-12-29" }, 9, (d) => d);
  const st = [...Array.from({ length: 9 }, (_, i) => ({ name: "가" + i, rate: 5 })), { name: "뷰노", rate: 12 }, { name: "하락주", rate: -1 }, { name: "씨어스", rate: 8 }];
  const out = topN(st).map((x) => x.name);
  assert.equal(out.length, 9);
  assert.deepEqual(out, ["가0", "가1", "가2", "가3", "가4", "가5", "가6", "뷰노", "씨어스"]);
});

test("접힌 카드 묶음의 첫 카드에 '1위'가 붙지 않음(12-29 사용자 '1위 잘못표기된듯')", () => {
  assert.match(read("radar-live.js"), /L\.map\(\(t, i\) => card\(t, i \+ SHOW\)\)/);
});
