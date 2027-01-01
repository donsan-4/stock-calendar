// '지금 이슈' 순위(tools/issues.mjs, issues.js): 언론사 수로 세기, 한 시간 전 비교, AI 답 확인
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./_helpers.mjs";
import { accept, articles, attach, cluster, lines, noise, numbersOk, rank, run, short, system, winOf, hotClusters } from "../tools/issues.mjs";
import { viewed, hotOf } from "../tools/issue-hot.mjs";

const NOW = Date.parse("2026-12-29T09:00:00+09:00"), M = 6e4;
const P = ["www.yna.co.kr", "www.hankyung.com", "www.mk.co.kr", "www.edaily.co.kr", "www.mt.co.kr", "www.fnnews.com", "www.sedaily.com", "www.asiae.co.kr"];
const art = (title, k, ago, n = 0) => ({ t: NOW - ago * M, title, url: `https://${P[k]}/a/${encodeURIComponent(title)}${k}${n}` });
const chip = (k, ago) => art("앱클론 혈액암 치료제 임상 2상 환자 67% 완전관해", k, ago), oil = (k, ago) => art("美 쿠바 공습에도 국제유가 하락 WTI 79달러", k, ago);
const feed = { nv: [0, 1, 2, 3, 4].map((k) => chip(k, 10 + k)), rss: [...[0, 1, 2, 3].map((k) => oil(k, 100)), oil(4, 5), ...Array.from({ length: 6 }, (_, k) => art(`서로 다른 작은 소식 ${"가나다라마바"[k].repeat(6)}`, k, 20))] };
const no = (user, re) => user.split("\n").map((l) => (re.test(l) && /^(\d+)\. /.test(l) ? parseInt(l) : 0)).filter(Boolean);
const ai = async (tag, sys, user) => ({ new: [{ n: no(user, /쿠바/), r: "美 쿠바 공습", t: "美 쿠바 공습에도 유가 하락", w: "유가가 79달러로 내렸어요.", th: "지정학", s: [] },
  { n: no(user, /앱클론/), r: "앱클론 임상 성공", t: "앱클론 치료제 임상 2상 67% 완전관해", w: "환자 67%가 완전관해예요. 시장은 9조 원이에요.", th: "바이오", s: ["앱클론", "셀트리온"] }] });

