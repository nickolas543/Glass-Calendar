-- Cuentas y parejas. Cada persona pertenece a un espacio, y en cada espacio caben dos.
-- Las tablas no se tocan desde la app: solo se llega a ellas por las funciones, que aplican los permisos.

create table spaces (
  id uuid primary key default gen_random_uuid(),
  -- Cambia cuando alguien llega o se va: los equipos descartan su copia y bajan todo otra vez.
  epoch uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  space_id uuid not null references spaces(id) on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 40)
);
create index on members (space_id);

create table invites (
  code text primary key,
  space_id uuid not null unique references spaces(id) on delete cascade,
  expires_at timestamptz not null
);

create sequence sync_rev;
create table docs (
  space_id uuid not null references spaces(id) on delete cascade,
  id text not null,
  kind text not null,
  owner uuid not null references auth.users(id) on delete cascade,
  shared boolean not null,
  -- Si alguna vez se compartió, la otra persona necesita enterarse de que dejó de estarlo.
  ever_shared boolean not null,
  data jsonb not null,
  deleted boolean not null default false,
  visible_at bigint,
  -- `at` la pone el equipo y decide qué cambio gana; `rev` la pone el servidor y decide qué falta bajar.
  at bigint not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (space_id, id)
);
create index on docs (space_id, rev);
create index on docs (owner);

create table backgrounds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  image text not null check (length(image) <= 4000000)
);

alter table spaces enable row level security;
alter table members enable row level security;
alter table invites enable row level security;
alter table docs enable row level security;
alter table backgrounds enable row level security;
revoke all on spaces, members, invites, docs, backgrounds from anon, authenticated;
revoke all on sequence sync_rev from anon, authenticated;

create function my_space() returns uuid language sql stable security definer set search_path = '' as $$
  select space_id from public.members where user_id = auth.uid()
$$;

-- De a uno por espacio: así ningún equipo se salta un cambio que otro todavía está terminando de subir.
create function lock_my_space() returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid := public.my_space();
begin
  if s is null then raise exception 'no_space'; end if;
  perform 1 from public.spaces where id = s for update;
  if not exists (select 1 from public.members where user_id = auth.uid() and space_id = s) then raise exception 'try_again'; end if;
  return s;
end $$;

-- Avisa a los equipos abiertos de que hay algo nuevo. No lleva ningún dato del calendario.
create function announce(s uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('epoch', (select epoch from public.spaces where id = s), 'rev', (select max(rev) from public.docs where space_id = s)),
    'change', 'space:' || s, true);
end $$;

create policy "avisos de mi espacio" on realtime.messages for select to authenticated
  using (realtime.topic() = 'space:' || (select public.my_space()) and extension = 'broadcast');

