-- Trichy Jain Community directory: database.
-- Run once in a fresh Supabase project (SQL editor), then see README for adding an admin.
--
-- Privacy model: no table can be read or written directly by anybody through the API.
-- Everything goes through the functions below:
--   family_open / family_submit : one family, needs its private link AND surname + last 4 digits of mobile
--   family_register             : write-only, needs the joining code
--   admin_*                     : only signed-in users listed in the admins table

create table admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table settings (
  id int primary key default 1 check (id = 1),
  community text not null default 'Trichy Jain Community',
  join_code text not null default replace(gen_random_uuid()::text, '-', ''),
  message text not null default
'Jai Jinendra {name}

We are updating the {community} records. Please open your private link, check your family''s details, correct or add anything needed, and press Submit:
{link}

To open it, please type:
Surname: *{surname}*
Number: the last 4 digits of the mobile number on which you received this message

You may also add a photo of each family member if you wish. It is not compulsory.

How to fill it (video in Hindi):
https://manojchopra70.github.io/trichy-jain-community/help.html

Your reference number is {ref}. This link is only for your family, so please do not forward it.'
);
insert into settings default values;

create table households (
  id uuid primary key default gen_random_uuid(),
  ref_no int generated always as identity unique,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'new' check (status in ('new','sent','submitted','verified')),
  data jsonb,            -- approved details
  pending jsonb,         -- what the family sent, waiting for approval
  moved jsonb,           -- {city, date, note} when the family lives in another city: kept on a separate list
  legacy jsonb,          -- original row(s) from the old Excel, seen by admins only
  sent_at timestamptz,
  submitted_at timestamptz,
  verified_at timestamptz,
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table revisions (
  id bigint generated always as identity primary key,
  household_id uuid not null references households(id) on delete cascade,
  at timestamptz not null default now(),
  by_admin uuid,         -- null = sent by the family
  data jsonb not null
);
create index on revisions (household_id);

-- Small JPEGs, kept apart so that lists stay fast. A member's "photo" is the id of a row here.
create table photos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade deferrable initially deferred,
  img text not null
);
create index on photos (household_id);

alter table admins enable row level security;
alter table settings enable row level security;
alter table households enable row level security;
alter table revisions enable row level security;
alter table photos enable row level security;
revoke all on admins, settings, households, revisions, photos from public, anon, authenticated;

-- ---------- helpers ----------

create function _pick(src jsonb, keys text[]) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, left(btrim(coalesce(src ->> k, '')), 150)), '{}')
  from unnest(keys) k
$$;

