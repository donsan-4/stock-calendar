// 카드 재료 줄 거르기(12-30 로봇 "CES 이후 로봇 자금 대형주 이동")
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";
import { badLine } from "../tools/cardline.mjs";

const EV = [{ date: "2027-01-06", until: "2027-01-09", title: "CES 2027", cat: "conf" }];
test("안 열린 행사를 지난 일로 쓴 줄은 버림", () => {
  assert.ok(badLine("CES 이후 로봇 자금 대형주 이동, 피지컬 AI 보안 수요 부각", "2026-12-30", EV));
  assert.equal(badLine("내년 1월 CES 앞둔 휴머노이드 공개 기대", "2026-12-30", EV), "");
  assert.equal(badLine("CES 이후 로봇주 강세", "2027-01-12", EV), "");
});
test("전망 기사를 일어난 일처럼 쓴 줄은 버림", () => {
  const src = ["로봇 자금이 대형주로 이동 전망"];
  assert.ok(badLine("로봇 자금 대형주 이동", "2026-12-30", EV, src));
  assert.equal(badLine("로봇 자금 대형주 이동 전망", "2026-12-30", EV, src), "");
  assert.equal(badLine("중국 태양광 생산능력 조정 발표에 강세", "2026-12-30", EV, src), "");
});

const R = loadWin("radar.js").Radar, D = "2026-11-10";
const why = (aw, th, map = {}) => R.build({ date: D, snaps: [{ t: "11:20", s: [["1", "가", 8, 900], ["2", "나", 7, 800], ["3", "다", 6, 700], ["4", "라", 6, 700]] }] },
  { Radar: R, SECTOR_FIX: { 가: "로봇", 나: "로봇", 다: "보안", 라: "보안", ...map }, RADAR_GROUP: { auditW: { 로봇: aw } }, RADAR_THEME: { 로봇: th } }, {}).themes.find((t) => t.name === "로봇").why?.title;
const TH = { t: "10:46", w: "CES 앞둔 기대", link: "https://x.kr/1" };
test("점검 줄은 30분 넘게 새로운 기사 재료가 나오면 비켜 줌", () => {
  assert.equal(why({ w: "옛 줄", t: "09:17" }, TH), "CES 앞둔 기대");
  assert.equal(why({ w: "점검 줄", t: "10:40" }, TH), "점검 줄");
  assert.equal(why({ w: "점검 줄", t: "09:17" }, { ...TH, link: "", k: 1 }), "점검 줄");
});
test("점검이 줄을 쓸 때의 대장이 다른 카드로 가면 그 줄은 안 씀", () => {
  assert.equal(why({ w: "보안 수요 부각", t: "10:45", m: ["다", "가"] }, TH), "CES 앞둔 기대");
  assert.equal(why({ w: "로봇 줄", t: "10:45", m: ["가", "나"] }, TH), "로봇 줄");
});
