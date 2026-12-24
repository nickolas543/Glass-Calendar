-- Lo que hay en el calendario: qué forma tiene cada cosa, quién la ve y cómo se sincroniza.

-- `spec` dice el tipo de cada campo; con "?" es opcional. No se aceptan campos desconocidos.
create function shape_ok(d jsonb, spec jsonb) returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_each(d) e where rtrim(spec ->> e.key, '?') is distinct from jsonb_typeof(e.value))
    and not exists (select 1 from jsonb_each_text(spec) x where right(x.value, 1) <> '?' and not d ? x.key)
$$;
create function day_ok(s text) returns boolean language sql immutable set search_path = '' as $$
  select s ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
$$;
create function time_ok(s text) returns boolean language sql immutable set search_path = '' as $$
  select public.day_ok(left(s, 10)) and substr(s, 11) ~ '^T([01]\d|2[0-3]):[0-5]\d$'
$$;
create function title_ok(s text) returns boolean language sql immutable set search_path = '' as $$
  select btrim(s) <> '' and length(s) <= 1000
$$;
create function days_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $$
  select d is null or not exists (select 1 from jsonb_array_elements(d) x where jsonb_typeof(x) <> 'string' or not public.day_ok(x #>> '{}'))
$$;
create function weekdays_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $$
  select d is null or (jsonb_array_length(d) <= 7 and not exists (select 1 from jsonb_array_elements(d) x where x::text !~ '^[0-6]$'))
$$;
create function repeat_ok(r jsonb) returns boolean language sql immutable set search_path = '' as $$
  select r is null or (public.shape_ok(r, '{"freq":"string","interval":"number","days":"array?","until":"string?"}')
    and r ->> 'freq' in ('day', 'week', 'month', 'year') and r ->> 'interval' ~ '^[1-9]\d?$'
    and public.weekdays_ok(r -> 'days') and coalesce(public.day_ok(r ->> 'until'), true))
$$;

create function doc_ok(kind text, d jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case kind
    when 'event' then public.shape_ok(d, '{"title":"string","allDay":"boolean","start":"string","end":"string","emoji":"string?","category":"string?","location":"string?","notes":"string?","repeat":"object?","skip":"array?"}')
      and public.time_ok(d ->> 'start') and public.time_ok(d ->> 'end') and (d ->> 'end') collate "C" >= (d ->> 'start') collate "C"
      and length(d ->> 'title') <= 1000 and public.repeat_ok(d -> 'repeat') and public.days_ok(d -> 'skip')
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

-- Guarda un cambio. Devuelve null si se aplicó, o el motivo por el que no.
create function apply_op(s uuid, op jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); old public.docs;
  k text := op ->> 'kind'; stamp bigint := (op ->> 'at')::bigint; gone boolean := coalesce((op ->> 'deleted')::boolean, false);
  share boolean := coalesce((op ->> 'shared')::boolean, false); d jsonb := op -> 'data'; seen bigint := (op ->> 'visibleAt')::bigint;
begin
  if coalesce(op ->> 'id' !~ '^[A-Za-z0-9_:-]{1,80}$', true) or stamp is null or stamp < 0 then return 'bad'; end if;
  select * into old from public.docs where space_id = s and id = op ->> 'id';
  if found then
    if old.kind is distinct from k then return 'bad'; end if;
    if old.owner <> me and not old.shared then return 'not_yours'; end if;
    -- Solo quien lo creó puede sacarlo del calendario compartido.
    if old.owner <> me and not share and not gone then return 'owner_only'; end if;
    -- Un equipo que estuvo sin internet no pisa un cambio más nuevo hecho en otro.
    if stamp < old.at then return 'stale'; end if;
    -- La libreta la escriben los dos a la vez: quien no tenía delante lo último, primero lo junta con lo suyo.
    if k = 'pad' and not gone and not old.deleted and stamp <> old.at and (op ->> 'was')::bigint is distinct from old.at then return 'stale'; end if;
  elsif gone then return null;
  end if;
  if gone then
    update public.docs set deleted = true, data = '{}', at = stamp, rev = nextval('public.sync_rev') where space_id = s and id = old.id;
    return null;
  end if;
  if octet_length(d::text) > (case k when 'pad' then 60000 else 20000 end) or not public.doc_ok(k, d) then return 'bad'; end if;
  if k = 'note' and seen is null then return 'bad'; end if;
  -- Lo íntimo es siempre privado, aunque un equipo pida compartirlo.
  share := share and k in ('event', 'task', 'category', 'special', 'pad');
  insert into public.docs (space_id, id, kind, owner, shared, ever_shared, data, visible_at, at)
    values (s, op ->> 'id', k, me, share, share, d, case k when 'note' then seen end, stamp)
    on conflict (space_id, id) do update set shared = excluded.shared, ever_shared = docs.ever_shared or excluded.shared, data = excluded.data,
      deleted = false, visible_at = excluded.visible_at, at = excluded.at, rev = nextval('public.sync_rev');
  return null;
end $$;

-- Una sola ida y vuelta: sube lo pendiente y baja lo que cambió desde `since`.
create function sync(ops jsonb, since bigint, known uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); s uuid := public.my_space(); era uuid; top bigint; fresh boolean;
  op jsonb; why text; missed jsonb := '[]'; ids text[] := '{}'; news jsonb; inbox jsonb;
begin
  if s is null then raise exception 'no_space'; end if;
  if jsonb_array_length(ops) > 500 then raise exception 'too_many'; end if;
  if jsonb_array_length(ops) > 0 then
    s := public.lock_my_space();
    for op in select value from jsonb_array_elements(ops) loop
      begin
        why := public.apply_op(s, op);
      -- Un cambio con datos malos no debe detener a los demás.
      exception when data_exception or integrity_constraint_violation then why := 'bad';
      end;
      if why is not null then
        ids := ids || (op ->> 'id');
        missed := missed || jsonb_build_object('id', op ->> 'id', 'why', why);
      end if;
    end loop;
    if jsonb_array_length(missed) < jsonb_array_length(ops) then perform public.announce(s); end if;
  end if;

  select epoch into era from public.spaces where id = s;
  -- El número va antes que los datos: si algo entra en medio, se vuelve a bajar en vez de perderse.
  select coalesce(max(rev), 0) into top from public.docs where space_id = s;
  fresh := since <= 0 or since > top or known is distinct from era;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'kind', x.kind, 'owner', x.owner, 'shared', x.shared, 'at', x.at,
      'visibleAt', x.visible_at, 'deleted', case when x.gone then true end, 'data', case when not x.gone then x.data end))), '[]') into news
    -- Dejó de compartirse: para la otra persona es como si se hubiera borrado.
    from (select d.*, d.deleted or (d.owner <> me and not d.shared) as gone from public.docs d where d.space_id = s) x
    where (fresh or x.rev > since or x.id = any (ids)) and (x.owner = me or x.ever_shared or x.id = any (ids))
      and (not fresh or not x.gone or x.id = any (ids));
  -- Notitas de la otra persona cuyo día ya llegó. Las futuras ni se mencionan.
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', 'note', 'owner', n.owner, 'shared', true, 'at', n.at, 'visibleAt', n.visible_at, 'data', n.data) order by n.visible_at desc), '[]') into inbox
    from (select * from public.docs d where d.space_id = s and d.kind = 'note' and not d.deleted and d.owner <> me
      and d.visible_at <= extract(epoch from now()) * 1000 order by d.visible_at desc limit 200) n;
  return jsonb_build_object('space', s, 'epoch', era, 'rev', top, 'reset', fresh, 'docs', news, 'inbox', inbox, 'missed', missed,
    'me', (select jsonb_build_object('id', user_id, 'name', name) from public.members where user_id = me),
    'partner', (select jsonb_build_object('id', user_id, 'name', name) from public.members where space_id = s and user_id <> me));
end $$;

-- Supabase da permisos amplios por defecto en algunos proyectos y ninguno en otros: se dejan escritos.
-- Todo cerrado, y se abren solo las funciones que usa la app.
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function my_space(), open_space(text, text), create_invite(), leave_space(), delete_my_account(),
  get_background(), set_background(text), sync(jsonb, bigint, uuid) to authenticated;
