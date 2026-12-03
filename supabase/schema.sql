-- CNXHKH multiplayer quiz. Run this whole file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  nickname_key text not null unique,
  total_answered integer not null default 0 check (total_answered >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists public.question_key (
  question_id text primary key,
  chapter integer not null,
  question_number integer not null,
  correct_options text[] not null
);

create table if not exists public.participant_answers (
  id bigint generated always as identity primary key,
  participant_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null references public.question_key(question_id),
  selected_option text not null,
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  unique(participant_id, question_id)
);

alter table public.profiles enable row level security;
alter table public.question_key enable row level security;
alter table public.participant_answers enable row level security;

drop policy if exists "Anyone can read leaderboard" on public.profiles;
create policy "Anyone can read leaderboard" on public.profiles for select to anon, authenticated using (true);

-- Never expose answer keys or individual answer records to clients.
revoke all on public.question_key from anon, authenticated;
revoke all on public.participant_answers from anon, authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;

create or replace function public.register_nickname(p_nickname text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare v_user uuid := auth.uid(); v_name text := trim(regexp_replace(coalesce(p_nickname,''), '\s+', ' ', 'g')); v_profile public.profiles;
begin
  if v_user is null then raise exception 'Phiên tham gia chưa sẵn sàng. Hãy tải lại trang.'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 20 then raise exception 'Biệt danh phải từ 2 đến 20 ký tự.'; end if;
  if v_name !~ '^[[:alnum:]À-ỹ _.-]+$' then raise exception 'Biệt danh có ký tự không được hỗ trợ.'; end if;
  insert into public.profiles(id,nickname,nickname_key)
  values(v_user,v_name,lower(v_name))
  on conflict (id) do update set nickname=excluded.nickname, nickname_key=excluded.nickname_key, last_seen=now()
  returning * into v_profile;
  return v_profile;
exception when unique_violation then
  raise exception 'Biệt danh này đã có người sử dụng. Hãy chọn tên khác nhé.';
end;
$$;

create or replace function public.touch_presence()
returns void language sql security definer set search_path=public
as $$ update public.profiles set last_seen=now() where id=auth.uid(); $$;

create or replace function public.submit_answer(p_question_id text, p_selected_option text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_user uuid := auth.uid(); v_correct text[]; v_is_correct boolean; v_total integer; v_score integer; v_inserted integer; v_previous text;
begin
  if v_user is null then raise exception 'Chưa nhận diện được người chơi.'; end if;
  if p_selected_option not in ('A','B','C','D','E') then raise exception 'Đáp án không hợp lệ.'; end if;
  select correct_options into v_correct from public.question_key where question_id=p_question_id;
  if v_correct is null then raise exception 'Không tìm thấy câu hỏi hoặc đáp án.'; end if;
  v_is_correct := p_selected_option = any(v_correct);
  insert into public.participant_answers(participant_id,question_id,selected_option,is_correct)
  values(v_user,p_question_id,p_selected_option,v_is_correct)
  on conflict (participant_id,question_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    update public.profiles set total_answered=total_answered+1,
      correct_count=correct_count + case when v_is_correct then 1 else 0 end,
      last_seen=now() where id=v_user returning total_answered,correct_count into v_total,v_score;
  else
    select selected_option,is_correct into v_previous,v_is_correct from public.participant_answers where participant_id=v_user and question_id=p_question_id;
    select total_answered,correct_count into v_total,v_score from public.profiles where id=v_user;
  end if;
  return jsonb_build_object('is_correct',v_is_correct,'correct_options',v_correct,'already_answered',v_inserted=0,'previous_option',v_previous,'total_answered',v_total,'correct_count',v_score);
end;
$$;

revoke all on function public.register_nickname(text) from public;
revoke all on function public.touch_presence() from public;
revoke all on function public.submit_answer(text,text) from public;
grant execute on function public.register_nickname(text) to authenticated;
grant execute on function public.touch_presence() to authenticated;
grant execute on function public.submit_answer(text,text) to authenticated;

-- Enable realtime leaderboard updates.
do $$ begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
