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

// KRX 정규장 종가로 맞춘 줄. x = { code, name, close, ret, … }, bars = 일봉(오래된 순), d8 = 날짜8
//  12-23 종합점검: 장마감 기록을 20시까지 다시 쓰면서 등락률이 시간외 값으로 바뀜(두산에너빌리티 +7.71% → +10.21%)
//  상장 첫날은 전일 봉이 없어 원래 줄의 종가와 등락률로 기준가를 되짚음. 대금은 원래 줄 값을 그대로 둠
export function regRow(x, bars, d8) {
  const i = bars.findIndex((b) => b[0] === d8);
  if (i < 0) return null;
  const [, , h, , c, amt] = bars[i], base = i > 0 ? bars[i - 1][4] : x.close && x.ret != null ? x.close / (1 + x.ret / 100) : 0;
  if (!base) return null;
  const pct = (v) => +((v / base - 1) * 100).toFixed(2);
  return { ...x, close: c, ret: pct(c), high_ret: pct(h), amt_eok: x.amt_eok ?? amt };
}
const byRet = (a, b) => b.ret - a.ret, byAmt = (a, b) => b.amt_eok - a.amt_eok;
// 같은 날 두 번째부터: 종가·등락률·고가는 첫 기록 그대로, 대금만 새 값
export function keepClose(prev, all) {
  const now = new Map(all.map((x) => [x.code, x]));
  const f = (l) => l.map((x) => ({ ...x, amt_eok: now.get(x.code)?.amt_eok ?? x.amt_eok }));
  return { top_rate: f(prev.top_rate).sort(byRet), top_amount: f(prev.top_amount).sort(byAmt) };
}
// 지난 날짜 장마감 기록 바로잡기. list = [{ x: { code, name, market }, bars }] 전 종목 일봉
export function fixClose(file, list) {
  const d8 = file.date.replace(/-/g, ""), old = new Map([...file.top_amount, ...file.top_rate].map((x) => [x.code, x]));
  const rows = new Map(old);
  for (const { x, bars } of list) { const r = regRow(old.get(x.code) || x, bars, d8); if (r) rows.set(x.code, r); }
  return {
    ...file, reg: "bars",
    top_rate: [...rows.values()].filter((x) => x.amt_eok >= (file.min_amt_eok || 100)).sort(byRet).slice(0, 40),
    top_amount: file.top_amount.map((x) => rows.get(x.code)).sort(byAmt),
  };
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
