// 장마감 전 종목 종가 묶음(tools/closeall.mjs): 암호화 왕복, 줄 모양, 일봉 → 등락률
import { test } from "node:test";
import assert from "node:assert/strict";
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { closePath, encrypt, packClose, rowsFromBars } from "../tools/closeall.mjs";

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
