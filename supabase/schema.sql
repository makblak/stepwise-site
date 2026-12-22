-- ATAR Actuary database. Paste into Supabase: SQL Editor, New query, Run.
-- Choose the Sydney region (ap-southeast-2) when creating the project.

-- One row per account. Plan status is written only by the Stripe webhook (service role).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text unique,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

-- One row per planner run. Used to enforce the free monthly limit. Server access only.
create table if not exists public.runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists runs_user_time on public.runs (user_id, created_at);

-- Saved results for Pro accounts: drives the chance-over-time chart.
create table if not exists public.plan_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  goal numeric not null,
  p numeric not null,
  median numeric not null,
  lo numeric not null,
  hi numeric not null,
  inputs jsonb not null
);
create index if not exists history_user_time on public.plan_history (user_id, created_at);

-- Row level security: signed-in users can read their own profile and history, nothing else.
alter table public.profiles enable row level security;
alter table public.runs enable row level security;
alter table public.plan_history enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "read own history" on public.plan_history;
create policy "read own history" on public.plan_history
  for select using (auth.uid() = user_id);
-- No insert, update or delete policies: only the server (service role) writes.

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Added Nov 2026 (Pro features). Safe to run again on an existing project:
-- every statement below only creates what is missing.
-- ---------------------------------------------------------------------------

-- Assessment tracker (Pro): one row per school assessment task the student logs.
create table if not exists public.assessments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  course text not null,
  task_date date not null,
  title text not null default 'Assessment task',
  mark numeric not null check (mark >= 0 and mark <= 100),
  class_avg numeric check (class_avg >= 0 and class_avg <= 100),
  rank integer check (rank >= 1),
  cohort integer check (cohort >= 1),
  weight numeric check (weight >= 0 and weight <= 100)
);
create index if not exists assessments_user_date on public.assessments (user_id, task_date);

alter table public.assessments enable row level security;
drop policy if exists "read own assessments" on public.assessments;
create policy "read own assessments" on public.assessments
  for select using (auth.uid() = user_id);
-- As with the other tables, only the server (service role) writes.

