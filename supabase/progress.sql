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


-- Chấm đáp án khi người chơi luyện lại câu đã từng trả lời.
-- Không đọc lựa chọn cũ, không ghi đè lịch sử và không cộng điểm lần nữa.
create or replace function public.check_answer(p_question_id text, p_selected_option text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_correct text[]; v_is_correct boolean;
begin
  if auth.uid() is null then raise exception 'Chưa nhận diện được người chơi.'; end if;
  if p_selected_option not in ('A','B','C','D','E') then raise exception 'Đáp án không hợp lệ.'; end if;
  select correct_options into v_correct
  from public.question_key where question_id = p_question_id;
  if v_correct is null then raise exception 'Không tìm thấy câu hỏi hoặc đáp án.'; end if;
  v_is_correct := p_selected_option = any(v_correct);
  -- Mark the question as mastered after a correct retry; do not change profile points.
  if v_is_correct then
    update public.participant_answers
    set is_correct = true
    where participant_id = auth.uid() and question_id = p_question_id;
  end if;
  return jsonb_build_object(
    'is_correct', v_is_correct,
    'correct_options', v_correct,
    'already_answered', false,
    'previous_option', null
  );
end;
$$;

revoke all on function public.check_answer(text,text) from public;
grant execute on function public.check_answer(text,text) to authenticated;


-- Danh sách câu người chơi đã trả lời sai, có thể lọc theo chương.
-- Run this file (or this function) once in Supabase SQL Editor.
create or replace function public.get_my_wrong_questions(p_chapter integer default null)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(pa.question_id order by q.chapter, q.question_number), '[]'::jsonb)
  from public.participant_answers pa
  join public.question_key q on q.question_id = pa.question_id
  where pa.participant_id = auth.uid()
    and pa.is_correct = false
    and (p_chapter is null or q.chapter = p_chapter);
$$;

revoke all on function public.get_my_wrong_questions(integer) from public;
grant execute on function public.get_my_wrong_questions(integer) to authenticated;
