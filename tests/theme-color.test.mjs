// 실시간 주도테마 카드 색(radar-live.js setTC) — 12-24 사용자 "색깔이 없어서 눈에 안띈다"
import { test } from "node:test";
import assert from "node:assert/strict";
import { read, extract } from "./_helpers.mjs";

const src = read("radar-live.js");
const colors = (lead, shown, vr) => new Function("window", "lead", "SHOWN", `let TC; ${["COLORS", "thKey", "setTC"].map((n) => extract(src, n)).join("\n")}\n setTC(lead); return Object.fromEntries([...TC].map(([n, k]) => [n, COLORS[k]]));`)({ VR_TC: vr }, lead, shown);

const VR = ["반도체", "로봇", "원전", "폴더블폰", "인터넷·게임"], CARDS = ["원전", "로봇", "폴더블폰", "인터넷·게임", "반도체 대형주", "광통신"];
test("채운 카드와 반도체 대형주까지 모두 서로 다른 색", () => {
  const c = colors(["원전", "로봇"], CARDS, VR);
  assert.equal(new Set(CARDS.map((n) => c[n])).size, CARDS.length);
  assert.ok(CARDS.every((n) => /^#/.test(c[n])));
});
test("반도체 대형주 = 조회순위 반도체와 같은 색, 반도체 테마 카드가 따로 있으면 그쪽이 먼저", () => {
  const semi = colors(["반도체"], ["반도체"], VR)["반도체"];
  assert.equal(colors(["원전"], CARDS, VR)["반도체 대형주"], semi);
  const both = colors(["반도체"], ["반도체", "반도체 대형주"], VR);
  assert.equal(both["반도체"], semi);
  assert.notEqual(both["반도체 대형주"], semi);
});
test("개별이슈는 테마가 아니라 색을 안 받음", () => assert.equal(colors(["원전"], ["원전", "개별 이슈"], VR)["개별 이슈"], undefined));
test("돈이 많은 테마일수록 진하게, 작은 카드도 13% 이상", () => {
  const tint = new Function(`${extract(src, "tint")}; return tint;`)();
  assert.equal(tint(900, 900), 28);
  assert.equal(tint(2700, 900), 28);
  assert.ok(tint(900, 900) > tint(300, 900) && tint(300, 900) > tint(60, 900) && tint(0, 900) === 13);
});