test("같은 언론사가 여러 번 써도 한 곳, 목표가와 홍보성 기사는 뺌", () => {
  const a = articles({ nv: [chip(0, 5), { ...chip(0, 6), url: "https://www.yna.co.kr/z" }, chip(1, 5)], rss: [chip(1, 5)] }, NOW, 2);
  assert.equal(a.length, 3); assert.equal(cluster(a).length, 1);
  for (const t of ["삼성전자 목표가 30만원으로 상향", "[브랜드평판] 로봇 상장기업 12월 1위", "카카오뱅크 OX 퀴즈, 12월 29일 정답은?"]) assert.ok(noise(t), t);
  assert.ok(!noise("앱클론, 혈액암 치료제 임상 2상 환자 67% 완전관해"));
});
test("평일 낮은 4시간, 밤과 주말은 6시간", () => {
  assert.equal(winOf(NOW), 4); assert.equal(winOf(NOW + 13 * 36e5), 6); assert.equal(winOf(Date.parse("2026-12-26T10:00:00+09:00")), 6);
});
test("순위는 언론사 수, 한 시간 안에 처음 나온 이슈는 '새로'", async () => {
  const { out, st } = await run(feed, {}, NOW, ai);
  assert.deepEqual(out.items.map((x) => [x.t.slice(0, 3), x.c, x.m]), [["美 쿠", 5, 0], ["앱클론", 5, "new"]]);
  assert.deepEqual(out.items[1].s, ["앱클론"], "제목에 없는 종목은 빠짐");
  assert.equal(out.items[1].w, "환자 67%가 완전관해예요.", "제목에 없는 숫자가 든 문장은 빠짐");
  assert.equal(out.at, NOW);
  // AI 가 멈춰도 직전 이슈에 새 기사를 붙여 다시 셈. at 은 그대로라 오래되면 화면이 숨김
  const r = await run({ ...feed, nv: [...feed.nv, { ...chip(5, 0), t: NOW + 11 * M }, ...[0, 1].map((k) => ({ ...art("정부 반도체 수출 지원책 새로 발표", k, 0), t: NOW + 11 * M }))] }, JSON.parse(JSON.stringify(st)), NOW + 12 * M, async () => null);
  assert.deepEqual(r.out.items.map((x) => [x.t.slice(0, 3), x.c]), [["앱클론", 6], ["美 쿠", 5]]);
  assert.equal(r.out.at, NOW);
});
test("AI 에는 안 묶인 묶음만 묻고, 이슈가 아니라고 뺀 것은 다시 안 물음", async () => {
  const pr = (k, ago) => art("가나보험 펫보험 온라인 가입 채널 확대", k, ago), f = { ...feed, nv: [...feed.nv, pr(0, 9), pr(1, 9)] };
  let { st } = await run(f, {}, NOW, ai); assert.ok(st.no.some((u) => /펫보험/.test(decodeURIComponent(u[0]))));
  let calls = 0; const spy = async (t, s, u) => { calls++; assert.ok(!/펫보험/.test(u)); assert.match(u, /i1: 美 쿠바/); return { add: { i1: no(u, /확전/), i99: [1] }, new: [] }; };
  const later = NOW + 20 * M, add = (title, k) => ({ ...art(title, k, 0), t: later - M });
  let r = await run({ ...f, nv: [...f.nv, { ...pr(3, 0), t: later - M }] }, st, later, spy);
  assert.equal(calls, 0, "뺀 홍보 기사가 늘어도 안 부름"); assert.equal(r.out.at, later);
  r = await run({ ...f, nv: [...f.nv, add("확전 신호 없자 뉴욕유가 하락 마감", 5), add("확전 신호 없자 뉴욕유가 하락 마감", 6)] }, r.st, later + M, spy);
  assert.equal(calls, 1); assert.equal(r.out.items.find((x) => x.id === "i1").c, 7);
});
test("AI 가 번호를 잘못 써도 딴 이야기는 안 섞이고, 실패하면 직전 이슈와 시각을 그대로 둠", async () => {
  const ls = lines(cluster(articles({ nv: [chip(0, 1), chip(1, 1), ...[0, 1].map((k) => art("한국타이어 이웃사랑 성금 9억 기탁", k, 2))] }, NOW, 2)));
  const g = accept({ new: [{ n: [1, 2, 999], r: "앱클론 임상 성공", t: "앱클론 혈액암 치료제 임상 성공", w: "" }, { n: "x" }], merge: [["i1", "i9"], 3], add: null }, ls, [], 9);
  assert.equal(g.issues.length, 1); assert.equal(g.issues[0].urls.length, 2); assert.equal(g.no.length, 1);
  assert.deepEqual(accept(null, ls).issues, []);
  const two = [{ id: "i1", t: "美 쿠바 공습에 증시 하락", w: "", urls: ["a"] }, { id: "i2", t: "쿠바 공습에 뉴욕증시 하락", w: "", urls: ["b"] }, { id: "i3", t: "로봇 안전기준 마련", w: "", urls: ["c"] }];
  assert.deepEqual(accept({ merge: [["i1", "i2"], ["i1", "i3"]] }, [], two).issues.map((x) => [x.id, x.urls.join("")]), [["i1", "ab"], ["i3", "c"]]);
});
test("한 시간 전보다 오르내린 만큼 화살표", () => {
  const A = articles({ nv: [...[0, 1, 2, 3].map((k) => oil(k, 90)), ...[0, 1].map((k) => chip(k, 80)), ...[2, 3, 4].map((k) => chip(k, 5))] }, NOW, 3);
  const is = [/쿠바/, /앱클론/].map((re, i) => ({ id: `i${i}`, r: "r", t: "제목", w: "", th: "", s: [], urls: A.filter((x) => re.test(x.title)).map((x) => x.url) }));
  assert.deepEqual(rank(is, attach(is, A).mem, NOW, 2).map((x) => [x.id, x.c, x.m]), [["i1", 5, 1], ["i0", 4, -1]]);
});
test("숫자는 제목에 있는 것만, AI 에게도 못 박음", () => {
  assert.ok(numbersOk("1627억 달러 적자", "11월 무역적자 1,627억 달러")); assert.ok(!numbersOk("34.7조", "국민성장펀드 34조7천억"));
  assert.match(system(), /지어내지 않는다/);
});
test("짧은 제목은 낱말 중간에서 안 잘림", () => {
  assert.equal(short("삼성, CES 2027에 C랩 스타트업 15곳 출격"), "삼성, CES 2027에 C랩"); assert.equal(short("앱클론 임상 2상 성공"), "앱클론 임상 2상 성공");
  assert.equal(short("개미 코스피 손실 29조, 7764 돼야 본전이에요"), "개미 코스피 손실 29조");
  assert.ok(noise("[오늘의 투자전략] 코스피 배당락에도 반등 전망"));
});
test("거르기 전 전체 기사도 언론사 수에 세지만, 전체 기사뿐인 작은 묶음은 AI 에 안 물음", async () => {
  const f = { nv: [0, 1].map((k) => art("재생에너지 6.8GW 전력망 조기 접속, 변전소 113곳 확충", k, 30)), rss: feed.rss, wire: [...[2, 3, 4, 5].map((k) => art("재생에너지 6.8GW 접속 앞당기고 변전소 113개 더 짓는다", k, 20)), ...[0, 1].map((k) => art("동네 축구대회 결승 열려 주민 환호", k, 9)), art("[특징주] 변전소 확충에 태양광 강세, 한화솔루션 급등", 6, 3)] };
  let asked = "";
  const w = (t, x, s) => ({ r: t, t, w: x, th: "신재생에너지", s });
  const r = await run(f, {}, NOW, async (a, b, u) => { asked = u; return { new: [{ n: no(u, /6\.8GW/), ...w("재생에너지 전력망 조기 접속", "변전소를 113곳 늘려요.", []) }] }; });
  assert.ok(!/축구/.test(asked)); assert.match(asked, /특징주/); assert.equal(r.out.items.find((x) => /전력망/.test(x.t)).c, 6);
  // 나중에 종목 반응이 붙으면 같은 이슈의 글을 고쳐 씀. 기사에 없는 숫자와 종목은 여기서도 빠짐
  const ls = lines(cluster(articles({ wire: [f.wire[6]] }, NOW, 2))), titles = new Map([...f.nv, ...f.wire].map((x) => [x.url, x.title]));
  const g = accept({ add: { i1: [1] }, upd: { i1: w("변전소 확충에 태양광 강세", "변전소를 113곳 늘린다는 소식에 태양광주가 올랐어요. 20조 원 규모예요.", ["한화솔루션", "삼성전자"]), i9: {} } }, ls, r.st.issues.map((x) => ({ ...x })), 5, NOW, titles).issues[0];
  assert.deepEqual([g.id, g.t, g.w, g.s], ["i1", "변전소 확충에 태양광 강세", "변전소를 113곳 늘린다는 소식에 태양광주가 올랐어요.", ["한화솔루션"]]);
});
test("많이 찾는 종목의 재료: 재료 있는 종목만, 같은 재료는 하나로, 이슈에 이어 붙이고 섞기는 켤 때만", async () => {
  const day = new Date(NOW + 9 * 36e5).toISOString().slice(0, 10), hm = (m) => new Date(NOW + 9 * 36e5 - m * 6e4).toISOString().slice(11, 16);
  const news = { 한화솔루션: { title: "[특징주] 변전소 확대에 태양광 기대, 관련주 강세", link: "https://www.yna.co.kr/s1", fit: 2, pub: `${day}T${hm(20)}`, w: "변전소 확대에 태양광 기대" }, 안랩: { title: "안랩 옛 기사 제목입니다", link: "https://www.yna.co.kr/s2", fit: 1, pub: `${day}T${hm(20)}` }, KH바텍: { t: "09:00" } };
  news.OCI홀딩스 = news.한화솔루션;
  const view = (t, l) => ({ t, view: l.map((n) => ["0", n, 1, 0]) });
  const files = [{ date: day, snaps: [view(hm(30), ["안랩"]), view(hm(2), ["한화솔루션", "안랩", "KH바텍", "OCI홀딩스"])] }, { date: "2020-01-01", snaps: [view("23:59", ["딴날"])] }, null];
  const names = viewed(files, day, NOW), hot = hotOf(names, news, { groups: [] }, day);
  assert.deepEqual(names, ["한화솔루션", "안랩", "KH바텍", "OCI홀딩스"]); assert.deepEqual(viewed(files, day, NOW + 2 * 36e5), []);
  assert.deepEqual(hot.map((g) => g.names), [["한화솔루션", "OCI홀딩스"]]);
  assert.deepEqual(hotOf(names, news, { groups: [{ name: "신재생에너지", w: "태양광 기대", stocks: ["OCI홀딩스", "한화솔루션", "없는종목"] }] }, day).map((g) => [g.w, g.names]), [["태양광 기대", ["한화솔루션", "OCI홀딩스"]]]);
  let asked = "", calls = 0;
  const f = { nv: [0, 1, 2].map((k) => art("재생에너지 접속 앞당기고 변전소 113곳 확충", k, 30)), rss: [], hot }, big = [0, 1, 2, 3, 4].map((k) => art("미 국방부 CXMT 군사기업 명단서 제외", k, 30));
  const st = { v: 2, at: NOW - 6e5, tryAt: 0, nextId: 3, no: [], issues: [{ id: "i1", at: 1, r: "변전소 확충", t: "변전소 113곳 확충", w: "변전소를 늘려요.", th: "", s: [], urls: f.nv.map((x) => x.url) }, { id: "i2", at: 1, r: "CXMT 제외", t: "CXMT 명단 제외", w: "빠졌어요.", th: "", s: [], urls: big.map((x) => x.url) }] };
  const ask = async (a, b, u) => { calls++; asked = u; return { add: { i1: [1] }, upd: { i1: { r: "변전소 확충에 태양광 강세", t: "변전소 113곳 확충에 태양광주 강세", w: "변전소를 늘린다는 소식에 태양광주가 올랐어요.", th: "신재생에너지", s: ["OCI홀딩스", "안랩"] } } }; };
  const one = await run({ ...f, nv: [...f.nv, ...big, ...feed.nv] }, structuredClone(st), NOW, ask, 0), two = await run({ ...f, nv: [...f.nv, ...big, ...feed.nv] }, structuredClone(st), NOW, ask, 10);
  assert.match(asked, /1\. ★ 한화솔루션, OCI홀딩스: 변전소 확대에 태양광 기대/); assert.equal(calls, 2);
  assert.deepEqual(one.out.items.map((x) => x.id), ["i2", "i1"]); assert.deepEqual(two.out.items.map((x) => [x.id, x.c]), [["i1", 3], ["i2", 5]]);
  assert.deepEqual(two.out.items[0].s, ["OCI홀딩스"]); assert.ok(!/KH바텍|조회/.test(JSON.stringify(two)));
  // AI 가 이슈가 아니라고 본 재료는 다시 안 물음
  assert.equal(hotClusters(hot, [], new Set([news.한화솔루션.link]), articles({ hot }, NOW, 4)).length, 0);
});
test("이슈 아닌 것 지우기와 고쳐 쓰기는 정해진 때만", () => {
  const u = (k) => [`https://www.yna.co.kr/d${k}`], base = [["i1", "대법원장 탄핵 심판", []], ["i2", "변전소 확충에 한화솔루션 강세", ["한화솔루션"]]].map(([id, t, s], k) => ({ id, r: t, t, w: t, th: "", s, urls: u(k) }));
  const ls = lines(cluster(articles({ nv: [0, 1].map((k) => art("변전소 확충에 지자체 환영 입장 밝혀", k, 5)) }, NOW, 2)));
  const g = accept({ drop: ["i1", "i2", "i9"], add: { i2: [1] }, upd: { i2: { r: "지자체 변전소 환영", t: "변전소 확충에 지자체 환영", w: "변전소 확충을 지자체가 환영했어요.", th: "", s: [] } } }, ls, base, 3, NOW, new Map([[u(1)[0], base[1].t]]));
  assert.deepEqual(g.issues.map((i) => i.t), ["변전소 확충에 한화솔루션 강세"]); assert.ok(g.no.some((x) => x.includes(u(0)[0])));
});
test("AI 숫자가 틀려 기사 제목을 대신 쓸 때 [특징주] 머리와 잘린 꼬리는 뗌", () => {
  const ls = lines(cluster(articles({ nv: [art("[특징주] 서진시스템, 내년 영업이익 4배 급증 전망에 15%대 급등...ESS·...", 0, 5)] }, NOW, 2)));
  const [i] = accept({ new: [{ n: [1], r: "서진시스템 77% 급등", t: "서진시스템 77% 급등", w: "서진시스템이 올랐어요.", th: "ESS", s: [] }] }, ls, [], 1, NOW).issues;
  assert.equal(i.t, "서진시스템, 내년 영업이익 4배 급증 전망에 15%대 급등"); assert.ok(i.r.length <= 20 && /^서진시스템, 내년/.test(i.r));
});
test("화면: 이름으로 가장 최근 등락률을 찾고 지난 날 값은 안 섞음", () => {
  const w = {}; vm.runInNewContext(read("issues.js"), { window: w, document: { getElementById: () => null } });
  const f = [{ date: "2026-12-29", snaps: [{ t: "08:50", s: [["1", "가", 1.5]] }, { t: "09:10", s: [["1", "가", 2.5]] }] }, { date: "2026-12-28", snaps: [{ t: "20:00", s: [["2", "나", 9]] }] }, null];
  assert.equal(JSON.stringify(w.DsIssue.ratesOf(f, new Set(["가", "나"]))), JSON.stringify({ 가: { code: "1", rate: 2.5 } }));
});
test("화면: 상위 목록에서 빠져 묵은 등락률은 안 붙임, 종가는 저녁에도 붙임", () => {
  const w = {}; vm.runInNewContext(read("issues.js"), { window: w, document: { getElementById: () => null } });
  const f = (...s) => [{ date: "2026-12-30", snaps: s.map(([t, ...r]) => ({ t, s: r })) }], r = (x) => Object.keys(w.DsIssue.ratesOf(x, new Set(["가", "나"]))).join();
  assert.equal(r(f(["09:20", ["1", "가", 0]], ["13:20", ["2", "나", 1]])), "나");
  assert.equal(r(f(["13:10", ["1", "가", 0]], ["13:20", ["2", "나", 1]])), "나,가");
  assert.equal(r(f(["15:30", ["1", "가", 0]], ["19:50", ["2", "나", 1]])), "나,가");
});
