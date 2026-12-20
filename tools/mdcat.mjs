// 시세 원자료(movers-data) 파일 하나를 표준 출력으로 (워크플로 셸용, 12-20)
//   node tools/mdcat.mjs intraday/kis-tail.json > /tmp/kis-tail.json   — 없으면 종료 코드 1
//   기준 보관처(md-config primary) → 다른 쪽. 토큰: GH_TOKEN(공개)·DATA_TOKEN(비공개)
import { mdText } from "./md.mjs";
const s = await mdText(process.argv[2], "donsan-mdcat");
if (s == null) process.exit(1);
process.stdout.write(s);
