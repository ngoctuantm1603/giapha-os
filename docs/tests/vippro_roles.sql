\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id, email, raw_app_meta_data,raw_user_meta_data) VALUES
('00000000-0000-4000-8000-000000000001','admin@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000002','editor@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000003','member@vippro.invalid','{}','{}'),
('00000000-0000-4000-8000-000000000004','inactive@vippro.invalid','{}','{}');
UPDATE public.profiles SET role='admin',is_active=true WHERE id='00000000-0000-4000-8000-000000000001';
UPDATE public.profiles SET role='editor',is_active=true WHERE id='00000000-0000-4000-8000-000000000002';
UPDATE public.profiles SET role='member',is_active=true WHERE id='00000000-0000-4000-8000-000000000003';
UPDATE public.profiles SET role='editor',is_active=false WHERE id='00000000-0000-4000-8000-000000000004';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.persons(id,full_name,gender,birth_year) VALUES
('10000000-0000-4000-8000-000000000001','Test Father','male',1960),
('10000000-0000-4000-8000-000000000002','Test Mother','female',1962),
('10000000-0000-4000-8000-000000000003','Test Child','male',1990),
('10000000-0000-4000-8000-000000000004','Test Unlinked','female',1995);
SELECT public.vippro_add_relative('10000000-0000-4000-8000-000000000001','spouse','10000000-0000-4000-8000-000000000002',null,'{}','biological_child','');
SELECT public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child','10000000-0000-4000-8000-000000000003',null,'{}','biological_child','');
SELECT public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child','10000000-0000-4000-8000-000000000003',null,ARRAY['10000000-0000-4000-8000-000000000002']::uuid[],'biological_child','');
DO $$
BEGIN
 IF (SELECT count(*) FROM public.relationships WHERE person_b='10000000-0000-4000-8000-000000000003')<>2 THEN RAISE EXCEPTION 'missing/duplicate parent links'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vippro_history WHERE actor_role='admin' AND operation='INSERT') THEN RAISE EXCEPTION 'missing admin audit'; END IF;
 RAISE NOTICE 'PASS existing spouse, existing child, attach missing mother';
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$
DECLARE before_count int; new_id uuid; affected int; gallery_id uuid;
BEGIN
 SELECT count(*) INTO before_count FROM public.persons;
 new_id:=public.vippro_add_relative('10000000-0000-4000-8000-000000000003','sibling',null,'{"full_name":"Test Sibling","gender":"female","birth_year":1997}',ARRAY['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002']::uuid[],'biological_child','');
 IF (SELECT count(*) FROM public.relationships WHERE person_b=new_id)<>2 THEN RAISE EXCEPTION 'sibling failed'; END IF;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child',null,'{"full_name":"Impossible child","gender":"male","birth_year":1900}','{}','biological_child','');
   RAISE EXCEPTION 'accepted invalid date';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'relationshipChildOlderThanParent' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.persons)<>before_count+1 THEN RAISE EXCEPTION 'orphan profile'; END IF;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000003','child','10000000-0000-4000-8000-000000000001',null,'{}','biological_child','');
   RAISE EXCEPTION 'accepted cycle';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'relationshipCycle' THEN RAISE; END IF; END;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child',null,'{"full_name":"Test Child","gender":"male","birth_year":1990}','{}','biological_child','');
   RAISE EXCEPTION 'accepted duplicate profile';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vipDuplicatePerson' THEN RAISE; END IF; END;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000004','mother','10000000-0000-4000-8000-000000000003',null,'{}','biological_child','');
   RAISE EXCEPTION 'accepted wrong gender';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'vipInvalidGender' THEN RAISE; END IF; END;
 DELETE FROM public.persons WHERE id='10000000-0000-4000-8000-000000000004';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'editor deleted person'; END IF;
 UPDATE public.persons SET full_name='Test Edited' WHERE id='10000000-0000-4000-8000-000000000004';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'editor cannot edit'; END IF;
 INSERT INTO public.gallery_items(title,image_url,created_by) VALUES('Test gallery','test-only.png',auth.uid()) RETURNING id INTO gallery_id;
 INSERT INTO public.gallery_item_persons(gallery_item_id,person_id) VALUES(gallery_id,new_id);
 UPDATE public.gallery_items SET title='Test gallery edited' WHERE id=gallery_id;
 DELETE FROM public.gallery_items WHERE id=gallery_id;
 IF EXISTS(SELECT 1 FROM public.gallery_items WHERE id=gallery_id) THEN RAISE EXCEPTION 'editor cannot delete gallery'; END IF;
 IF EXISTS(SELECT 1 FROM public.vippro_history) THEN RAISE EXCEPTION 'editor viewed history'; END IF;
 RAISE NOTICE 'PASS editor sibling, rollback invalid date, cycle, duplicates, gender, delete denial, edit, gallery and private audit';
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
DO $$
DECLARE affected int;
BEGIN
 IF (SELECT count(*) FROM public.persons)<4 THEN RAISE EXCEPTION 'member cannot read'; END IF;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child',null,'{"full_name":"Unauthorized","gender":"male"}','{}','biological_child','');
   RAISE EXCEPTION 'member created profile';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 UPDATE public.persons SET full_name='Unauthorized' WHERE id='10000000-0000-4000-8000-000000000004';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'member edited'; END IF;
 BEGIN
   INSERT INTO public.gallery_items(title,image_url,created_by) VALUES('Not allowed','x',auth.uid());
   RAISE EXCEPTION 'member wrote gallery';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.vippro_history) THEN RAISE EXCEPTION 'member viewed history'; END IF;
 RAISE NOTICE 'PASS member read, write denial, gallery denial, audit denial';
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.persons) THEN RAISE EXCEPTION 'inactive editor read'; END IF;
 BEGIN
   PERFORM public.vippro_add_relative('10000000-0000-4000-8000-000000000001','child',null,'{"full_name":"Unauthorized","gender":"male"}','{}','biological_child','');
   RAISE EXCEPTION 'inactive editor write';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'accessDenied' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS inactive editor denied';
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE affected int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.vippro_history WHERE actor_role='editor' AND operation='UPDATE' AND before_data->>'full_name'='Test Unlinked' AND after_data->>'full_name'='Test Edited') THEN RAISE EXCEPTION 'missing actor/before/after'; END IF;
 DELETE FROM public.persons WHERE id='10000000-0000-4000-8000-000000000004';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'admin cannot delete'; END IF;
 RAISE NOTICE 'PASS admin audit actor and before/after, admin delete';
END $$;
ROLLBACK;
