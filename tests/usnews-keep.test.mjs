// 해외 주요뉴스 목록 고르기(tools/usnewsen.mjs pickList) — 12-25 사용자 "왜케뉴스가적지": 밤사이 큰 기사가 아침 새 기사에 밀려 3건만 남은 일
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickList, noise, bornAt, pickFast } from "../tools/usnewsen.mjs";
import { pickFns } from "./_helpers.mjs";

const H = 3600e3, now = 1e12, since = now - 24 * H;
const raw = (n, t, g = "stk", o = {}) => ({ title: `Fresh${n} headline${n} about company${n}`, url: `https://x/${n}`, t, src: "Yahoo Finance", g, ...o });
const kept = (n, s, t, o = {}) => ({ en: `Kept${n} story${n} tariff${n}`, url: `https://k/${n}`, t, s, ko: `남길 기사 ${n}`, kt: `Kept${n} story${n} tariff${n}`, src: "CNBC", g: "mkt", ...o });

test("점수 40 이상 기사는 새 기사가 몰려도 24시간 남음, 낮은 점수와 하루 지난 것은 빠짐", () => {
  const news = Array.from({ length: 80 }, (_, i) => raw(i, now - i * 1000));
  const L = pickList(news, [kept(1, 70, now - 10 * H), kept(2, 20, now - 10 * H), kept(3, 90, now - 25 * H)], since);
  assert.deepEqual(L.filter((x) => x.url.startsWith("https://k/")).map((x) => x.url), ["https://k/1"]);
  assert.equal(L.length, 29); // 새 종목 기사 28칸 + 남긴 1건
  assert.equal(L.at(-1).ko, "남길 기사 1");
});
test("같은 주소에서 제목이 바뀌면 새 제목으로(옛 번역은 안 물려줌)", () => {
  const L = pickList([raw(1, now, "mkt", { url: "https://k/1", title: "Totally different title today" })], [kept(1, 70, now - H)], since);
  assert.equal(L.length, 1); assert.equal(L[0].en, "Totally different title today"); assert.equal(L[0].ko, undefined);
});
test("투자 권유, 자동 생성 글은 빼고 사건 기사는 남김", () => {
  for (const t of ["5 Stocks That Will Make You Rich Over the Next 5 Years", "Alphabet (GOOGL) Outpaces Stock Market Gains: What You Should Know", "Is It Too Late To Buy Verizon Stock?", "BC-Most Active Stocks"]) assert.ok(noise(t), t);
  for (const t of ["S&P 500, chip stocks slip as Trump says he will sign chip export bill", "SpaceX (SPCX) Plans $250 Billion 2027 Chip Order As Its Biggest AI Bet Yet", "Super Micro Rises 1%, Dell Up 2% as U.S. and China Extend Trade Truce Six Months", "XPLR Infrastructure Soars 97% on All-Cash $11-a-Unit Ares Buyout"]) assert.ok(!noise(t), t);
});
test("처음 나온 시각: 시각만 새로 찍은 기사는 옛 시각 그대로, 딴 기사로 갈리면 새 시각", () => {
  const o = { en: "Trump says Cuba posed direct threat after attack", t: now - 9 * H, fs: now - 20 * H };
  assert.equal(bornAt(o, { en: "Cuba posed direct threat, Trump says after attack", t: now }), now - 20 * H);
  assert.equal(bornAt({ ...o, t0: now - 22 * H }, { en: o.en, t: now }), now - 22 * H);
  assert.equal(bornAt(o, { en: "Senate passes budget deal before deadline", t: now }), now);
  assert.equal(bornAt(undefined, { en: o.en, t: now - H }), now - H);
});
test("시각을 새로 찍어도 처음 나온 지 하루 넘으면 남기지 않음", () => {
  assert.equal(pickList([], [kept(1, 85, now - H, { fs: now - 31 * H })], since).length, 0);
});
test("중요순(usnote.js): 1시간에 2점씩 깎아 새벽 기사가 어제 큰 기사보다 위, 큰 기사는 몇 시간 버팀", () => {
  const { newsRank } = pickFns("usnote.js", ["newsT", "newsRank"]);
  const r = (s, h, o = {}) => newsRank({ s, t: now - h * H, ...o }, now);
  assert.ok(r(62, 1) > r(85, 14)); assert.ok(r(85, 5) > r(62, 1));
  assert.equal(r(85, 1, { fs: now - 31 * H }), 85 - 62);
  assert.equal(r(50, 1, { fs: now - 31 * H, t0: now - 2 * H }), 46);
});
test("통신사 첫 보도(2027-01-02 이란 공습 누락): 시장 주제만, 같은 사건은 먼저 나온 것, 종목 기사가 몰려도 자리 있음", () => {
  const it = (title, src, m) => ({ title: `${title} - ${src}`, src, url: `https://news.google.com/${m}`, t: now - m * 60e3, d: "x" });
  const F = pickFast([
    it("US, Israel launch fresh strikes on Iran, Axios reporter says", "Reuters", 25), it("U.S. and Israel launch major strikes against Iran", "Axios", 30),
    it("Iran renews threats to hit global economy if US strikes again", "Reuters", 44), it("Anthony Davis says he fits Warriors style perfectly after blockbuster trade", "Reuters", 20),
    it("", "Reuters", 10), it("US launches strikes on Iran", "AP News", 400),
  ], now - 3 * H, now);
  assert.deepEqual(F.map((x) => [x.src, x.title]), [["Reuters", "Iran renews threats to hit global economy if US strikes again"], ["Axios", "U.S. and Israel launch major strikes against Iran"]]);
  const L = pickList([...F, ...Array.from({ length: 80 }, (_, i) => raw(i, now - i * 1000, i % 2 ? "stk" : "mkt"))], [], since);
  assert.equal(L.filter((x) => x.src === "Axios" && x.g === "mkt").length, 1);
});
