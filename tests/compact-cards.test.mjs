// 주도테마 카드 컴팩트 배치(radar-live.js compact) — 12-24 사용자 "칸은 최대한 컴팩트하게"
import { test } from "node:test";
import assert from "node:assert/strict";
import { read, extract } from "./_helpers.mjs";

const compact = new Function(`${extract(read("radar-live.js"), "compact")}; return compact;`)();
const c = (name, n) => ({ name, stocks: Array.from({ length: n }, (_, i) => ({ name: name + i })) });
const show = (L) => compact(L).map((t) => t.name + (t.one ? "/한줄" : "") + (t.wide ? "/넓게" : ""));

test("한 종목 테마는 한 줄로 아래에, 홀수면 마지막 카드를 넓게", () => assert.deepEqual(show([c("원전", 3), c("폴더블폰", 1), c("로봇", 3), c("반도체 대형주", 3), c("게임", 1)]), ["원전", "로봇", "반도체 대형주/넓게", "폴더블폰/한줄", "게임/한줄"]));
test("짝수면 두 칸 그대로", () => assert.deepEqual(show([c("원전", 3), c("로봇", 2)]), ["원전", "로봇"]));
test("1위 카드는 한 종목이어도 맨 위 카드로", () => assert.deepEqual(show([c("창투사", 1), c("로봇", 2)]), ["창투사", "로봇"]));
