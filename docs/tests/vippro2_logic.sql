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
DECLARE f uuid;m uuid;other uuid;a uuid;b uuid;c uuid;d uuid;root uuid;sib uuid;draft uuid;draft2 uuid;n int;before_count int;
BEGIN
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V2 Father','male',1960) RETURNING id INTO f;
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V2 Mother','female',1962) RETURNING id INTO m;
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V2 Other Mother','female',1965) RETURNING id INTO other;
 PERFORM public.vippro2_add_relative(f,'spouse',m,NULL,'{}','biological_child','');
 a:=public.vippro2_add_relative(f,'child',NULL,'{"full_name":"V2 First Daughter","gender":"female","birth_year":1990,"birth_order":1}',ARRAY[m],'biological_child','');
 b:=public.vippro2_add_relative(f,'child',NULL,'{"full_name":"V2 Second Son","gender":"male","birth_year":1993,"birth_order":2}',ARRAY[m],'biological_child','');
 IF (SELECT count(*) FROM public.relationships WHERE person_b=a)<>2 THEN RAISE EXCEPTION 'two parents missing'; END IF;
 SELECT count(*) INTO before_count FROM public.persons;
 BEGIN
  PERFORM public.vippro2_add_relative(f,'child',NULL,'{"full_name":"V2 Duplicate rank","gender":"male","birth_order":1}',ARRAY[m],'biological_child','');
  RAISE EXCEPTION 'accepted duplicate rank';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip2DuplicateOrder' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.persons)<>before_count THEN RAISE EXCEPTION 'orphan after duplicate rank'; END IF;
 c:=public.vippro2_add_relative(f,'child',NULL,'{"full_name":"V2 Half sibling","gender":"male","birth_order":1}',ARRAY[other],'biological_child','');
 IF (SELECT count(*) FROM public.relationships WHERE person_b=c)<>2 OR EXISTS(SELECT 1 FROM public.relationships WHERE type='marriage' AND ((person_a=f AND person_b=other) OR (person_a=other AND person_b=f))) THEN RAISE EXCEPTION 'other parent linking wrong'; END IF;
 RAISE NOTICE 'PASS same rank rejected within group; different group accepted; no invented marriage';
 BEGIN
  PERFORM public.vippro2_add_relative(f,'child',c,NULL,ARRAY[m],'biological_child','');
  RAISE EXCEPTION 'accepted third parent';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'relationshipTooManyParents' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.relationships WHERE person_b=c)<>2 THEN RAISE EXCEPTION 'existing parent overwritten'; END IF;
 d:=public.vippro2_add_relative(f,'child',NULL,'{"full_name":"V2 Unknown other parent","gender":"female"}','{}','biological_child','');
 IF (SELECT count(*) FROM public.relationships WHERE person_b=d)<>1 THEN RAISE EXCEPTION 'unknown parent not respected'; END IF;
 PERFORM public.vippro2_add_relative(f,'child',d,NULL,ARRAY[m],'biological_child','');
 IF (SELECT count(*) FROM public.relationships WHERE person_b=d)<>2 THEN RAISE EXCEPTION 'cannot complete second parent'; END IF;
 RAISE NOTICE 'PASS existing parent protected, unknown other parent, complete missing parent';
 n:=public.vippro2_set_child_orders(f,jsonb_build_array(jsonb_build_object('id',a,'old',1,'order',2),jsonb_build_object('id',b,'old',2,'order',1)));
 IF n<>2 OR (SELECT birth_order FROM public.persons WHERE id=a)<>2 THEN RAISE EXCEPTION 'swap failed'; END IF;
 BEGIN
  PERFORM public.vippro2_set_child_orders(f,jsonb_build_array(jsonb_build_object('id',a,'old',1,'order',3)));
  RAISE EXCEPTION 'accepted stale';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip2StaleOrder' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.vippro2_set_child_orders(f,jsonb_build_array(jsonb_build_object('id',a,'old',2,'order',1)));
  RAISE EXCEPTION 'accepted duplicate';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip2DuplicateOrder' THEN RAISE; END IF; END;
 IF (SELECT birth_order FROM public.persons WHERE id=a)<>2 THEN RAISE EXCEPTION 'failed order changed'; END IF;
 BEGIN
  UPDATE public.persons SET birth_order=1 WHERE id=a;
  SET CONSTRAINTS vippro2_order_guard IMMEDIATE;
  RAISE EXCEPTION 'accepted direct duplicate';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vip2DuplicateOrder' THEN RAISE; END IF; END;
 IF (SELECT birth_order FROM public.persons WHERE id=a)<>2 THEN RAISE EXCEPTION 'direct duplicate changed'; END IF;
 RAISE NOTICE 'PASS atomic order swap, stale/duplicate rejection, direct editor validation';
 INSERT INTO public.persons(full_name,gender,birth_year) VALUES('V2 Parentless Anchor','male',1980) RETURNING id INTO root;
 SELECT count(*) INTO before_count FROM public.persons;
 INSERT INTO public.vippro_sibling_drafts(anchor_id,proposed,relation_label) VALUES(root,'{"full_name":"V2 Proposed Sister","gender":"female","birth_year":1985,"birth_order":2}','younger_sister') RETURNING id INTO draft;
 IF (SELECT count(*) FROM public.persons)<>before_count THEN RAISE EXCEPTION 'draft made graph person'; END IF;
 BEGIN
  PERFORM public.vippro2_add_relative(root,'sibling',NULL,'{"full_name":"V2 Impossible Sibling","gender":"female","birth_year":1901}','{}','biological_child','',false,false,'[{"kind":"father","new":{"full_name":"V2 Rollback Father","gender":"male","birth_year":1950}}]',draft);
  RAISE EXCEPTION 'accepted bad sibling';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'relationshipChildOlderThanParent' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.persons WHERE full_name='V2 Rollback Father') OR NOT EXISTS(SELECT 1 FROM public.vippro_sibling_drafts WHERE id=draft) THEN RAISE EXCEPTION 'rollback not atomic'; END IF;
 sib:=public.vippro2_add_relative(root,'sibling',NULL,'{"full_name":"V2 Proposed Sister","gender":"female","birth_year":1985,"birth_order":2}','{}','biological_child','',false,false,'[{"kind":"father","new":{"full_name":"V2 Shared Father","gender":"male","birth_year":1950}},{"kind":"mother","new":{"full_name":"V2 Shared Mother","gender":"female","birth_year":1952}}]',draft);
 IF (SELECT count(*) FROM public.relationships WHERE person_b=sib)<>2 OR (SELECT count(*) FROM public.relationships WHERE person_b=root)<>2 OR EXISTS(SELECT 1 FROM public.vippro_sibling_drafts WHERE id=draft) THEN RAISE EXCEPTION 'draft completion failed'; END IF;
 INSERT INTO public.vippro_sibling_drafts(anchor_id,proposed) VALUES(root,'{"full_name":"V2 Remaining Draft","gender":"male"}') RETURNING id INTO draft2;
 RAISE NOTICE 'PASS unknown parents draft, rollback nested parents, complete two shared parents atomically';
 IF EXISTS(SELECT 1 FROM public.vippro_history) THEN RAISE EXCEPTION 'editor reads history'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000023',true);
 IF EXISTS(SELECT 1 FROM public.vippro_sibling_drafts) THEN RAISE EXCEPTION 'member reads draft'; END IF;
 BEGIN
  INSERT INTO public.vippro_sibling_drafts(anchor_id,proposed) VALUES(root,'{"full_name":"V2 Unauthorized","gender":"male"}');
  RAISE EXCEPTION 'member creates draft';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.vippro2_add_relative(root,'child',NULL,'{"full_name":"V2 Unauthorized child","gender":"male"}','{}','biological_child','');
  RAISE EXCEPTION 'member writes';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.vippro2_set_child_orders(f,jsonb_build_array(jsonb_build_object('id',a,'old',2,'order',5)));
  RAISE EXCEPTION 'member reorder';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000024',true);
 IF EXISTS(SELECT 1 FROM public.vippro_sibling_drafts) THEN RAISE EXCEPTION 'inactive editor sees draft'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000021',true);
 IF NOT EXISTS(SELECT 1 FROM public.vippro_history WHERE entity='vippro_sibling_drafts' AND actor_role='editor') THEN RAISE EXCEPTION 'draft audit missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vippro_sibling_drafts WHERE id=draft2) THEN RAISE EXCEPTION 'admin cannot read draft'; END IF;
 RAISE NOTICE 'PASS member/inactive denial, admin audit and draft';
END $$;
ROLLBACK;
