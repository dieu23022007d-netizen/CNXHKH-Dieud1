-- Per-game global leaderboards. Run this file in Supabase SQL Editor.
create table if not exists public.game_records (
  participant_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  best_value integer not null check (best_value >= 0),
  updated_at timestamptz not null default now(),
  primary key (participant_id, game_key)
);

alter table public.game_records drop constraint if exists game_records_game_key_check;
alter table public.game_records add constraint game_records_game_key_check
  check (game_key in ('2048','memory','snake','reaction','football','casino'));

alter table public.game_records enable row level security;
revoke all on public.game_records from anon, authenticated;

create or replace function public.submit_game_record(p_game text, p_value integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_changed integer;
  v_best integer;
begin
  if v_user is null then raise exception 'Chưa nhận diện được người chơi.'; end if;
  if p_game not in ('2048','memory','snake','reaction','football','casino') then raise exception 'Trò chơi không hợp lệ.'; end if;
  if p_value is null then raise exception 'Kỷ lục không hợp lệ.'; end if;
  if p_game = '2048' and (p_value < 0 or p_value > 2000000) then raise exception 'Điểm 2048 không hợp lệ.'; end if;
  if p_game = 'snake' and (p_value < 0 or p_value > 10000) then raise exception 'Điểm rắn săn mồi không hợp lệ.'; end if;
  if p_game = 'memory' and (p_value < 8 or p_value > 500) then raise exception 'Số lượt lật thẻ không hợp lệ.'; end if;
  if p_game = 'reaction' and (p_value < 100 or p_value > 5000) then raise exception 'Thời gian phản xạ không hợp lệ.'; end if;\n  if p_game = 'football' and (p_value < 0 or p_value > 100) then raise exception 'Số bàn thắng không hợp lệ.'; end if;\n  if p_game = 'casino' and (p_value < 0 or p_value > 100000000) then raise exception 'Số xu ảo không hợp lệ.'; end if;

  insert into public.game_records(participant_id, game_key, best_value)
  values(v_user, p_game, p_value)
  on conflict (participant_id, game_key) do update
    set best_value = excluded.best_value, updated_at = now()
    where (p_game in ('2048','snake','football','casino') and excluded.best_value > game_records.best_value)
       or (p_game in ('memory','reaction') and excluded.best_value < game_records.best_value);
  get diagnostics v_changed = row_count;

  select best_value into v_best from public.game_records
  where participant_id = v_user and game_key = p_game;
  return jsonb_build_object('is_record', v_changed = 1, 'best_value', v_best);
end;
$$;

create or replace function public.get_game_leaderboard(p_game text)
returns table(nickname text, best_value integer, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_game not in ('2048','memory','snake','reaction','football','casino') then raise exception 'Trò chơi không hợp lệ.'; end if;
  return query
    select p.nickname, r.best_value, r.updated_at
    from public.game_records r
    join public.profiles p on p.id = r.participant_id
    where r.game_key = p_game
      and lower(p.nickname) not like '%trang%'
    order by
      case when p_game in ('2048','snake','football','casino') then -r.best_value else r.best_value end asc,
      r.updated_at asc
    limit 10;
end;
$$;

revoke all on function public.submit_game_record(text, integer) from public;
revoke all on function public.get_game_leaderboard(text) from public;
grant execute on function public.submit_game_record(text, integer) to authenticated;
grant execute on function public.get_game_leaderboard(text) to authenticated;
