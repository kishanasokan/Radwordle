-- Create-only: six tables, two views and three functions, all named featured_*, and all empty.
-- No existing table, view, function, access rule or row is touched.

create table featured_cases (
  id uuid primary key default gen_random_uuid(),
  case_number int unique,                  -- #12; given when scheduled
  status text not null default 'draft'
    check (status in ('draft','ready','scheduled','retired')),
  release_day int unique                   -- Eastern day number; day 6 = Sun Jan 4 2026
    check (release_day is null or release_day % 7 = 6),
  max_guesses int not null default 6 check (max_guesses = 6),

  -- answer
  answer text not null,                    -- must match conditions.name; the ingest script checks
  condition_description text,              -- results card "About this condition"

  -- clue
  vignette_broad text not null,
  vignette_narrow text not null,
  clue_vignette text not null default 'broad' check (clue_vignette in ('broad','narrow')),
  clue_origin text not null check (clue_origin in ('full_case','generated','mixed')),

  -- Radiopaedia source and citation
  radiopaedia_rid int unique not null,
  radiopaedia_url text not null,           -- Full case link
  radiopaedia_title text not null,         -- editor and post-game only (often names the answer)
  case_author text not null,
  co_author_credit text,
  doi text,                                -- https://doi.org/10.53347/rID-225366
  study_ids int[] not null default '{}',
  published_on date,
  citation text not null,                  -- short line under the viewer
  citation_full text not null,             -- results card and archive

  -- editor only
  catalog_n int unique not null,           -- row in radiopaedia_featured_catalog.csv
  category text,                           -- GI, Neuro, ...
  domain text,                             -- Inflammatory, Neoplastic, ...
  editor_notes text,
  reviewed_at timestamptz,                 -- set when every generated text is checked
  preview_path text,                       -- 'featured/c101-x7k2p9/preview-v1.webp', popup clip
  storage_token text not null              -- 6 random characters in the image paths, so future
    check (storage_token ~ '^[a-z0-9]{6}$'),  -- weeks can't be found by guessing the address
  created_at timestamptz default now(),

  check (status not in ('scheduled','retired')
         or (release_day is not null and case_number is not null and reviewed_at is not null))
);

-- The 10 hint options per case. Kishan places up to 5 of them on stages 1-5.
create table featured_hints (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references featured_cases on delete cascade,
  option_no int not null check (option_no between 1 and 10),
  text text not null,
  tag text not null check (tag in ('IMG','HX','EXAM','LAB','PATH','PROC','MGMT','EPI','MECH')),
  modality text,                           -- CT, MR, US... for IMG hints
  origin text not null check (origin in ('full_case','generated','mixed')),
  stage_order int check (stage_order between 1 and 5),   -- null = not used
  unique (case_id, option_no),
  unique (case_id, stage_order)
);

create table featured_series (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references featured_cases on delete cascade,
  label text not null,                     -- free text: 'XR', 'Sag T1', 'CT lung window'
  kind text not null default 'stack'
    check (kind in ('stack','single','pathology','gross')),
  stage_order int not null default 0 check (stage_order between 0 and 5),
  picture_no int not null check (picture_no between 1 and 99),  -- folder number; order in the path
  slice_count int not null check (slice_count between 1 and 150),
  start_slice int,                         -- counted from 0 in the uploaded files; null = middle
  width int not null, height int not null,
  -- The R2 folder. Image i (from 0) is at
  --   https://images.radiordle.org/<storage_prefix>/<i as 4 digits>.webp
  -- and the thumbnail at <storage_prefix>/thumb.webp. Nothing lists the folder:
  -- storage_prefix + slice_count is all the site needs.
  storage_prefix text not null unique
    check (storage_prefix ~ '^featured/c[0-9]{3}-[a-z0-9]{6}/[0-9]{2}-[a-z0-9-]+/v[0-9]+$'),
  caption text,                            -- study description or slide caption, shown in the clue list
  caption_stage_order int check (caption_stage_order between 0 and 5),  -- same stage as the images or later
  caption_origin text check (caption_origin in ('full_case','generated','mixed')),
  study_id int,                            -- Radiopaedia study the series came from
  -- set only when the image comes from somewhere other than this case
  -- (an open-license pathology slide, or another Radiopaedia case)
  source_title text,                       -- often names the diagnosis: shown only after the game
  source_author text,
  source_url text,                         -- the page the image came from
  source_license text,                     -- 'CC BY-SA 4.0', 'CC0', 'Public domain'
  source_license_url text,
  source_credit text,                      -- full credit line, shown after the game
  source_rid int,                          -- only when it is another Radiopaedia case
  check ((kind = 'stack') = (slice_count > 1)),   -- a stack has 2+ slices, a single has 1
  check (caption is null or caption_origin is not null),
  check ((caption is null) = (caption_stage_order is null)),
  check (caption_stage_order is null or caption_stage_order >= stage_order),
  check (start_slice is null or (start_slice >= 0 and start_slice < slice_count)),
  check (num_nonnulls(source_title, source_author, source_url, source_license, source_license_url,
                      source_credit, source_rid) = 0
         or (source_url is not null and source_credit is not null and source_license is not null)),
  unique (case_id, picture_no)
);