-- Keeps only known fields, trims them, and refuses nonsense.
create function _clean(d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare k text; m jsonb; ms jsonb; f text; r jsonb;
begin
  if d is null or jsonb_typeof(d) <> 'object' or jsonb_typeof(d -> 'members') is distinct from 'array' then
    raise exception 'Details are missing';
  end if;
  if jsonb_array_length(d -> 'members') not between 1 and 40 then
    raise exception 'Please enter between 1 and 40 family members';
  end if;
  r := jsonb_build_object('family', _pick(coalesce(d -> 'family', '{}'), array['sampradaya','gotra','native_place','native_state',
        'address1','address2','address3','city','pincode','landline','emergency_name','emergency_phone']));
  foreach k in array array['members','removed'] loop   -- removed: people no longer in the family, with the reason
    ms := '[]';
    for m in select value from jsonb_array_elements(case when jsonb_typeof(d -> k) = 'array' then d -> k else '[]' end) loop
      m := _pick(m, array['name','surname','relation','relative_name','gender','marital_status',
                          'dob','anniversary','parental_family','parental_town','blood_group','blood_donor','mobile','whatsapp','email','education','education_detail',
                          'occupation','business_name','business_type','business_address','business_phone']
        || case when k = 'removed' then array['left_reason','left_date','left_spouse','left_place','left_town','left_note'] else '{}' end);
      if m ->> 'name' = '' then raise exception 'Every family member needs a name'; end if;
      foreach f in array array['dob','anniversary'] loop
        if m ->> f <> '' then
          if m ->> f !~ '^\d{4}-\d{2}-\d{2}$' or (m ->> f)::date > current_date + 1 then
            raise exception 'Please check the dates for %', m ->> 'name';
          end if;
        end if;
      end loop;
      -- a year alone, or a month and year, is accepted here
      if coalesce(m ->> 'left_date', '') <> '' and (m ->> 'left_date' !~ '^\d{4}(-\d{2}(-\d{2})?)?$'
          or (rpad(m ->> 'left_date', 4) || coalesce(nullif(substr(m ->> 'left_date', 5, 3), ''), '-01') || coalesce(nullif(substr(m ->> 'left_date', 8, 3), ''), '-01'))::date > current_date + 1) then
        raise exception 'Please check the dates for %', m ->> 'name';
      end if;
      ms := ms || jsonb_build_array(m);
    end loop;
    if jsonb_array_length(ms) > 60 then raise exception 'Too many people'; end if;
    if k = 'members' or ms <> '[]' then r := r || jsonb_build_object(k, ms); end if;
  end loop;
  return r;
end $$;

-- Cleans the details and stores new photos. A family can only refer to its own photos;
-- when the office moves a person to another family, the photo is copied there.
create function _keep(p_id uuid, p_data jsonb, p_office boolean) returns jsonb
language plpgsql set search_path = public as $$
declare d jsonb; k text; v text; n uuid;
begin
  -- A page opened before "removed" existed does not send it: keep what is there.
  if not p_data ? 'removed' then
    p_data := p_data || coalesce((select jsonb_build_object('removed', x) from (select coalesce(pending, data) -> 'removed' x from households where id = p_id) h where x is not null), '{}');
  end if;
  d := _clean(p_data);
  foreach k in array array['members','removed'] loop
  for i in 0 .. coalesce(jsonb_array_length(d -> k), 0) - 1 loop
    v := p_data #>> array[k, i::text, 'photo'];
    n := null;
    if v like 'data:%' then
      if length(v) > 100000 or v !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then
        raise exception 'This photo cannot be used. Please choose another one.';
      end if;
      if not p_office and pg_total_relation_size('photos') > 300 * 1024 * 1024 then
        raise exception 'New photos cannot be saved just now. Please remove the photo and submit again.';
      end if;
      insert into photos (household_id, img) values (p_id, v) returning id into n;
    elsif v <> '' then
      select id into n from photos where id::text = v and household_id = p_id;
      if n is null and p_office then
        insert into photos (household_id, img) select p_id, img from photos where id::text = v returning id into n;
      end if;
    end if;
    if n is not null then d := jsonb_set(d, array[k, i::text, 'photo'], to_jsonb(n::text)); end if;
  end loop;
  end loop;
  return d;
end $$;

create function _photo_map(p_id uuid) returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(id, img), '{}') from photos where household_id = p_id
$$;

-- A replaced or removed photo is really deleted, not kept in the history.
create function _tidy_photos() returns trigger language plpgsql set search_path = public as $$
begin
  delete from photos where household_id = new.id and id::text not in (
    select m ->> 'photo' from jsonb_array_elements(coalesce(new.data -> 'members', '[]') || coalesce(new.data -> 'removed', '[]')
      || coalesce(new.pending -> 'members', '[]') || coalesce(new.pending -> 'removed', '[]')) m
    where m ->> 'photo' is not null);
  return null;
end $$;
create trigger tidy_photos after update of data, pending on households for each row execute function _tidy_photos();

create function _norm(t text) returns text language sql immutable set search_path = public as $$
  select regexp_replace(left(regexp_replace(lower(coalesce(t, '')), '[^[:alpha:]]', '', 'g'), 3), '^gul$', 'gol') -- Gulecha = Golecha
$$;

-- Surname is compared on its first 3 letters so Chordia / Choradia both work.
create function _matches(h households, p_surname text, p_last4 text) returns boolean
language plpgsql stable set search_path = public as $$
declare ok_name boolean; has_num boolean; ok_num boolean;
begin
  if length(_norm(p_surname)) < 2 then return false; end if;
  with m as (
    select x from jsonb_array_elements(coalesce(h.data -> 'members', '[]') || coalesce(h.pending -> 'members', '[]')) x
  ), names as (
    select _norm(w) n from m,
      regexp_split_to_table(case when x ->> 'surname' <> '' then x ->> 'surname' else x ->> 'name' end, '[\s.]+') w
    union select _norm(case when x ->> 'surname' <> '' then x ->> 'surname' else x ->> 'name' end) from m
  ), nums as (
    select right(regexp_replace(v, '\D', '', 'g'), 4) n
    from m, unnest(array[x ->> 'mobile', x ->> 'whatsapp']) v
    where length(regexp_replace(v, '\D', '', 'g')) >= 10
  )
  select exists (select 1 from names where n = _norm(p_surname)),
         exists (select 1 from nums),
         exists (select 1 from nums where n = regexp_replace(coalesce(p_last4, ''), '\D', '', 'g'))
    into ok_name, has_num, ok_num;
  return ok_name and (ok_num or not has_num);
