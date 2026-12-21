-- VIP PRO 2.1. Explicit parent entry establishes marriage by default only
-- for an unambiguous biological father/mother pair. Never backfill globally.
CREATE OR REPLACE FUNCTION public.vippro21_add_relative(
 p_anchor uuid,p_kind text,p_target uuid,p_new jsonb,p_parent_ids uuid[],
 p_type public.relationship_type_enum,p_note text,p_allow_duplicate boolean DEFAULT false,
 p_accept_warning boolean DEFAULT false,p_extra_parents jsonb DEFAULT '[]'::jsonb,p_draft uuid DEFAULT NULL,
 p_parent_marriage text DEFAULT 'auto'
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result_id uuid; father uuid; mother uuid; married boolean:=false;
BEGIN
 IF NOT (public.is_admin() OR public.is_editor()) THEN RAISE EXCEPTION 'accessDenied'; END IF;
 IF p_parent_marriage NOT IN ('auto','yes','no') OR p_parent_marriage IS NULL THEN RAISE EXCEPTION 'invalidProfile'; END IF;
 result_id:=public.vippro2_add_relative(p_anchor,p_kind,p_target,p_new,p_parent_ids,p_type,p_note,p_allow_duplicate,p_accept_warning,p_extra_parents,p_draft);
 IF p_parent_marriage<>'no' AND ((p_kind IN ('father','mother') AND p_type='biological_child') OR
   (p_kind='sibling' AND jsonb_array_length(coalesce(p_extra_parents,'[]'::jsonb))>0)) THEN
  SELECT r.person_a INTO father FROM public.relationships r JOIN public.persons p ON p.id=r.person_a WHERE r.person_b=p_anchor AND r.type='biological_child' AND p.gender='male' LIMIT 1;
  SELECT r.person_a INTO mother FROM public.relationships r JOIN public.persons p ON p.id=r.person_a WHERE r.person_b=p_anchor AND r.type='biological_child' AND p.gender='female' LIMIT 1;
  IF father IS NOT NULL AND mother IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.relationships r WHERE r.type='marriage' AND ((r.person_a=father AND r.person_b=mother) OR (r.person_a=mother AND r.person_b=father))) THEN
   IF p_parent_marriage='auto' AND EXISTS(SELECT 1 FROM public.relationships r WHERE r.type='marriage' AND (r.person_a IN (father,mother) OR r.person_b IN (father,mother))) THEN
    RAISE EXCEPTION 'vip21MarriageConflict';
   END IF;
   -- Reuse marriage/date validation; a warning aborts the entire entry.
   PERFORM public.vippro_add_relative(father,'spouse',mother,NULL,ARRAY[]::uuid[],'biological_child','',false,p_accept_warning);
   married:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('id',result_id,'marriage_created',married);
END $$;
REVOKE ALL ON FUNCTION public.vippro21_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean,jsonb,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vippro21_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean,jsonb,uuid,text) TO authenticated;

-- One transaction per bulk row, preserving failures for correction. Additional
-- non-shared parent is linked to the sibling only, never the anchor or spouse.
CREATE OR REPLACE FUNCTION public.vippro21_add_bulk_sibling(
 p_anchor uuid,p_target uuid,p_new jsonb,p_shared uuid[],p_other uuid DEFAULT NULL,
 p_type public.relationship_type_enum DEFAULT 'biological_child',p_note text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result_id uuid; desired_order int; payload jsonb; old_type public.relationship_type_enum; other_gender text; shared_gender text;
BEGIN
 IF NOT (public.is_admin() OR public.is_editor()) THEN RAISE EXCEPTION 'accessDenied'; END IF;
 IF p_shared IS NULL OR cardinality(p_shared)<1 OR cardinality(p_shared)>2 OR
  (p_other IS NOT NULL AND (cardinality(p_shared)<>1 OR p_other=ANY(p_shared) OR p_other=p_anchor OR p_other=p_target)) OR
  (p_target IS NULL)=(p_new IS NULL) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('giapha_vippro_family_entry'));
 LOCK TABLE public.relationships IN SHARE ROW EXCLUSIVE MODE;
 IF cardinality(p_shared)<>(SELECT count(DISTINCT r.person_a) FROM public.relationships r WHERE r.person_b=p_anchor AND r.person_a=ANY(p_shared) AND r.type IN ('biological_child','adopted_child')) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
 IF p_other IS NOT NULL AND EXISTS(SELECT 1 FROM public.relationships r WHERE r.person_b=p_anchor AND r.person_a=p_other AND r.type IN ('biological_child','adopted_child')) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
 desired_order:=nullif(p_new->>'birth_order','')::int;
 payload:=CASE WHEN p_new IS NULL THEN NULL ELSE p_new-'birth_order' END;
 result_id:=public.vippro_add_relative(p_anchor,'sibling',p_target,payload,p_shared,p_type,p_note,false,false);
 IF p_other IS NOT NULL THEN
  SELECT gender::text INTO STRICT other_gender FROM public.persons WHERE id=p_other;
  SELECT gender::text INTO STRICT shared_gender FROM public.persons WHERE id=p_shared[1];
  SELECT type INTO old_type FROM public.relationships WHERE person_a=p_other AND person_b=result_id AND type IN ('biological_child','adopted_child') LIMIT 1;
  IF old_type IS NULL THEN
   PERFORM public.vippro_add_relative(result_id,CASE WHEN other_gender='female' OR (other_gender='other' AND shared_gender='male') THEN 'mother' ELSE 'father' END,p_other,NULL,ARRAY[]::uuid[],p_type,'',false,false);
  ELSIF old_type<>p_type THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
 END IF;
 -- Existing profiles retain their explicit birth order.
 IF p_new IS NOT NULL AND desired_order IS NOT NULL THEN UPDATE public.persons SET birth_order=desired_order WHERE id=result_id; END IF;
 PERFORM private.vippro2_check_order(result_id);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.vippro21_add_bulk_sibling(uuid,uuid,jsonb,uuid[],uuid,public.relationship_type_enum,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vippro21_add_bulk_sibling(uuid,uuid,jsonb,uuid[],uuid,public.relationship_type_enum,text) TO authenticated;
NOTIFY pgrst,'reload schema';
