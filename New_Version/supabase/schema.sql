-- Run this once in the Supabase SQL editor.
-- The Flask app connects with the service-role key. Passwords are Werkzeug hashes, never plain text.
-- Row level security stays on with no policies, so the anon key cannot read accounts or reports.

create table if not exists public.users (
    id bigint generated always as identity primary key,
    name text not null,
    email text not null unique,
    password text not null,
    role text not null,
    created bigint not null
);

create table if not exists public.sessions (
    token text primary key,
    user_id bigint not null references public.users (id) on delete cascade,
    expires bigint not null
);

create table if not exists public.login_events (
    id bigint generated always as identity primary key,
    user_id bigint references public.users (id) on delete set null,
    origin text not null,
    event text not null,
    created bigint not null
);

create index if not exists login_origin on public.login_events (origin, created);
create index if not exists login_user on public.login_events (user_id, created);

create table if not exists public.password_resets (
    token text primary key,
    user_id bigint not null references public.users (id) on delete cascade,
    expires bigint not null
);

create table if not exists public.studies (
    id bigint generated always as identity primary key,
    user_id bigint not null references public.users (id) on delete cascade,
    title text not null,
    source text not null,
    image_name text,
    predicted_tumor text,
    confidence double precision,
    modality text,
    agreement_dice double precision,
    agreement_iou double precision,
    result jsonb not null,
    created bigint not null
);

create index if not exists studies_user on public.studies (user_id, id);

alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.login_events enable row level security;
alter table public.password_resets enable row level security;
alter table public.studies enable row level security;

revoke all on table public.users from anon, authenticated;
revoke all on table public.sessions from anon, authenticated;
revoke all on table public.login_events from anon, authenticated;
revoke all on table public.password_resets from anon, authenticated;
revoke all on table public.studies from anon, authenticated;
