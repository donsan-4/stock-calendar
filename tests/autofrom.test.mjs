// 당일뉴스: 사람 목록 + 자동 기사 합치기(app.js mergeAutoNews)
import test from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const { mergeAutoNews } = pickFns("app.js", ["mergeAutoNews"], { window: {}, NEWS_MAX: 40, NEWS_MAX_BIG: 45 });
const D = "2026-12-22";
const mine = [{ title: "사람이 고른 기사", url: "m1" }];
const auto = { [D]: { news: [
  { title: "아침에 모은 반도체 소식", url: "a1", date: `${D}T07:10` },
  { title: "장중에 나온 로봇 속보", url: "a2", date: `${D}T10:30` },
] } };
const urls = (o) => o[D].news.map((n) => n.url);

test("autoFrom 이 있으면 그 시각 전 자동 기사는 빠지고 뒤 기사는 붙음", () => {
  assert.deepEqual(urls(mergeAutoNews({ [D]: { autoFrom: `${D}T09:00`, news: mine } }, auto)), ["m1", "a2"]);
});
test("autoFrom 이 없으면 지금처럼 자동 기사가 모두 붙음", () => {
  assert.deepEqual(urls(mergeAutoNews({ [D]: { news: mine } }, auto)), ["m1", "a1", "a2"]);
});
