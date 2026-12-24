-- Cada evento puede decir con cuántos minutos de anticipación avisa (-1: no avisar).
-- Solo cambia la regla que revisa los eventos nuevos; no toca lo que ya está guardado.
create or replace function doc_ok(kind text, d jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case kind
    when 'event' then public.shape_ok(d, '{"title":"string","allDay":"boolean","start":"string","end":"string","emoji":"string?","category":"string?","location":"string?","notes":"string?","repeat":"object?","skip":"array?","remind":"number?"}')
      and public.time_ok(d ->> 'start') and public.time_ok(d ->> 'end') and (d ->> 'end') collate "C" >= (d ->> 'start') collate "C"
      and length(d ->> 'title') <= 1000 and public.repeat_ok(d -> 'repeat') and public.days_ok(d -> 'skip')
      and coalesce(d ->> 'remind' ~ '^(-1|\d{1,5})$', true)
    when 'task' then public.shape_ok(d, '{"title":"string","done":"boolean","week":"string","order":"number","minutes":"number","date":"string?","start":"number?","emoji":"string?","category":"string?","repeat":"object?","skip":"array?","doneOn":"array?"}')
      and public.title_ok(d ->> 'title') and public.day_ok(d ->> 'week') and coalesce(public.day_ok(d ->> 'date'), true)
      and (d ->> 'minutes')::numeric between 5 and 1440 and coalesce((d ->> 'start')::numeric between 0 and 1439, true)
      and (not d ? 'repeat' or d ? 'date') and public.repeat_ok(d -> 'repeat') and public.days_ok(d -> 'skip') and public.days_ok(d -> 'doneOn')
    when 'category' then public.shape_ok(d, '{"name":"string","color":"string","order":"number"}') and public.title_ok(d ->> 'name')
    when 'habit' then public.shape_ok(d, '{"name":"string","emoji":"string","color":"string","days":"array","order":"number"}')
      and public.title_ok(d ->> 'name') and public.weekdays_ok(d -> 'days')
    when 'habitlog' then public.shape_ok(d, '{"habit":"string","date":"string"}') and public.day_ok(d ->> 'date')
    when 'mood' then public.shape_ok(d, '{"date":"string","value":"number","note":"string?"}') and public.day_ok(d ->> 'date') and d ->> 'value' ~ '^[1-5]$'
    when 'special' then public.shape_ok(d, '{"title":"string","emoji":"string","date":"string","yearly":"boolean"}') and public.title_ok(d ->> 'title') and public.day_ok(d ->> 'date')
    when 'note' then public.shape_ok(d, '{"text":"string","emoji":"string","date":"string"}') and public.title_ok(d ->> 'text') and public.day_ok(d ->> 'date')
    when 'pad' then public.shape_ok(d, '{"title":"string","text":"string","edited":"number"}') and length(d ->> 'title') <= 1000
    when 'settings' then jsonb_typeof(d) = 'object' and octet_length(d::text) <= 4000
  end, false)
$$;
