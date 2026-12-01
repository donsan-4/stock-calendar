-- ============================================================
-- 돈산 국장 캘린더 · "했제?" 익명 게시판 (Supabase)
--
-- 붙여넣는 법: Supabase 대시보드 → 왼쪽 SQL Editor → New query
--   → 이 파일 전체를 붙여넣고 Run. (여러 번 실행해도 안전합니다)
--
-- 구조
--  · 손님(anon 키)은 테이블을 직접 못 읽고 못 씁니다 (RLS + 권한 회수).
--  · 아래 함수(RPC) 5개로만 읽기·쓰기·수정·삭제·신고가 됩니다.
--  · 비밀번호는 bcrypt로 바꿔서 저장, IP는 소금 친 해시로만 저장합니다.
--  · 금칙어·링크·전화번호·도배 제한은 서버에서 검사합니다(화면 검사는 보조).
--  · 신고 3건이면 자동으로 숨김. 관리자는 대시보드 Table Editor에서 처리.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ── 테이블 ───────────────────────────────────────────────
create table if not exists public.board_posts (
  id          bigint generated always as identity primary key,
  day         date,                                   -- 장전뉴스 날짜(YYYY-MM-DD). 없으면 전체 게시판
  nickname    text not null,
  body        text not null,
  pw_hash     text not null,                          -- bcrypt
  ip_hash     text,                                   -- IP 해시(원본 IP는 저장 안 함)
  client_id   text,                                   -- 브라우저별 임의 ID
  reports     int  not null default 0,
  hidden      boolean not null default false,         -- true면 사이트에 안 보임
  created_at  timestamptz not null default now(),
  edited_at   timestamptz
);
create index if not exists board_posts_day_idx on public.board_posts (day, id desc) where not hidden;
create index if not exists board_posts_ip_idx  on public.board_posts (ip_hash, created_at desc);
create index if not exists board_posts_cl_idx  on public.board_posts (client_id, created_at desc);

create table if not exists public.board_reports (
  post_id     bigint not null references public.board_posts(id) on delete cascade,
  reporter    text   not null,
  created_at  timestamptz not null default now(),
  primary key (post_id, reporter)
);

-- 비밀번호 틀린 기록(무차별 대입 막기)
create table if not exists public.board_pw_fails (
  who         text not null,
  created_at  timestamptz not null default now()
);
create index if not exists board_pw_fails_idx on public.board_pw_fails (who, created_at desc);

-- 금칙어: 대시보드 Table Editor에서 바로 추가·삭제할 수 있어요.
-- 띄어쓰기·기호를 뺀 소문자 글자로 비교합니다 (예: "리 딩 방" 도 걸림)
create table if not exists public.board_banned_words (
  word        text primary key,
  note        text
);
insert into public.board_banned_words (word, note) values
  ('리딩방','홍보'),('리딩해','홍보'),('리딩팀','홍보'),('vip방','홍보'),('유료방','홍보'),('주식방','홍보'),
  ('단톡방','홍보'),('무료방','홍보'),('무료체험','홍보'),('무료추천','홍보'),('종목추천해','홍보'),('추천종목드','홍보'),
  ('급등주추천','홍보'),('수익보장','홍보'),('수익률보장','홍보'),('원금보장','홍보'),('손실보장','홍보'),('고수익보장','홍보'),
  ('수익인증','홍보'),('적중률','홍보'),('문의주세요','홍보'),('연락주세요','홍보'),('쪽지주세요','홍보'),('dm주세요','홍보'),
  ('오픈채팅','외부연락'),('오픈톡','외부연락'),('오픈카톡','외부연락'),('오카방','외부연락'),('카톡','외부연락'),('카카오톡','외부연락'),
  ('텔레그램','외부연락'),('telegram','외부연락'),('텔레방','외부연락'),('밴드초대','외부연락'),('라인아이디','외부연락'),
  ('유사투자자문','홍보'),('투자자문','홍보'),('입금','사기'),('선입금','사기'),('코인리딩','홍보')
on conflict (word) do nothing;

-- 내부 설정(IP 해시용 소금). 밖에서 못 읽습니다.
create table if not exists public.board_secret (
  id    int primary key default 1 check (id = 1),
  salt  text not null
);
insert into public.board_secret (id, salt)
  values (1, encode(extensions.gen_random_bytes(18), 'base64'))
  on conflict (id) do nothing;

-- ── 잠그기: 손님은 테이블에 직접 접근 불가 ──────────────────
alter table public.board_posts        enable row level security;
alter table public.board_reports      enable row level security;
alter table public.board_pw_fails     enable row level security;
alter table public.board_banned_words enable row level security;
alter table public.board_secret       enable row level security;
revoke all on public.board_posts, public.board_reports, public.board_pw_fails,
              public.board_banned_words, public.board_secret from anon, authenticated;