-- Labs unlock as whole panels.
create table featured_lab_panels (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references featured_cases on delete cascade,
  name text not null,                      -- 'CBC', 'Chemistry', 'CSF'
  stage_order int not null default 0 check (stage_order between 0 and 5),
  display_order int not null default 0,
  unique (case_id, name)
);

create table featured_lab_values (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references featured_lab_panels on delete cascade,
  test text not null,                      -- 'WBC'
  value numeric,                           -- null for qualitative results
  value_text text,                         -- 'E. coli', 'Negative', '<1'
  unit text,
  ref_low numeric,
  ref_high numeric,
  ref_text text,                           -- '<5', 'Negative'
  flag text check (flag in ('L','H','LL','HH')),   -- worked out from the range if blank
  origin text not null check (origin in ('full_case','generated','mixed')),
  display_order int not null default 0,
  check (value is not null or value_text is not null)
);

create table featured_results (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references featured_cases,
  case_number int not null,
  won boolean not null,
  guess_count int not null check (guess_count between 1 and 6),
  stages_unlocked int not null check (stages_unlocked between 0 and 5),
  guesses text[] not null,
  player_hash text,                        -- the existing anonymous hash, reused
  played_live boolean not null,            -- played during its release week: counts for the weekly streak
  is_first_solver boolean not null default false,
  time_to_complete_seconds int,
  played_at timestamptz default now()
);
create unique index featured_results_one_per_player
  on featured_results (case_id, player_hash) where player_hash is not null;
-- Stats views, mirroring game_stats_by_puzzle and the guess distribution view. They run with the owner's
-- rights on purpose: players can't read featured_results, only these counts.
create view featured_stats_by_case as
  select case_number, count(*) as times_played, count(*) filter (where won) as wins,
         round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) as win_rate
  from featured_results group by case_number;

create view featured_guess_distribution_by_case as
  select case_number, guess_count, count(*) as wins
  from featured_results where won group by case_number, guess_count;

comment on view featured_stats_by_case is
  'Not security_invoker on purpose: players may see these counts but never the rows in featured_results.';
comment on view featured_guess_distribution_by_case is
  'Not security_invoker on purpose: players may see these counts but never the rows in featured_results.';

-- Today on the daily game's Eastern day clock (day 0 = Mon Dec 29 2025)
create function featured_today() returns int language sql stable as $$
  select ((now() at time zone 'America/New_York')::date - date '2025-12-29')::int
$$;

alter table featured_cases      enable row level security;
alter table featured_hints      enable row level security;
alter table featured_series     enable row level security;
alter table featured_lab_panels enable row level security;
alter table featured_lab_values enable row level security;
alter table featured_results    enable row level security;

-- Players can read a case only once its Sunday has arrived; drafts and future weeks stay hidden.
create policy read_released on featured_cases for select
  using (status in ('scheduled','retired') and release_day <= featured_today());
create policy read_released on featured_hints for select
  using (stage_order is not null
         and exists (select 1 from featured_cases c where c.id = case_id));
create policy read_released on featured_series for select
  using (exists (select 1 from featured_cases c where c.id = case_id));
create policy read_released on featured_lab_panels for select
  using (exists (select 1 from featured_cases c where c.id = case_id));
create policy read_released on featured_lab_values for select
  using (exists (select 1 from featured_lab_panels p where p.id = panel_id));
-- A result can only be added for a case that has been released, and never read, changed or removed.
create policy insert_only on featured_results for insert
  with check (cardinality(guesses) = guess_count
              and exists (select 1 from featured_cases c
                          where c.id = case_id and c.case_number = featured_results.case_number));

