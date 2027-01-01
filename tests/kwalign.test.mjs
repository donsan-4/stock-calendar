// 키움 메인 맞춤(tools/kwalign.mjs) — 12-20 사용자 "한투를 써서 데이터가 혼선", "키움 메인으로 통일":
//  한투 줄은 키움 서버(KRX+NXT 통합) 값으로 덮고, 키움에만 있는 대금 상위는 더하고, 키움이 묵으면 한투 그대로(예비)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { read } from "./_helpers.mjs";
import { afterAmt, kwFresh, kwAlign, expNeed } from "../tools/kwalign.mjs";

const KW = { date: "2026-12-18", snaps: [
  { t: "10:00", s: [["000660", "SK하이닉스", -1.3, 12000, 1.2]] },
  { t: "10:05", s: [["000660", "SK하이닉스", -1.31, 12123.8, 1.2], ["005930", "삼성전자", -0.22, 11231.9], ["032190", "다우데이타", 15.16, 232.3], ["00120", "다비오", 77.4, 847]],
    up: [["046120", "오르비텍", 12.5, 80]], dn: [["008830", "대동기어", -9.1, 40]], view: [["005930", "삼성전자", -0.22, 0]] },
] };

describe("kwFresh 키움 자료 새것인지", () => {
  test("3분 안쪽이면 마지막 스냅샷", () => assert.equal(kwFresh(KW, "2026-12-18", "10:08").t, "10:05"));
  test("4분 묵으면 null(한투 예비)", () => assert.equal(kwFresh(KW, "2026-12-18", "10:09"), null));
  test("다른 날이면 null", () => assert.equal(kwFresh(KW, "2026-12-19", "10:05"), null));
  test("없는 파일이면 null", () => assert.equal(kwFresh(null, "2026-12-18", "10:05"), null));
  test("키움이 1분 앞서 있어도 씀(수집 초 차이)", () => assert.equal(kwFresh(KW, "2026-12-18", "10:04").t, "10:05"));
});

describe("kwAlign 키움 값으로 덮기", () => {
  const ks = KW.snaps[1];
  test("대금·등락률 모두 키움 값(한투가 커도 키움)", () => {
    const s = [["000660", "SK하이닉스", -1.55, 3806.9, 0.5], ["005930", "삼성전자", -0.28, 99999]];
    const r = kwAlign([s], ks, { rate: true });
    assert.deepEqual(s[0].slice(0, 4), ["000660", "SK하이닉스", -1.31, 12123.8]);
    assert.equal(s[1][3], 11231.9);
    assert.equal(r.n, 2); assert.equal(r.bad, 2);
  });
  test("rate:false(15:30 KRX 마감 줄)면 등락률은 한투 그대로, 대금만 키움", () => {
    const s = [["000660", "SK하이닉스", -0.49, 100]];
    kwAlign([s], ks, { rate: false });
    assert.equal(s[0][2], -0.49); assert.equal(s[0][3], 12123.8);
  });
  test("키움 등락률 순위(up)에만 있는 종목은 등락률만 키움, 대금은 한투(키움 up 대금은 추정값)", () => {
    const up = [["046120", "오르비텍", 11.9, 95.5]];
    kwAlign([up], ks, { rate: true });
    assert.deepEqual(up[0], ["046120", "오르비텍", 12.5, 95.5]);
  });
  test("키움에 없는 종목은 손대지 않음", () => {
    const up2 = [["493280", "아이엠바이오로직스", 9.17, 32.3]];
    kwAlign([up2], ks, { rate: true });
    assert.deepEqual(up2[0], ["493280", "아이엠바이오로직스", 9.17, 32.3]);
  });
  test("고가%가 키움 등락률보다 낮으면 등락률까지 올림", () => {
    const s = [["032190", "다우데이타", 14, 200, 14.5]];
    kwAlign([s], ks, { rate: true });
    assert.equal(s[0][4], 15.16);
  });
  test("코드가 어긋나도 이름이 같으면 같은 종목(옛 키움 00120 = 0012G0 다비오)", () => {
    const s = [["0012G0", "다비오", 74.3, 870.4]];
    const r = kwAlign([s], ks, { rate: true });
    assert.equal(s[0][3], 847); assert.equal(s[0][0], "0012G0");
    assert.ok(!r.missing.some((x) => x[1] === "다비오"));
  });
  test("키움 대금 상위인데 한투 줄에 없으면 missing 으로 돌려줌(에스피지·효성중공업 빠지던 것)", () => {
    const s = [["000660", "SK하이닉스", -1.5, 3000]];
    const r = kwAlign([s], ks, { rate: true });
    assert.deepEqual(r.missing.map((x) => x[1]).sort(), ["다비오", "다우데이타", "삼성전자"].sort());
  });
  test("vamt([코드, 대금])도 키움 값", () => {
    const vamt = [["005930", 5000], ["111111", 10]];
    const r = kwAlign([[]], ks, { rate: true, vamt });
    assert.deepEqual(vamt, [["005930", 11231.9], ["111111", 10]]);
    assert.ok(r.codes.has("005930"));
  });
  test("여러 줄에 같은 종목이 있으면 전부 같은 값(두 대금 달라 보이던 것)", () => {
    const s = [["005930", "삼성전자", -0.3, 3000]], view = [["005930", "삼성전자", -0.25, 3100]];
    kwAlign([s, view], ks, { rate: true });
    assert.equal(s[0][3], view[0][3]); assert.equal(s[0][2], view[0][2]);
  });
  test("한투에 고가가 없던 종목도 키움 고가를 붙임(12-07 에스피지 1,500억+15% 빠지던 것)", () => {
    const ks2 = { t: "11:55", s: [["058610", "에스피지", 8.42, 1843.3, 16.16]] };
    const s = [["058610", "에스피지", 8.53, 640.6]];
    kwAlign([s], ks2, { rate: true });
    assert.deepEqual(s[0], ["058610", "에스피지", 8.42, 1843.3, 16.16]);
  });
  test("rate:false면 고가도 한투 KRX 값 그대로", () => {
    const ks2 = { t: "15:35", s: [["058610", "에스피지", 9, 2000, 18]] };
    const s = [["058610", "에스피지", 8.53, 1900, 16]];
    kwAlign([s], ks2, { rate: false });
    assert.deepEqual(s[0], ["058610", "에스피지", 8.53, 2000, 16]);
  });
  test("한투 등락률 줄(up)에만 있고 대금 순위(s)엔 없는 키움 대금 상위도 missing(종목압축은 s만 봄)", () => {
    const s = [["000660", "SK하이닉스", -1.5, 3000]], up = [["032190", "다우데이타", 15, 200]];
    const r = kwAlign([s, up], ks, { rate: true });
    assert.ok(r.missing.some((x) => x[1] === "다우데이타"));
    assert.equal(up[0][3], 232.3); // up 줄 값도 키움으로
  });
});