-- ── 내부 도우미 함수 ─────────────────────────────────────
-- 요청한 사람의 IP 해시 (Supabase가 넘겨주는 헤더에서)
create or replace function public._board_who()
returns text language plpgsql stable security definer
set search_path = public, extensions as $$
declare h json; ip text; s text;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then h := null; end;
  ip := coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), h->>'x-real-ip');
  ip := nullif(trim(ip), '');
  if ip is null then return null; end if;
  select salt into s from board_secret where id = 1;
  return encode(extensions.digest(ip || s, 'sha256'), 'hex');
end $$;

-- 글 검사: 문제가 있으면 한국어 오류 메시지로 거절
create or replace function public._board_check(p_nick text, p_body text)
returns void language plpgsql stable security definer
set search_path = public, extensions as $$
declare norm text; nnorm text; w text; links int;
begin
  if p_nick is null or char_length(trim(p_nick)) < 1 or char_length(trim(p_nick)) > 12 then
    raise exception '닉네임은 1~12자로 적어 주세요' using errcode = 'P0001';
  end if;
  if p_body is null or char_length(trim(p_body)) < 2 or char_length(p_body) > 500 then
    raise exception '내용은 2~500자로 적어 주세요' using errcode = 'P0001';
  end if;
  if (select count(*) from regexp_matches(p_body, E'\n', 'g')) > 15 then
    raise exception '줄바꿈이 너무 많아요' using errcode = 'P0001';
  end if;

  nnorm := lower(regexp_replace(p_nick, '[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g'));
  if nnorm ~ '(관리자|운영자|운영진|돈산|admin|donsan)' then
    raise exception '쓸 수 없는 닉네임이에요' using errcode = 'P0001';
  end if;

  norm := lower(regexp_replace(p_nick || p_body, '[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g'));
  for w in select lower(regexp_replace(word, '[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g')) from board_banned_words loop
    if w <> '' and position(w in norm) > 0 then
      raise exception '투자 권유·종목 추천·홍보·외부 연락처 글은 올릴 수 없어요' using errcode = 'P0001';
    end if;
  end loop;

  -- 외부 연락 링크·전화번호
  if p_body ~* '(open\.kakao|pf\.kakao|kakao\.com|t\.me/|telegram\.|band\.us|naver\.me/[a-z0-9]+.*open|bit\.ly|tinyurl|discord\.(gg|com)|line\.me)'
     or p_body ~ '01[016789][\s\.\-]*[0-9]{3,4}[\s\.\-]*[0-9]{4}'
     or p_body ~ '공\s*일\s*공' then
    raise exception '외부 연락처·초대 링크는 올릴 수 없어요' using errcode = 'P0001';
  end if;
  select count(*) into links from regexp_matches(p_body, '(https?://|www\.)', 'gi');
  if links > 1 then
    raise exception '링크는 1개까지만 올릴 수 있어요' using errcode = 'P0001';
  end if;
  if p_body ~ '(.)\1{11,}' then
    raise exception '같은 글자를 너무 많이 반복했어요' using errcode = 'P0001';
  end if;
end $$;

-- ── 손님용 함수(RPC) ─────────────────────────────────────
-- 1) 글 목록: 날짜별(p_day), 최신순, p_before보다 오래된 글을 p_limit개
create or replace function public.board_list(p_day date default null, p_limit int default 30, p_before bigint default null)
returns table (id bigint, day date, nickname text, body text, created_at timestamptz, edited boolean)
language sql stable security definer
set search_path = public as $$
  select p.id, p.day, p.nickname, p.body, p.created_at, p.edited_at is not null
  from board_posts p
  where not p.hidden
    and (p_day is null or p.day = p_day)
    and (p_before is null or p.id < p_before)
  order by p.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

-- 2) 글쓰기
create or replace function public.board_create(p_day date, p_nickname text, p_password text, p_body text, p_client text default null)
returns bigint language plpgsql volatile security definer
set search_path = public, extensions as $$
declare v_who text := _board_who(); cl text := left(coalesce(p_client, ''), 64); new_id bigint; n int;
begin
  perform _board_check(p_nickname, p_body);
  if p_password is null or char_length(p_password) < 4 or char_length(p_password) > 30 then
    raise exception '비밀번호는 4자 이상 적어 주세요' using errcode = 'P0001';
  end if;
  if p_day is not null and (p_day < current_date - 400 or p_day > current_date + 14) then
    raise exception '날짜가 올바르지 않아요' using errcode = 'P0001';
  end if;

  -- 도배 제한: 같은 IP(없으면 브라우저) 기준 30초 1건 · 1시간 10건 · 하루 30건
  if exists (select 1 from board_posts where ((v_who is not null and ip_hash = v_who) or (cl <> '' and client_id = cl))
             and created_at > now() - interval '30 seconds') then
    raise exception '조금 뒤에 다시 써 주세요 (30초에 1건)' using errcode = 'P0001';
  end if;
  select count(*) into n from board_posts where ((v_who is not null and ip_hash = v_who) or (cl <> '' and client_id = cl))
    and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception '1시간에 10건까지 쓸 수 있어요' using errcode = 'P0001'; end if;
  select count(*) into n from board_posts where ((v_who is not null and ip_hash = v_who) or (cl <> '' and client_id = cl))
    and created_at > now() - interval '1 day';
  if n >= 30 then raise exception '하루에 30건까지 쓸 수 있어요' using errcode = 'P0001'; end if;
  -- 같은 내용 반복 금지(전체 기준 10분)
  if exists (select 1 from board_posts where body = p_body and created_at > now() - interval '10 minutes') then
    raise exception '같은 내용이 방금 올라왔어요' using errcode = 'P0001';
  end if;
  -- 전체 폭주 차단(봇 공격 대비): 10분에 200건 넘으면 잠시 멈춤
  select count(*) into n from board_posts where created_at > now() - interval '10 minutes';
  if n >= 200 then raise exception '지금 글이 너무 많아요. 잠시 후 다시 시도해 주세요' using errcode = 'P0001'; end if;

  insert into board_posts (day, nickname, body, pw_hash, ip_hash, client_id)
  values (p_day, trim(p_nickname), trim(p_body), extensions.crypt(p_password, extensions.gen_salt('bf', 8)), v_who, nullif(cl, ''))
  returning board_posts.id into new_id;
  return new_id;
