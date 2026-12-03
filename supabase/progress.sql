-- Resume progress per chapter for the currently signed-in anonymous/authenticated user.
-- Run once in Supabase SQL Editor after deploying the frontend update.
create or replace function public.get_my_answered_questions(p_chapter integer default null)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(pa.question_id order by q.chapter, q.question_number), '[]'::jsonb)
  from public.participant_answers pa
  join public.question_key q on q.question_id = pa.question_id
  where pa.participant_id = auth.uid()
    and (p_chapter is null or q.chapter = p_chapter);
$$;

revoke all on function public.get_my_answered_questions(integer) from public;
grant execute on function public.get_my_answered_questions(integer) to authenticated;
