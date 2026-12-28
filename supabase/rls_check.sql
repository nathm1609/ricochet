-- Vérifie l'isolation entre deux comptes sur la vraie base. Finit toujours par une erreur : rien n'est gardé.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  n int;
begin
  insert into auth.users (id) values (a), (b);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.save_set(s, 'Essai', json_build_array(json_build_object('id', c, 'term', 'chien', 'definition', 'dog'))::jsonb);
  update public.cards set fsrs = '{"stability": 5}' where id = c;
  perform public.save_set(s, 'Essai 2', json_build_array(json_build_object('id', c, 'term', 'chien', 'definition', 'a dog'))::jsonb);
  select count(*) into n from public.cards where definition = 'a dog' and fsrs->>'stability' = '5';
  if n <> 1 then raise exception 'ECHEC progression perdue'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.sets;
  if n <> 0 then raise exception 'ECHEC B voit les listes de A'; end if;
  update public.cards set term = 'x'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'ECHEC B modifie A'; end if;
  begin
    perform public.save_set(s, 'Volee', '[]');
    raise exception 'ECHEC B ecrase A';
  exception when insufficient_privilege then null;
  end;
  raise exception 'TOUT EST BON';
end $$;
