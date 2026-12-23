// 장마감 전 종목 종가 묶음(tools/closeall.mjs): 암호화 왕복, 줄 모양, 일봉 → 등락률
import { test } from "node:test";
import assert from "node:assert/strict";
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { closePath, encrypt, fixClose, keepClose, packClose, regRow, rowsFromBars } from "../tools/closeall.mjs";

test("암호화한 글은 개인키로만 원래대로 풀림(원문이 그대로 안 남음)", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const src = JSON.stringify({ rows: [["011330", "유니온머티리얼", 17.75]] });
  const out = encrypt(src, publicKey.export({ type: "spki", format: "pem" }));
  assert.ok(!out.includes("유니온"));
  const j = JSON.parse(out);
  const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(j.k, "base64"));
  const d = createDecipheriv("aes-256-cbc", key, Buffer.from(j.iv, "hex"));
  assert.equal(Buffer.concat([d.update(Buffer.from(j.d, "base64")), d.final()]).toString("utf8"), src);
  assert.doesNotThrow(() => encrypt("x")); // 저장소에 든 공개키로도 됨
});

test("거래 없는 종목은 빼고, 대금이 작은 종목은 남김", () => {
  const p = packClose("2026-12-22", [{ code: "1", name: "작은주", ret: 7.3, high_ret: 8, amt_eok: 12 }, { code: "2", name: "정지주", ret: 0, high_ret: null, amt_eok: 0 }]);
  assert.deepEqual(p.rows, [["1", "작은주", 7.3, 8, 12]]);
  assert.equal(closePath("2026-12-22"), "tgread/close-2026-12-22.enc");
});

test("일봉에서 전일 종가 대비 등락률, 시작일 전은 안 나옴", () => {
  const r = rowsFromBars({ code: "1", name: "가" }, [["20261218", 0, 0, 0, 100, 1], ["20261221", 0, 112, 0, 110, 2], ["20261222", 0, 121, 0, 99, 3]], "20261222");
  assert.deepEqual(r, { 20261222: { code: "1", name: "가", ret: -10, high_ret: 10, amt_eok: 3 } });
});

// 12-23: 장마감 기록을 20시까지 다시 쓰면서 등락률이 시간외 값으로 바뀌던 것
const D = "20261223", bar = (d, h, c, amt = 1) => [d, 0, h, 0, c, amt];
test("정규장 종가로 맞춤: 등락률·고가는 일봉, 대금은 원래 값", () => {
  const r = regRow({ code: "1", name: "두산", close: 110210, ret: 10.21, high_ret: 11, amt_eok: 6200 }, [bar("20261222", 0, 100000), bar(D, 109000, 107710, 5000)], D);
  assert.deepEqual([r.close, r.ret, r.high_ret, r.amt_eok], [107710, 7.71, 9, 6200]);
});
test("상장 첫날은 전일 봉이 없어 원래 줄로 기준가를 되짚음, 그날 봉이 없으면 null", () => {
  const x = { code: "2", name: "새내기", close: 12240, ret: 22.4, amt_eok: 8500 };
  assert.equal(regRow(x, [bar(D, 15000, 12783)], D).ret, 27.83);
  assert.equal(regRow(x, [bar("20261222", 1, 1)], D), null);
});
test("같은 날 두 번째 기록부터: 등락률은 첫 기록, 대금만 새 값", () => {
  const p = { top_rate: [{ code: "1", ret: 7.71, amt_eok: 6000 }], top_amount: [{ code: "2", ret: 1, amt_eok: 7000 }, { code: "1", ret: 7.71, amt_eok: 6000 }] };
  const k = keepClose(p, [{ code: "1", ret: 10.21, amt_eok: 7500 }, { code: "2", ret: 3, amt_eok: 7100 }]);
  assert.deepEqual(k.top_rate, [{ code: "1", ret: 7.71, amt_eok: 7500 }]);
  assert.deepEqual(k.top_amount.map((x) => [x.code, x.ret, x.amt_eok]), [["1", 7.71, 7500], ["2", 1, 7100]]);
});
test("지난 기록 바로잡기: 순위도 정규장 종가로 다시, 빠졌던 종목은 채움", () => {
  const a = { code: "1", name: "가", close: 130, ret: 30, high_ret: 30, amt_eok: 500 };
  const f = fixClose({ date: "2026-12-23", min_amt_eok: 100, top_rate: [a], top_amount: [a] }, [
    { x: { code: "1", name: "가" }, bars: [bar("20261222", 0, 100), bar(D, 130, 110, 400)] },
    { x: { code: "3", name: "다" }, bars: [bar("20261222", 0, 100), bar(D, 125, 120, 300)] },
    { x: { code: "4", name: "소액" }, bars: [bar("20261222", 0, 100), bar(D, 129, 129, 5)] },
  ]);
  assert.deepEqual(f.top_rate.map((x) => [x.name, x.ret, x.amt_eok]), [["다", 20, 300], ["가", 10, 500]]);
  assert.deepEqual(f.top_amount.map((x) => x.ret), [10]);
});