end $$;

-- 비밀번호 확인(틀리면 기록, 10분에 10번 넘게 틀리면 잠금)
create or replace function public._board_pw_ok(p_id bigint, p_password text, p_client text)
returns boolean language plpgsql volatile security definer
set search_path = public, extensions as $$
declare v_who text := coalesce(_board_who(), 'c:' || left(coalesce(p_client, ''), 64)); h text; n int;
begin
  delete from board_pw_fails where created_at < now() - interval '1 day';
  select count(*) into n from board_pw_fails where board_pw_fails.who = v_who and created_at > now() - interval '10 minutes';
  if n >= 10 then raise exception '비밀번호를 너무 많이 틀렸어요. 10분 뒤에 다시 해 주세요' using errcode = 'P0001'; end if;
  select pw_hash into h from board_posts where id = p_id and not hidden;
  if h is null then raise exception '글을 찾을 수 없어요' using errcode = 'P0001'; end if;
  if extensions.crypt(coalesce(p_password, ''), h) = h then return true; end if;
  insert into board_pw_fails (who) values (v_who);
  return false;
end $$;

-- 3) 내 글 수정(비밀번호)
create or replace function public.board_update(p_id bigint, p_password text, p_body text, p_client text default null)
returns boolean language plpgsql volatile security definer
set search_path = public, extensions as $$
declare nick text;
begin
  select nickname into nick from board_posts where id = p_id;
  perform _board_check(coalesce(nick, '익명'), p_body);
  if not _board_pw_ok(p_id, p_password, p_client) then return false; end if;
  update board_posts set body = trim(p_body), edited_at = now() where id = p_id;
  return true;
end $$;

-- 4) 내 글 삭제(비밀번호)
create or replace function public.board_delete(p_id bigint, p_password text, p_client text default null)
returns boolean language plpgsql volatile security definer
set search_path = public, extensions as $$
begin
  if not _board_pw_ok(p_id, p_password, p_client) then return false; end if;
  delete from board_posts where id = p_id;
  return true;
end $$;

-- 5) 신고: 서로 다른 사람 3명이 신고하면 자동 숨김
create or replace function public.board_report(p_id bigint, p_client text default null)
returns boolean language plpgsql volatile security definer
set search_path = public, extensions as $$
declare v_who text := coalesce(_board_who(), 'c:' || left(coalesce(p_client, ''), 64)); n int;
begin
  if not exists (select 1 from board_posts where id = p_id) then return false; end if;
  select count(*) into n from board_reports where reporter = v_who and created_at > now() - interval '1 hour';
  if n >= 20 then raise exception '신고는 1시간에 20건까지예요' using errcode = 'P0001'; end if;
  insert into board_reports (post_id, reporter) values (p_id, v_who) on conflict do nothing;
  update board_posts set reports = (select count(*) from board_reports where post_id = p_id),
                         hidden  = hidden or (select count(*) from board_reports where post_id = p_id) >= 3
   where id = p_id;
  return true;
end $$;

-- ── 함수 실행 권한: 공개 함수 5개만 손님에게 ───────────────────
revoke all on function public._board_who() from public, anon, authenticated;
revoke all on function public._board_check(text, text) from public, anon, authenticated;
revoke all on function public._board_pw_ok(bigint, text, text) from public, anon, authenticated;
revoke all on function public.board_list(date, int, bigint) from public;
revoke all on function public.board_create(date, text, text, text, text) from public;
revoke all on function public.board_update(bigint, text, text, text) from public;
revoke all on function public.board_delete(bigint, text, text) from public;
revoke all on function public.board_report(bigint, text) from public;
grant execute on function public.board_list(date, int, bigint)               to anon, authenticated;
grant execute on function public.board_create(date, text, text, text, text)  to anon, authenticated;
grant execute on function public.board_update(bigint, text, text, text)      to anon, authenticated;
grant execute on function public.board_delete(bigint, text, text)            to anon, authenticated;
grant execute on function public.board_report(bigint, text)                  to anon, authenticated;

-- 함수 목록을 API에 바로 반영
notify pgrst, 'reload schema';
