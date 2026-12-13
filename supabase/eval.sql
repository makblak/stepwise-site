-- Test deploys only: results of the Ask the Actuary eval (netlify/functions/eval-run.mjs).
-- Server access only. Drop it once launch testing is finished:  drop table public.eval_results;
create table if not exists public.eval_results (
  id bigint generated always as identity primary key,
  run_id text not null,
  case_id text not null,
  subject text,
  grp text,
  pass boolean,
  checks jsonb,
  reply text,
  answer text,
  transcript text,
  error text,
  usd numeric,
  ms integer,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);
create index if not exists eval_results_run on public.eval_results (run_id, id);
alter table public.eval_results enable row level security;
revoke all on public.eval_results from anon, authenticated;
grant all on public.eval_results to service_role;
grant usage, select on all sequences in schema public to service_role;