describe("afterAmt 장후 통합 대금(NXT 두 번 더하지 않기)", () => {
  test("지금 KRX + 지금 NXT", () => assert.equal(afterAmt({ last: 535, krx: 130, nxt: 458, base: 406 }), 588));
  test("KRX를 못 받으면 마감 통합 대금에 NXT 늘어난 만큼만", () => assert.equal(afterAmt({ last: 535, nxt: 458, base: 406 }), 587));
  test("NXT에 없는 종목은 KRX 그대로", () => assert.equal(afterAmt({ last: 437.6, krx: 437.6 }), 437.6));
  test("둘 다 못 받아도 마감 대금보다 줄지 않음", () => { assert.equal(afterAmt({ last: 535 }), 535); assert.equal(afterAmt({ last: 535, krx: 130 }), 535); });
  test("장중 목록에 없던 종목", () => assert.equal(afterAmt({ krx: 200, nxt: 80 }), 280));
});

describe("장전 예상체결 물어볼 종목 (12-29 사용자 \"아주ib투자는 왜 안나와있지\")", () => {
  const v = (t, ...rows) => ({ t, view: rows.map(([c, r]) => [c, c, r, 0]) });
  test("막 순위에 들어온 0% 종목 포함, 등락률 있는 종목은 뺌", () => {
    assert.deepEqual(expNeed([v("08:54", ["A", 0], ["B", 1.2]), v("08:55", ["A", 0], ["B", 1.2], ["NEW", 0])], [["H", "H", null, 0], ["A", "A", null, 0], ["B", "B", null, 0]]), ["A", "NEW", "H"]);
  });
  test("5분 안에 순위에서 잠깐 빠진 종목도 뒤에 이어 물어봄, 그보다 오래된 건 뺌", () => {
    const S = ["08:50", "08:51", "08:52", "08:53", "08:54"].map((t) => v(t, ["A", 0]));
    assert.deepEqual(expNeed([v("08:49", ["OLD", 0]), v("08:50", ["GONE", 0]), ...S.slice(1)], []), ["A", "GONE"]);
  });
  test("많으면 지금 순위 먼저 max개, 자료가 없어도 안 깨짐", () => {
    assert.deepEqual(expNeed([v("08:54", ["X", 0]), v("08:55", ["A", 0], ["B", 0])], [], 2), ["A", "B"]);
    assert.deepEqual(expNeed(null, null), []);
  });
  test("수집 순서: 08:55~08:59에도 조회순위(vsnap)를 받음", () => {
    const y = read(".github/workflows/kis.yml");
    for (const t of ["0859", "0900"]) assert.match(y, new RegExp(`-lt ${t} \\]; then kis vsnap`));
  });
});
