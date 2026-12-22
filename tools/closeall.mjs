// 장마감 전 종목 종가 묶음(12-22 사용자: 대금은 작아도 여럿이 같이 오른 테마는 장마감 표에만) → movers-data tgread/close-날짜.enc
//  movers/kis-날짜.json 은 대금 100억↑ 상위 40개뿐이라 희토류·석유화학 같은 소형 테마가 안 보임 → 전 종목 등락률을 따로 남김
//  시세 원자료라 암호화해서 올림(텔방 글과 같은 방식·같은 공개키 tools/tgread/pub.pem). 푸는 건 비공개 폴더의 개인키로만, 화면은 안 씀
import { readFileSync } from "node:fs";
import { constants, createCipheriv, publicEncrypt, randomBytes } from "node:crypto";

const PEM = new URL("./tgread/pub.pem", import.meta.url);
export const closePath = (day) => `tgread/close-${day}.enc`;

// server/kiwoom/src/donsan_tgread.py encrypt() 와 같은 모양: AES-256-CBC 본문 + RSA-OAEP(sha256)로 잠근 키
export function encrypt(text, pem = readFileSync(PEM)) {
  const key = randomBytes(32), iv = randomBytes(16);
  const c = createCipheriv("aes-256-cbc", key, iv);
  const d = Buffer.concat([c.update(text, "utf8"), c.final()]);
  const k = publicEncrypt({ key: pem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  return JSON.stringify({ v: 1, k: k.toString("base64"), iv: iv.toString("hex"), d: d.toString("base64") });
}

// [{ code, name, ret, high_ret, amt_eok }] → 가벼운 줄 [코드, 이름, 등락률, 고가%, KRX 대금(억)]. 거래 없는 종목은 뺌
export function packClose(day, all) {
  return { date: day, note: "[코드, 이름, 등락률%, 고가%, KRX 대금(억)]", rows: all.filter((x) => x.amt_eok > 0 && x.ret != null).map((x) => [x.code, x.name, x.ret, x.high_ret, x.amt_eok]) };
}

// 일봉 [날짜8, 시가, 고가, 저가, 종가, 대금억] 오래된 순 → { 날짜8: 전일 종가 대비 줄 }
export function rowsFromBars(x, bars, from) {
  const out = {};
  for (let i = 1; i < bars.length; i++) {
    const [d, , h, , c, amt] = bars[i], p = bars[i - 1][4];
    if (d >= from && p) out[d] = { code: x.code, name: x.name, ret: +((c / p - 1) * 100).toFixed(2), high_ret: +((h / p - 1) * 100).toFixed(2), amt_eok: amt };
  }
  return out;
}