-- Entra al espacio propio, y lo crea la primera vez. Con un código, entra al de quien invitó y lleva consigo lo suyo.
create function open_space(name text, code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mine uuid; s uuid; c text := lower(regexp_replace(code, '[^a-zA-Z0-9]', '', 'g'));
begin
  if me is null then raise exception 'not_authenticated'; end if;
  -- Si entra a la vez en la PC y en el celular, el segundo espera y recibe el mismo espacio.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 1));
  mine := public.my_space();
  name := coalesce(nullif(btrim(left(btrim(name), 40)), ''), 'Yo');

  if c is null then
    if mine is not null then return; end if;
    insert into public.spaces default values returning id into s;
    insert into public.members values (me, s, name);
    insert into public.docs (space_id, id, kind, owner, shared, ever_shared, data, at)
      select s, 'cat_' || x.id, 'category', me, true, true, jsonb_build_object('name', x.name, 'color', x.color, 'order', x.i), 0
      from (values ('personal', 'Personal', 'sky', 0), ('estudio', 'Estudio', 'lilac', 1), ('trabajo', 'Trabajo', 'teal', 2),
        ('salud', 'Salud', 'sage', 3), ('citas', 'Citas', 'pink', 4), ('casa', 'Casa', 'peach', 5)) x (id, name, color, i);
    return;
  end if;

  select i.space_id into s from public.invites i where i.code = c and i.expires_at > now();
  if s is null then raise exception 'invite_invalid'; end if;
  if s = mine then raise exception 'invite_own'; end if;
  perform 1 from public.spaces where id in (s, mine) order by id for update;
  if not exists (select 1 from public.invites i where i.code = c and i.space_id = s)
    or (select count(*) from public.members where space_id = s) <> 1 then raise exception 'invite_invalid'; end if;
  if mine is null then
    insert into public.members values (me, s, name);
  else
    if (select count(*) from public.members where space_id = mine) > 1 then raise exception 'already_paired'; end if;
    -- Las categorías iniciales se llaman igual en los dos: quedan las de quien invitó.
    insert into public.docs (space_id, id, kind, owner, shared, ever_shared, data, visible_at, at)
      select s, d.id, d.kind, d.owner, d.shared, d.shared, d.data, d.visible_at, d.at from public.docs d
      where d.space_id = mine and not d.deleted on conflict do nothing;
    update public.members set space_id = s where user_id = me;
    delete from public.spaces where id = mine;
  end if;
  delete from public.invites where space_id = s;
  update public.spaces set epoch = gen_random_uuid() where id = s;
  perform public.announce(s);
end $$;

-- Un código nuevo anula el anterior. Vence en 7 días y sirve una sola vez.
create function create_invite() returns text language plpgsql security definer set search_path = '' as $$
declare s uuid := public.lock_my_space(); r bytea := uuid_send(gen_random_uuid()); c text;
begin
  if (select count(*) from public.members where space_id = s) > 1 then raise exception 'space_full'; end if;
  -- 32 símbolos sin los que se confunden (0/o, 1/l). Los bytes 6 y 8 de un uuid no son del todo al azar.
  select string_agg(substr('abcdefghijkmnpqrstuvwxyz23456789', (get_byte(r, i) & 31) + 1, 1), '') into c
    from unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) i;
  insert into public.invites values (c, s, now() + interval '7 days')
    on conflict (space_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return c;
end $$;

create function partner_in(s uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.members where space_id = s and user_id <> auth.uid()
$$;

-- Separar los calendarios: cada quien se queda con lo suyo y con una copia de lo que compartían.
create function leave_space() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s uuid := public.lock_my_space(); other uuid := public.partner_in(s); n uuid;
begin
  if other is null then raise exception 'not_paired'; end if;
  insert into public.spaces default values returning id into n;
  insert into public.docs (space_id, id, kind, owner, shared, ever_shared, data, visible_at, at)
    select n, d.id, d.kind, me, d.shared, d.shared, d.data, d.visible_at, d.at from public.docs d
    where d.space_id = s and not d.deleted and (d.owner = me or d.shared);
  delete from public.docs where space_id = s and owner = me and not shared;
  update public.docs set owner = other where space_id = s and owner = me;
  update public.members set space_id = n where user_id = me;
  update public.spaces set epoch = gen_random_uuid() where id = s;
  perform public.announce(s);
end $$;

-- Borra la cuenta y todo lo privado. Lo que compartían se queda con la otra persona.
create function delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s uuid; other uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if public.my_space() is not null then
    s := public.lock_my_space();
    other := public.partner_in(s);
    if other is null then delete from public.spaces where id = s;
    else
      update public.docs set owner = other where space_id = s and owner = me and shared;
      update public.spaces set epoch = gen_random_uuid() where id = s;
    end if;
  end if;
  delete from auth.users where id = me;
  if other is not null then perform public.announce(s); end if;
end $$;

create function get_background() returns text language sql stable security definer set search_path = '' as $$
  select image from public.backgrounds where user_id = auth.uid()
$$;
create function set_background(image text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if image !~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$' then raise exception 'bad_image'; end if;
  insert into public.backgrounds values (auth.uid(), set_background.image) on conflict (user_id) do update set image = excluded.image;
end $$;