end $$;

-- Returns a problem as {state: ...}, or null when the visitor may proceed.
-- Problems are returned, not raised, so that the failed-attempt counter is saved.
create function _gate(p_token text, p_surname text, p_last4 text) returns jsonb
language plpgsql set search_path = public as $$
declare h households;
begin
  select * into h from households where token = p_token for update;
  if not found then return jsonb_build_object('state', 'invalid'); end if;
  if h.locked_until > now() then return jsonb_build_object('state', 'locked'); end if;
  if _matches(h, p_surname, p_last4) then
    update households set fails = 0, locked_until = null where id = h.id;
    return null;
  end if;
  update households set
    locked_until = case when fails + 1 >= 5 then now() + interval '30 minutes' end,
    fails = case when fails + 1 >= 5 then 0 else fails + 1 end
  where id = h.id;
  return jsonb_build_object('state', case when h.fails + 1 >= 5 then 'locked' else 'wrong' end);
end $$;

-- ---------- for families ----------

create function family_open(p_token text, p_surname text, p_last4 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g jsonb := _gate(p_token, p_surname, p_last4); h households;
begin
  if g is not null then return g; end if;
  select * into h from households where token = p_token;
  return jsonb_build_object('state', 'ok', 'ref', h.ref_no, 'status', h.status, 'data', coalesce(h.pending, h.data), 'photos', _photo_map(h.id));
end $$;

create function family_submit(p_token text, p_surname text, p_last4 text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g jsonb := _gate(p_token, p_surname, p_last4); d jsonb; h households;
begin
  if g is not null then return g; end if;
  select * into h from households where token = p_token;
  d := _keep(h.id, p_data, false);
  update households set pending = d, status = 'submitted', submitted_at = clock_timestamp() where id = h.id;
  insert into revisions (household_id, data) values (h.id, d);
  return jsonb_build_object('state', 'ok', 'ref', h.ref_no);
end $$;

create function family_register(p_code text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r uuid := gen_random_uuid(); d jsonb; h households;
begin
  if not exists (select 1 from settings where join_code = p_code) then
    return jsonb_build_object('state', 'invalid');
  end if;
  if (select count(*) from households where created_at > now() - interval '1 hour' and data is null) >= 100 then
    return jsonb_build_object('state', 'busy');
  end if;
  d := _keep(r, p_data, false);
  insert into households (id, pending, status, submitted_at) values (r, d, 'submitted', clock_timestamp()) returning * into h;
  insert into revisions (household_id, data) values (h.id, d);
  return jsonb_build_object('state', 'ok', 'ref', h.ref_no, 'token', h.token);
end $$;

-- ---------- for admins ----------

create function _require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'This login is not an admin' using errcode = '42501';
  end if;
end $$;

create function admin_load() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from settings s),
    'households', coalesce((select jsonb_agg(to_jsonb(h) - 'fails' order by h.ref_no) from households h), '[]'));
end $$;

create function admin_photos(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  return _photo_map(p_id);
end $$;

create function admin_save(p_id uuid, p_data jsonb) returns uuid   -- p_id null = add a new family
language plpgsql security definer set search_path = public as $$
declare r uuid := coalesce(p_id, gen_random_uuid()); d jsonb;
begin
  perform _require_admin();
  d := _keep(r, p_data, true);
  if p_id is null then
    insert into households (id, data) values (r, d);
  else
    update households set data = d where id = p_id and pending is null returning id into r;
    if r is null then raise exception 'This family has just sent new details. Reload and review them first.'; end if;
  end if;
  insert into revisions (household_id, by_admin, data) values (r, auth.uid(), d);
  return r;
end $$;

create function admin_approve(p_id uuid, p_submitted_at timestamptz, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  perform _require_admin();
  d := _keep(p_id, p_data, true);
  update households set data = d, pending = null, status = 'verified', verified_at = now()
    where id = p_id and pending is not null and submitted_at = p_submitted_at;
  if not found then raise exception 'This family has sent newer details. Reload and review them again.'; end if;
  insert into revisions (household_id, by_admin, data) values (p_id, auth.uid(), d);
end $$;

create function admin_discard(p_id uuid, p_submitted_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update households set pending = null, status = case when verified_at is not null then 'verified'
      when sent_at is not null then 'sent' else 'new' end
    where id = p_id and data is not null and submitted_at = p_submitted_at;
  if not found then raise exception 'Nothing to discard. Reload the page.'; end if;
end $$;

create function admin_mark_sent(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update households set sent_at = now(), status = case when status = 'new' then 'sent' else status end where id = p_id;
end $$;

create function admin_new_link(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update households set token = replace(gen_random_uuid()::text, '-', ''), fails = 0, locked_until = null where id = p_id;
end $$;

create function admin_move(p_id uuid, p_moved jsonb) returns void   -- p_moved null = back to the main list
language plpgsql security definer set search_path = public as $$
declare c text := left(btrim(p_moved ->> 'city'), 150); d text := coalesce(p_moved ->> 'date', '');
begin
  perform _require_admin();
  if p_moved is not null and coalesce(c, '') = '' then raise exception 'Please write the new city or town.'; end if;
  if d !~ '^(\d{4}(-(0[1-9]|1[0-2]))?)?$' then raise exception 'The date is not correct.'; end if;
  update households set moved = case when p_moved is not null then
    jsonb_build_object('city', c, 'date', d, 'note', left(btrim(coalesce(p_moved ->> 'note', '')), 150)) end where id = p_id;
  if not found then raise exception 'This family was not found. Reload the page.'; end if;
end $$;

create function admin_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  delete from households where id = p_id;
end $$;

create function admin_import(p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare i jsonb; n int := 0;
begin
  perform _require_admin();
  for i in select value from jsonb_array_elements(p_items) loop
    insert into households (data, legacy) values (_clean(i -> 'data'), i -> 'legacy');
    n := n + 1;
  end loop;
  return n;
end $$;

create function admin_settings(p_community text, p_message text, p_reset_code boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  if position('{link}' in p_message) = 0 then raise exception 'The message must contain {link}'; end if;
  update settings set community = left(btrim(p_community), 100), message = left(p_message, 1500),
    join_code = case when p_reset_code then replace(gen_random_uuid()::text, '-', '') else join_code end where id = 1;
end $$;

-- A joint family has separated: moves some members into a new family with its own link.
-- p_before is what the office saw, so a change made meanwhile is never lost.
create function admin_split(p_id uuid, p_before jsonb, p_moving int[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare h households; go jsonb; stay jsonb; r uuid := gen_random_uuid();
begin
  perform _require_admin();
  select * into h from households where id = p_id for update;
  if not found or h.pending is not null or h.data is distinct from p_before then
    raise exception 'This family has changed. Reload and try again.';
  end if;
  select jsonb_agg(m order by i) filter (where i - 1 = any(p_moving)), jsonb_agg(m order by i) filter (where i - 1 <> all(p_moving))
    into go, stay from jsonb_array_elements(h.data -> 'members') with ordinality x(m, i);
  if go is null or stay is null then raise exception 'Choose at least one person to move and leave at least one.'; end if;
  insert into households (id, data) values (r, _keep(r, jsonb_build_object('members', go, 'family',
    jsonb_build_object('sampradaya', h.data #> '{family,sampradaya}', 'gotra', h.data #> '{family,gotra}', 'native_place', h.data #> '{family,native_place}',
      'native_state', h.data #> '{family,native_state}')), true));
  update households set data = jsonb_set(data, '{members}', stay) where id = p_id;
  insert into revisions (household_id, by_admin, data) select id, auth.uid(), data from households where id in (p_id, r);
  return r;
end $$;

-- ---------- who may call what ----------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname like 'family\_%' or p.proname like 'admin\_%' or p.proname like '\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'family\_%' then execute format('grant execute on function %s to anon, authenticated', f); end if;
    if f::text like 'admin\_%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
