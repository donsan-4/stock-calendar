# 1분 시황 자동 (tools/brief)

매일 장전(07:05, 월~토)·장후(15:55, 월~금) 1분 시황 카드뉴스 + 1분 영상을 만들고, 사장님이 텔레그램에서 "ㅇㅋ" 하면 사이트·텔방에 올립니다.
돌리는 곳: `.github/workflows/brief.yml` (이어달리기, 1분마다 `run.mjs`).

| 파일 | 하는 일 |
|---|---|
| `write.mjs` | 자료(market.json·거래대금·주도테마·당일뉴스·텔방 뉴스·일정)를 모아 Claude(claude-opus-5-5, 웹 검색)가 대본 JSON을 씀. `--revise`로 고칠 점 반영 |
| `render.mjs` | 대본 JSON → 카드 `01.webp~`, `video.mp4`(864×1080), `poster.webp`, `meta.json` |
| `run.mjs` | 언제 만들지·텔레 답장 처리·공개(brief-data 브랜치 `content.json` + jsDelivr 커밋 주소)·채널 알림 |
| `style.md` | 시황 작성 규칙(돈의 양·방향·심리, 장전 EWY·야간선물, "제 기준", 단정 금지) |
| `samples/` | 사장님 글 샘플(말투 참고). 마음에 드는 시황 글을 여기 더 넣으면 말투가 더 닮아감 |

## 대본 형식
`examples/2026-12-05.json` 참고. 장면 `kind`: `numbers`(밤사이 숫자, 자동) · 보통 장면 · `end`.
블록: `stats` `vs` `rows` `chips`(+`label`) `flow` `schedule` `tag` `sub` `cap` `quote` `ask` `note` `more`(카드에만).
글 표시: `[[노랑 형광펜]]` `[[-파랑 형광펜]]` `~~빨간 취소선~~` `**굵게**` 줄바꿈 `\n`.

## 손으로 해 보기
```
cd tools/brief && npm install
node write.mjs pre /tmp/s.json --dry            # Claude에 보낼 자료만 보기 (API 키 없이)
node render.mjs examples/2026-12-05.json market.json /tmp/out
```
