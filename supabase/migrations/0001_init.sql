-- Listes et cartes, visibles seulement par leur propriétaire.
create table public.sets (
  id uuid primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  updated_at timestamptz not null default now(),
  unique (id, owner)
);

create table public.cards (
  id uuid primary key,
  set_id uuid not null,
  owner uuid not null default auth.uid(),
  position int not null,
  term text not null check (length(term) between 1 and 2000),
  definition text not null check (length(definition) between 1 and 2000),
  fsrs jsonb,
  -- la clé composée interdit de ranger une carte dans la liste de quelqu'un d'autre
  foreign key (set_id, owner) references public.sets (id, owner) on delete cascade
);
create index cards_set_idx on public.cards (set_id, owner);
create index sets_owner_idx on public.sets (owner);

alter table public.sets enable row level security;
alter table public.cards enable row level security;
revoke all on public.sets, public.cards from anon, authenticated;
grant select, insert, update, delete on public.sets, public.cards to authenticated;

create policy "own sets" on public.sets for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "own cards" on public.cards for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Crée ou remplace une liste d'un seul bloc, sans toucher à la progression des cartes gardées.
create function public.save_set(p_id uuid, p_title text, p_cards jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.sets (id, title) values (p_id, p_title)
    on conflict (id) do update set title = excluded.title, updated_at = now();
  delete from public.cards c where c.set_id = p_id
    and not exists (select 1 from jsonb_array_elements(p_cards) e where (e->>'id')::uuid = c.id);
  insert into public.cards (id, set_id, position, term, definition)
    select (e->>'id')::uuid, p_id, n, e->>'term', e->>'definition'
    from jsonb_array_elements(p_cards) with ordinality as t(e, n)
    on conflict (id) do update
      set position = excluded.position, term = excluded.term, definition = excluded.definition;
end $$;
revoke execute on function public.save_set from public, anon;
grant execute on function public.save_set to authenticated;
