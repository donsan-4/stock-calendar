// 조회순위로 채운 테마 카드의 재료 줄(radar-live.js fillWhy)
import { test } from "node:test";
import assert from "node:assert/strict";
import { read, extract, loadWin } from "./_helpers.mjs";

const src = read("radar-live.js");
const fillWhy = (t, a, NEWS, window = {}) => new Function("window", "FILE", "NEWS", `${extract(src, "mapDay")}; ${extract(src, "fillWhy")}; return fillWhy;`)({ Radar: {}, ...window }, { date: "2099-01-01" }, NEWS)(t, a);

const MAX = { name: "위메이드맥스", rate: 5.8 }, BH = { name: "비에이치", rate: 10.4 };
const PAR = { title: "[단독] 킹넷, 위메이드 인수 앞두고 中 '미르' PC판 권한 확보", link: "https://x.kr/1", via: "p", parent: "위메이드" };

test("혼자인 자회사 카드 = 모회사 기사를 재료로", () => assert.equal(fillWhy("인터넷·게임", [MAX], { 위메이드맥스: PAR }).link, "https://x.kr/1"));
test("여러 종목 카드엔 모회사 기사 안 씀", () => assert.equal(fillWhy("인터넷·게임", [MAX, BH], { 위메이드맥스: PAR }), null));
test("남의 특징주 기사는 혼자여도 안 씀", () => assert.equal(fillWhy("인터넷·게임", [MAX], { 위메이드맥스: { ...PAR, via: "sw" } }), null));
test("근거 기사가 없으면 빈 줄", () => assert.equal(fillWhy("폴더블폰", [BH], {}), null));
test("숫자만 풀어 쓴 문구를 카드 재료 줄로 만들지 않음", () => assert.doesNotMatch(extract(src, "fillCards"), /조회순위 \$\{/));
test("한텍 기본 테마 = 원전(날짜 지정이 없는 날에도)", () => {
  const W = loadWin("radar.js", loadWin("data/sectormap.js"));
  assert.equal(W.Radar.cands("한텍", W.Radar.dict(W, "2099-01-01"), {}).lock, "원전");
});
test("반도체 대형주 카드: 자기 기사가 없으면 간밤 미장 근거 줄, 장비주 얘기(u 없음)는 안 씀", () => {
  const W = loadWin("radar.js", loadWin("data/sectormap.js"));
  const f = { date: "2099-01-01", snaps: [{ t: "10:00", s: [["005930", "삼성전자", 3, 9000], ["000660", "SK하이닉스", 3, 8000]] }] };
  W.RADAR_THEME = { 반도체: { w: "간밤 미장 반도체 강세에 동반 강세", u: 1 } };
  assert.match(W.Radar.build(f, W, {}).mega.why.title, /간밤 미장/);
  W.RADAR_THEME = { 반도체: { w: "장비 수주 기대" } };
  assert.equal(W.Radar.build(f, W, {}).mega.why, null);
});
