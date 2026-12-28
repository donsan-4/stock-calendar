// 미분류 종목 자동 테마(tools/autotheme.mjs pickTheme): 이름만 같은 외국 회사 기사로 분류하지 않음 (12-28 사용자 "제논 보안이냐")
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickTheme } from "../tools/autotheme.mjs";
const it = (title) => ({ title, desc: "", link: "" });

test("해외 특징주 제목은 근거로 안 씀", () => {
  for (const h of ["[미국 특징주]", "[美 특징주]", "美증시 특징주,"]) assert.equal(pickTheme("제논", [it(`${h} 제논, 우울증 신약 3상 충족...25% 급등`)]), null);
});
test("국내 특징주는 그대로 분류", () => {
  assert.equal(pickTheme("제논", [it("[특징주] 제논, 생성형 AI 기대에 급등")]).th, "AI·소프트웨어");
  assert.equal(pickTheme("이에스티", [it("[특징주] 이에스티, 美 반도체주 랠리 속 강세")]).th, "반도체");
});