-- Stats recovery: one player's own results by their anonymous hash (used by /api/featured-stats).
create function featured_player_results(p_hash text)
returns table (case_number int, release_day int, won boolean, guess_count int, played_live boolean, played_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.case_number, c.release_day, r.won, r.guess_count, r.played_live, r.played_at
  from public.featured_results r join public.featured_cases c on c.id = r.case_id
  where p_hash is not null and length(p_hash) >= 16 and r.player_hash = p_hash
  order by c.release_day
$$;

-- Saves one whole case (case row, series, hints, labs) in a single transaction, so a case is never
-- half written. Only the upload command calls it. It never changes status, release_day or case_number,
-- and it never touches featured_results.
create function featured_save_case(p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_panel uuid; v jsonb;
begin
  insert into public.featured_cases as c
    (catalog_n, storage_token, answer, condition_description, vignette_broad, vignette_narrow,
     clue_vignette, clue_origin, radiopaedia_rid, radiopaedia_url, radiopaedia_title, case_author,
     co_author_credit, doi, study_ids, published_on, citation, citation_full, category, domain,
     editor_notes, reviewed_at, preview_path)
  select x.catalog_n, x.storage_token, x.answer, x.condition_description, x.vignette_broad,
     x.vignette_narrow, x.clue_vignette, x.clue_origin, x.radiopaedia_rid, x.radiopaedia_url,
     x.radiopaedia_title, x.case_author, x.co_author_credit, x.doi, coalesce(x.study_ids, '{}'),
     x.published_on, x.citation, x.citation_full, x.category, x.domain, x.editor_notes, x.reviewed_at,
     x.preview_path
  from jsonb_populate_record(null::public.featured_cases, p -> 'case') x
  on conflict (catalog_n) do update set
     answer = excluded.answer,
     condition_description = excluded.condition_description, vignette_broad = excluded.vignette_broad,
     vignette_narrow = excluded.vignette_narrow, clue_vignette = excluded.clue_vignette,
     clue_origin = excluded.clue_origin, radiopaedia_rid = excluded.radiopaedia_rid,
     radiopaedia_url = excluded.radiopaedia_url, radiopaedia_title = excluded.radiopaedia_title,
     case_author = excluded.case_author, co_author_credit = excluded.co_author_credit, doi = excluded.doi,
     study_ids = excluded.study_ids, published_on = excluded.published_on, citation = excluded.citation,
     citation_full = excluded.citation_full, category = excluded.category, domain = excluded.domain,
     editor_notes = excluded.editor_notes, reviewed_at = excluded.reviewed_at,
     preview_path = excluded.preview_path
  returning c.id into v_id;                -- storage_token is kept from the first save

  delete from public.featured_series where case_id = v_id;
  delete from public.featured_hints where case_id = v_id;
  delete from public.featured_lab_panels where case_id = v_id;   -- lab values go with them

  insert into public.featured_series
    (case_id, label, kind, stage_order, picture_no, slice_count, start_slice, width, height, storage_prefix,
     caption, caption_stage_order, caption_origin, study_id, source_title, source_author, source_url,
     source_license, source_license_url, source_credit, source_rid)
  select v_id, x.label, x.kind, x.stage_order, x.picture_no, x.slice_count, x.start_slice, x.width, x.height,
     x.storage_prefix, x.caption, x.caption_stage_order, x.caption_origin, x.study_id, x.source_title,
     x.source_author, x.source_url, x.source_license, x.source_license_url, x.source_credit, x.source_rid
  from jsonb_populate_recordset(null::public.featured_series, p -> 'series') x;

  insert into public.featured_hints (case_id, option_no, text, tag, modality, origin, stage_order)
  select v_id, x.option_no, x.text, x.tag, x.modality, x.origin, x.stage_order
  from jsonb_populate_recordset(null::public.featured_hints, coalesce(p -> 'hints', '[]')) x;

  for v in select * from jsonb_array_elements(coalesce(p -> 'labs', '[]')) loop
    insert into public.featured_lab_panels (case_id, name, stage_order, display_order)
    values (v_id, v ->> 'name', (v ->> 'stage_order')::int, coalesce((v ->> 'display_order')::int, 0))
    returning id into v_panel;
    insert into public.featured_lab_values
      (panel_id, test, value, value_text, unit, ref_low, ref_high, ref_text, flag, origin, display_order)
    select v_panel, x.test, x.value, x.value_text, x.unit, x.ref_low, x.ref_high, x.ref_text, x.flag,
           x.origin, coalesce(x.display_order, 0)
    from jsonb_populate_recordset(null::public.featured_lab_values, v -> 'values') x;
  end loop;

  if not exists (select 1 from public.featured_series where case_id = v_id and stage_order = 0) then
    raise exception 'case % has no picture on stage 0', p #>> '{case,catalog_n}';
  end if;
  return v_id;
end $$;

-- Access. The live project still gives anon, authenticated and service_role every right on each new
-- table (checked Dec 23, 2026), while newer projects give none. So take everything away first, then
-- write out every grant. Row-level security above still decides which rows are visible.
revoke all on featured_cases, featured_hints, featured_series, featured_lab_panels, featured_lab_values,
  featured_results, featured_stats_by_case, featured_guess_distribution_by_case
  from anon, authenticated, service_role;
grant select on featured_cases, featured_hints, featured_series, featured_lab_panels, featured_lab_values
  to anon, authenticated;
grant select on featured_stats_by_case, featured_guess_distribution_by_case to anon, authenticated;
grant insert on featured_results to anon, authenticated;
grant select, insert, update, delete on featured_cases, featured_hints, featured_series,
  featured_lab_panels, featured_lab_values to service_role;
grant select, insert on featured_results to service_role;
grant select on featured_stats_by_case, featured_guess_distribution_by_case to service_role;
revoke execute on function featured_save_case(jsonb) from public, anon, authenticated;
grant execute on function featured_save_case(jsonb) to service_role;
revoke execute on function featured_player_results(text) from public;
grant execute on function featured_player_results(text), featured_today() to anon, authenticated, service_role;
