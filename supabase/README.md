# "했제?" 익명 게시판 설치·관리

장전뉴스 탭에서 날짜별로 한마디를 남기는 익명 게시판입니다. 로그인 없이 닉네임 + 비밀번호로 쓰고, 비밀번호로 내 글을 수정·삭제합니다.

## 1. 처음 한 번 설치

1. Supabase 대시보드 → 왼쪽 **SQL Editor** → **New query**
2. `supabase/schema.sql` 내용을 전부 붙여넣고 **Run** (여러 번 실행해도 안전)
3. `data/board-config.js` 에 **Project URL** 과 **anon(public) / publishable 키** 를 넣기
   - service_role / secret 키는 절대 넣지 마세요
   - 두 값이 비어 있으면 게시판은 화면에 나오지 않습니다

## 2. 막아 둔 것 (서버에서 검사)

- 손님은 테이블을 직접 못 읽고 못 씀(RLS + 권한 회수). 함수 5개(`board_list/create/update/delete/report`)로만 접근
- 비밀번호는 bcrypt 해시, IP는 소금 친 해시로만 저장(원본 IP 저장 안 함)
- 금칙어(리딩방, 수익보장, 오픈채팅, 카톡, 텔레그램 등): 띄어쓰기·기호를 빼고 비교
- 오픈채팅·텔레그램·밴드 링크, 전화번호, 링크 2개 이상, 같은 글자 12번 이상 반복 거절
- 닉네임에 관리자·운영자·돈산 금지
- 도배: 같은 IP/브라우저 30초 1건 · 1시간 10건 · 하루 30건, 같은 내용 10분 내 반복 금지, 전체 10분 200건 넘으면 잠시 멈춤
- 비밀번호 10분에 10번 틀리면 잠금
- 서로 다른 3명이 신고하면 자동 숨김

## 3. 관리자: 글 숨기기·삭제

Supabase 대시보드 → **Table Editor** → `board_posts`

- **숨기기**: 그 줄의 `hidden` 을 `true` 로 (다시 보이게 하려면 `false`)
- **삭제**: 줄 왼쪽 체크 → **Delete**
- 신고 많은 글 보기: `reports` 칸으로 정렬

SQL Editor로 한 번에 처리할 때:

```sql
-- 신고 들어온 글 보기
select id, day, nickname, body, reports, hidden, created_at from board_posts where reports > 0 order by reports desc;
-- 12번 글 숨기기 / 다시 보이기 / 삭제
update board_posts set hidden = true  where id = 12;
update board_posts set hidden = false where id = 12;
delete from board_posts where id = 12;
-- 같은 사람(IP 해시)이 쓴 글 전부 숨기기
update board_posts set hidden = true where ip_hash = (select ip_hash from board_posts where id = 12);
```

## 4. 금칙어 추가·삭제

Table Editor → `board_banned_words` → **Insert row** 로 `word` 에 단어 추가 (띄어쓰기 없이). 바로 적용됩니다.

## 5. 무료 플랜 참고

- 무료 프로젝트는 **7일 동안 요청이 없으면 일시정지**됩니다. 방문자가 꾸준하면 괜찮고, 멈추면 대시보드에서 Restore 누르면 됩니다
- DB 500MB 무료: 글 한 건이 1KB 안팎이라 수십만 건까지 충분