-- ---------------------------------------------------------------------------
-- Data API access (Nov 2026). New Supabase projects may not grant API access to
-- new tables by default, so grant it explicitly. Row level security above still
-- limits signed-in users to their own rows; only the server key can write.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select on public.profiles, public.plan_history, public.assessments to authenticated;
grant all on public.profiles, public.runs, public.plan_history, public.assessments to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Guest runs (Nov 2026): one free try without an account. Stores only a salted
-- one-way hash of the network address, deleted after 2 days. Server access only.
-- ---------------------------------------------------------------------------
create table if not exists public.guest_runs (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists guest_runs_key_time on public.guest_runs (key, created_at);
alter table public.guest_runs enable row level security;
revoke all on public.guest_runs from anon, authenticated;
grant all on public.guest_runs to service_role;

-- ---------------------------------------------------------------------------
-- Ask the Actuary (Dec 2026): the ATAR Actuary's AI tutor (Pro). Safe to run again.
-- Photos are never stored; a text transcription is kept with the message instead.
-- Students (and parents signed in to the same account) can read their own chats;
-- only the server writes.
-- ---------------------------------------------------------------------------
create table if not exists public.tutor_conversations (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null check (char_length(subject) <= 40),
  title text not null default 'New chat',
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tutor_conv_user on public.tutor_conversations (user_id, updated_at desc);
-- Subjects are checked by the server (public/js/tutor-subjects.js); an older version limited them to three.
alter table public.tutor_conversations drop constraint if exists tutor_conversations_subject_check;

create table if not exists public.tutor_messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references public.tutor_conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  had_image boolean not null default false,
  flagged boolean not null default false,
  input_tokens integer,
  output_tokens integer,
  cache_read_tokens integer,
  usd numeric,
  created_at timestamptz not null default now()
);
-- Added after launch planning: what each reply cost, for the per-student allowance.
alter table public.tutor_messages add column if not exists usd numeric;
create index if not exists tutor_msg_conv on public.tutor_messages (conversation_id, id);
create index if not exists tutor_msg_user_time on public.tutor_messages (user_id, role, created_at);

alter table public.tutor_conversations enable row level security;
alter table public.tutor_messages enable row level security;
drop policy if exists "read own tutor chats" on public.tutor_conversations;
create policy "read own tutor chats" on public.tutor_conversations for select using (auth.uid() = user_id);
drop policy if exists "read own tutor messages" on public.tutor_messages;
create policy "read own tutor messages" on public.tutor_messages for select using (auth.uid() = user_id);
grant select on public.tutor_conversations, public.tutor_messages to authenticated;
grant all on public.tutor_conversations, public.tutor_messages to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Practice marks the tutor gives (one row per marked attempt). They feed the planner's
-- practice panel and help the tutor aim at weak topics. Server writes; students read their own.
create table if not exists public.practice_results (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id bigint references public.tutor_conversations (id) on delete set null,
  subject text not null check (char_length(subject) <= 40),
  topic text not null check (char_length(topic) <= 80),
  marks numeric not null check (marks >= 0),
  out_of numeric not null check (out_of > 0 and out_of <= 30 and marks <= out_of),
  created_at timestamptz not null default now()
);
create index if not exists practice_user_subject on public.practice_results (user_id, subject, created_at desc);
alter table public.practice_results enable row level security;
drop policy if exists "read own practice" on public.practice_results;
create policy "read own practice" on public.practice_results for select using (auth.uid() = user_id);
grant select on public.practice_results to authenticated;
grant all on public.practice_results to service_role;

-- Monthly AI cost check (run in the SQL editor): tokens per month, all students.
-- select date_trunc('month', created_at) m, sum(input_tokens) input, sum(cache_read_tokens) cached, sum(output_tokens) output
--   from public.tutor_messages where role = 'assistant' group by 1 order by 1;

-- "Report this answer" (Dec 2026)
create table if not exists public.tutor_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id bigint references public.tutor_conversations (id) on delete set null,
  subject text not null check (char_length(subject) <= 40),
  excerpt text not null check (char_length(excerpt) <= 1500),
  note text check (char_length(note) <= 500),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists tutor_reports_time on public.tutor_reports (created_at desc);
alter table public.tutor_reports enable row level security;
revoke all on public.tutor_reports from anon, authenticated;
grant all on public.tutor_reports to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Practice tracker (Dec 2026): past papers, trials, topic tests, practice sets
create table if not exists public.practice_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null check (char_length(subject) <= 40),
  kind text not null default 'set' check (kind in ('hsc', 'trial', 'topic', 'set')),
  title text not null check (char_length(title) <= 80),
  done_on date not null,
  marks numeric not null check (marks >= 0),
  out_of numeric not null check (out_of > 0 and out_of <= 200 and marks <= out_of),
  minutes integer check (minutes between 1 and 600),
  lost_concept numeric check (lost_concept >= 0),
  lost_working numeric check (lost_working >= 0),
  lost_careless numeric check (lost_careless >= 0),
  lost_time numeric check (lost_time >= 0),
  topics text check (char_length(topics) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists practice_log_user on public.practice_log (user_id, done_on desc);
alter table public.practice_log enable row level security;
drop policy if exists "read own practice log" on public.practice_log;
create policy "read own practice log" on public.practice_log for select using (auth.uid() = user_id);
grant select on public.practice_log to authenticated;
grant all on public.practice_log to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Small key-value store for the daily check (e.g. the last Claude spend limit Marcus was told to set).
-- Server only: no policies, so students can't read it.
create table if not exists public.ops_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ops_state enable row level security;
grant all on public.ops_state to service_role;

-- Strategist (Pro plus a human strategist). Set only by the Stripe webhook; students can't change it.
alter table public.profiles add column if not exists strategist boolean not null default false;

-- Students can delete chats from their list. The chat is hidden, not erased, so its cost still counts
-- towards the month's allowance. Only the server (service role) sets it.
alter table public.tutor_conversations add column if not exists hidden boolean not null default false;

-- 22 Dec 2026: this week's hour split saved with each Pro run, shown in Ask the Actuary.
alter table public.plan_history add column if not exists focus jsonb;
