\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data) VALUES
('00000000-0000-4000-8000-000000000021','v2admin@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000022','v2editor@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000023','v2member@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000024','v2inactive@vippro.invalid','{}','{}');
UPDATE public.profiles SET role='admin',is_active=true WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.profiles SET role='editor',is_active=true WHERE id='00000000-0000-4000-8000-000000000022';
UPDATE public.profiles SET role='member',is_active=true WHERE id='00000000-0000-4000-8000-000000000023';
UPDATE public.profiles SET role='editor',is_active=false WHERE id='00000000-0000-4000-8000-000000000024';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000022',true);
DO $$
DECLARE child uuid; father uuid; mother uuid; second uuid; halfchild uuid; sibling uuid; existing uuid; adopted uuid; root uuid; out jsonb; n int;
BEGIN
 INSERT INTO public.persons(full_name,gender,birth_year,birth_order) VALUES('V21 Anchor','male',1990,1) RETURNING id INTO child;
 out:=public.vippro21_add_relative(child,'father',NULL,'{"full_name":"V21 Father","gender":"male","birth_year":1960}','{}','biological_child','');
 father:=(out->>'id')::uuid;
 IF (out->>'marriage_created')::boolean THEN RAISE EXCEPTION 'marriage too early'; END IF;
 out:=public.vippro21_add_relative(child,'mother',NULL,'{"full_name":"V21 Mother","gender":"female","birth_year":1962}','{}','biological_child','');
 mother:=(out->>'id')::uuid;
 IF NOT (out->>'marriage_created')::boolean OR (SELECT count(*) FROM public.relationships WHERE person_b=child AND type='biological_child')<>2 OR (SELECT count(*) FROM public.relationships WHERE type='marriage' AND person_a=father AND person_b=mother)<>1 THEN RAISE EXCEPTION 'auto marriage failed'; END IF;
 RAISE NOTICE 'PASS father then mother creates one marriage atomically';
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V21 Half anchor','male',1992) RETURNING id INTO halfchild;
 PERFORM public.vippro21_add_relative(halfchild,'father',father,NULL,'{}','biological_child','');
 SELECT count(*) INTO n FROM public.persons;
 BEGIN
  PERFORM public.vippro21_add_relative(halfchild,'mother',NULL,'{"full_name":"V21 Second Wife","gender":"female","birth_year":1965}','{}','biological_child','');
  RAISE EXCEPTION 'conflict was not offered';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip21MarriageConflict' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.persons)<>n THEN RAISE EXCEPTION 'conflict orphan'; END IF;
 out:=public.vippro21_add_relative(halfchild,'mother',NULL,'{"full_name":"V21 Second Wife","gender":"female","birth_year":1965}','{}','biological_child','',false,false,'[]',NULL,'yes');
 second:=(out->>'id')::uuid;
 IF NOT (out->>'marriage_created')::boolean OR (SELECT count(*) FROM public.relationships WHERE type='marriage' AND person_a=father)<>2 THEN RAISE EXCEPTION 'second marriage failed'; END IF;
 RAISE NOTICE 'PASS multiple spouse conflict rolls back, confirmed second marriage';
 sibling:=public.vippro21_add_bulk_sibling(child,NULL,'{"full_name":"V21 Sibling","gender":"female","birth_order":2}',ARRAY[father,mother]);
 IF (SELECT count(*) FROM public.relationships WHERE person_b=sibling)<>2 THEN RAISE EXCEPTION 'bulk sibling parents'; END IF;
 SELECT count(*) INTO n FROM public.persons;
 BEGIN
  PERFORM public.vippro21_add_bulk_sibling(child,NULL,'{"full_name":"V21 Duplicate Rank","gender":"female","birth_order":1}',ARRAY[father,mother]);
  RAISE EXCEPTION 'duplicate accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip2DuplicateOrder' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.persons)<>n THEN RAISE EXCEPTION 'rank orphan'; END IF;
 existing:=public.vippro21_add_bulk_sibling(child,NULL,'{"full_name":"V21 Half Sibling","gender":"female","birth_order":1}',ARRAY[father],second);
 IF (SELECT count(*) FROM public.relationships WHERE person_b=existing AND person_a IN (father,second))<>2 OR EXISTS(SELECT 1 FROM public.relationships WHERE person_b=existing AND person_a=mother) THEN RAISE EXCEPTION 'half sibling group wrong'; END IF;
 RAISE NOTICE 'PASS full and half siblings, duplicate rank rollback, no mother substitution';
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V21 Existing Sibling','male',1995) RETURNING id INTO existing;
 PERFORM public.vippro21_add_bulk_sibling(child,existing,NULL,ARRAY[father,mother]);
 IF (SELECT count(*) FROM public.relationships WHERE person_b=existing)<>2 THEN RAISE EXCEPTION 'existing profile links'; END IF;
 RAISE NOTICE 'PASS existing profile linked without creating duplicates';
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V21 Parents Only','female',1995) RETURNING id INTO root;
 PERFORM public.vippro21_add_relative(root,'father',father,NULL,'{}','biological_child','');
 out:=public.vippro21_add_relative(root,'mother',NULL,'{"full_name":"V21 Unmarried Mother","gender":"female","birth_year":1967}','{}','biological_child','',false,false,'[]',NULL,'no');
 IF (out->>'marriage_created')::boolean OR (SELECT count(*) FROM public.relationships WHERE person_b=root AND type='biological_child')<>2 THEN RAISE EXCEPTION 'skip marriage failed'; END IF;
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V21 Adopted','female',2000) RETURNING id INTO adopted;
 PERFORM public.vippro21_add_relative(adopted,'father',father,NULL,'{}','adopted_child','');
 out:=public.vippro21_add_relative(adopted,'mother',NULL,'{"full_name":"V21 Adoptive Mother","gender":"female","birth_year":1967}','{}','adopted_child','');
 IF (out->>'marriage_created')::boolean THEN RAISE EXCEPTION 'adoption inferred marriage'; END IF;
 RAISE NOTICE 'PASS parents-only override and adopted parents do not infer marriage';
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000023',true);
 BEGIN PERFORM public.vippro21_add_bulk_sibling(child,NULL,'{"full_name":"V21 Unauthorized","gender":"male"}',ARRAY[father,mother]); RAISE EXCEPTION 'member wrote'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 BEGIN PERFORM public.vippro21_add_relative(child,'mother',mother,NULL,'{}','biological_child',''); RAISE EXCEPTION 'member wrote'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000024',true);
 BEGIN PERFORM public.vippro21_add_bulk_sibling(child,NULL,'{"full_name":"V21 Inactive","gender":"male"}',ARRAY[father]); RAISE EXCEPTION 'inactive wrote'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS member and inactive editor denied';
END $$;
ROLLBACK;
