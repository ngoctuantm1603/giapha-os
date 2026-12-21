-- VIP PRO 2.0: family-entry transactions, recoverable sibling drafts and explicit birth order.
CREATE TABLE IF NOT EXISTS public.vippro_sibling_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 anchor_id uuid NOT NULL REFERENCES public.persons(id) ON DELETE CASCADE,
 target_id uuid REFERENCES public.persons(id) ON DELETE CASCADE,
 proposed jsonb,
 relation_label text NOT NULL DEFAULT 'sibling' CHECK (relation_label IN ('sibling','older_brother','older_sister','younger_brother','younger_sister')),
 relationship_type public.relationship_type_enum NOT NULL DEFAULT 'biological_child' CHECK (relationship_type IN ('biological_child','adopted_child')),
 note text NOT NULL DEFAULT '' CHECK (length(note)<=1000),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((target_id IS NULL) <> (proposed IS NULL)),
 CHECK (target_id IS DISTINCT FROM anchor_id),
 CHECK (proposed IS NULL OR (jsonb_typeof(proposed)='object' AND coalesce(length(btrim(proposed->>'full_name')),0) BETWEEN 1 AND 200 AND coalesce(proposed->>'gender','') IN ('male','female','other')))
);
ALTER TABLE public.vippro_sibling_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vippro_sibling_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vippro_sibling_drafts TO authenticated;
DROP POLICY IF EXISTS vippro_draft_edit ON public.vippro_sibling_drafts;
CREATE POLICY vippro_draft_edit ON public.vippro_sibling_drafts FOR ALL TO authenticated
 USING (public.is_admin() OR public.is_editor())
 WITH CHECK (public.is_admin() OR public.is_editor());
REVOKE INSERT, UPDATE ON public.vippro_sibling_drafts FROM authenticated;
GRANT INSERT(anchor_id,target_id,proposed,relation_label,relationship_type,note), UPDATE(target_id,proposed,relation_label,relationship_type,note) ON public.vippro_sibling_drafts TO authenticated;
DROP TRIGGER IF EXISTS vippro_audit ON public.vippro_sibling_drafts;
CREATE TRIGGER vippro_audit AFTER INSERT OR UPDATE OR DELETE ON public.vippro_sibling_drafts FOR EACH ROW EXECUTE FUNCTION private.vippro_audit();

-- Known parent *links*, including type. Empty/partial groups stay distinct.
CREATE OR REPLACE FUNCTION private.vippro2_parent_key(pid uuid) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(string_agg(r.person_a::text || ':' || r.type::text, ',' ORDER BY r.person_a,r.type),'')
 FROM public.relationships r WHERE r.person_b=pid AND r.type IN ('biological_child','adopted_child')
$$;
REVOKE ALL ON FUNCTION private.vippro2_parent_key(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.vippro2_parent_key(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.vippro2_check_order(pid uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE key text; pos int;
BEGIN
 SELECT birth_order INTO pos FROM public.persons WHERE id=pid;
 IF pos IS NULL THEN RETURN; END IF;
 IF pos<1 THEN RAISE EXCEPTION 'relationshipInvalidBirthOrder'; END IF;
 key:=private.vippro2_parent_key(pid);
 IF key<>'' AND EXISTS (
  SELECT 1 FROM public.persons p WHERE p.id<>pid AND p.birth_order=pos
   AND private.vippro2_parent_key(p.id)=key
 ) THEN RAISE EXCEPTION 'vip2DuplicateOrder'; END IF;
END $$;
REVOKE ALL ON FUNCTION private.vippro2_check_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.vippro2_check_order(uuid) TO authenticated;

-- Wrapper reuses the v1 validation (cycles, dates, duplicate names, gender).
-- Each operation is atomic, including adding previously unknown shared parents.
CREATE OR REPLACE FUNCTION public.vippro2_add_relative(
 p_anchor uuid,p_kind text,p_target uuid,p_new jsonb,p_parent_ids uuid[],
 p_type public.relationship_type_enum,p_note text,p_allow_duplicate boolean DEFAULT false,
 p_accept_warning boolean DEFAULT false,p_extra_parents jsonb DEFAULT '[]'::jsonb,p_draft uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 ids uuid[]:=coalesce(p_parent_ids,ARRAY[]::uuid[]);
 extras jsonb:=coalesce(p_extra_parents,'[]'::jsonb);
 x jsonb; extra_id uuid; result_id uuid; old_type public.relationship_type_enum; other_id uuid;
 other_gender text; anchor_gender text; parent_kind text; did_write boolean:=false; draft public.vippro_sibling_drafts%ROWTYPE;
BEGIN
 IF NOT (public.is_admin() OR public.is_editor()) THEN RAISE EXCEPTION 'accessDenied'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('father','mother','spouse','child','sibling') OR (p_target IS NULL)=(p_new IS NULL)
 OR p_type IS NULL OR p_type NOT IN ('biological_child','adopted_child') OR jsonb_typeof(extras)<>'array'
 OR jsonb_array_length(extras)>2 OR cardinality(ids)>2 OR cardinality(ids)<>(SELECT count(DISTINCT v) FROM unnest(ids) v)
 THEN RAISE EXCEPTION 'invalidProfile'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('giapha_vippro_family_entry'));
 LOCK TABLE public.relationships IN SHARE ROW EXCLUSIVE MODE;
 SELECT gender::text INTO STRICT anchor_gender FROM public.persons WHERE id=p_anchor;
 IF p_target=p_anchor THEN RAISE EXCEPTION 'relationshipSelfLink'; END IF;
 IF p_draft IS NOT NULL THEN
  SELECT * INTO STRICT draft FROM public.vippro_sibling_drafts WHERE id=p_draft FOR UPDATE;
  IF p_kind<>'sibling' OR draft.anchor_id<>p_anchor THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
 END IF;
 IF p_kind='sibling' THEN
  -- Each extra row explicitly identifies a parent shared by anchor and sibling.
  FOR x IN SELECT value FROM jsonb_array_elements(extras) LOOP
   IF x->>'kind' NOT IN ('father','mother') OR x->>'kind' IS NULL OR
     ((nullif(x->>'target_id','') IS NULL)=(nullif(x->'new','null'::jsonb) IS NULL)) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
   extra_id:=nullif(x->>'target_id','')::uuid;
   IF extra_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.relationships r WHERE r.person_a=extra_id AND r.person_b=p_anchor AND r.type IN ('biological_child','adopted_child')) THEN
    NULL; -- known shared parent, no duplicate link.
   ELSE
    extra_id:=public.vippro_add_relative(p_anchor,x->>'kind',extra_id,nullif(x->'new','null'::jsonb),ARRAY[]::uuid[],
      coalesce(nullif(x->>'anchor_type','')::public.relationship_type_enum,'biological_child'),'',false,p_accept_warning);
   END IF;
   IF NOT extra_id=ANY(ids) THEN ids:=array_append(ids,extra_id); END IF;
  END LOOP;
  result_id:=public.vippro_add_relative(p_anchor,p_kind,p_target,p_new,ids,p_type,p_note,p_allow_duplicate,p_accept_warning);
  PERFORM private.vippro2_check_order(p_anchor);
  PERFORM private.vippro2_check_order(result_id);
 ELSIF p_kind='child' THEN
  IF cardinality(ids)+jsonb_array_length(extras)>1 OR p_anchor=ANY(ids) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
  -- Do not treat marriage as proof of parentage: explicit selection on UI.
  IF p_target IS NOT NULL THEN
   SELECT type INTO old_type FROM public.relationships WHERE person_a=p_anchor AND person_b=p_target AND type IN ('biological_child','adopted_child') LIMIT 1;
  END IF;
  IF old_type IS NOT NULL THEN
   IF old_type<>p_type THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
   result_id:=p_target;
  ELSE
   result_id:=public.vippro_add_relative(p_anchor,'child',p_target,p_new,ARRAY[]::uuid[],p_type,p_note,p_allow_duplicate,p_accept_warning);
   did_write:=true;
  END IF;
  IF cardinality(ids)=1 THEN
   other_id:=ids[1];
   SELECT gender::text INTO STRICT other_gender FROM public.persons WHERE id=other_id;
   SELECT type INTO old_type FROM public.relationships WHERE person_a=other_id AND person_b=result_id AND type IN ('biological_child','adopted_child') LIMIT 1;
   IF old_type IS NULL THEN
    parent_kind:=CASE WHEN other_gender='female' OR (other_gender='other' AND anchor_gender='male') THEN 'mother' ELSE 'father' END;
    PERFORM public.vippro_add_relative(result_id,parent_kind,other_id,NULL,ARRAY[]::uuid[],p_type,'',false,p_accept_warning);
    did_write:=true;
   ELSIF old_type<>p_type THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
  ELSIF jsonb_array_length(extras)=1 THEN
   x:=extras->0;
   IF x->>'kind' NOT IN ('father','mother') OR x->>'kind' IS NULL OR x->'new' IS NULL OR x->'new'='null'::jsonb THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
   PERFORM public.vippro_add_relative(result_id,x->>'kind',NULL,x->'new',ARRAY[]::uuid[],p_type,'',false,p_accept_warning);
   did_write:=true;
  END IF;
  IF NOT did_write THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
  PERFORM private.vippro2_check_order(result_id);
 ELSE
  IF jsonb_array_length(extras)<>0 THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
  result_id:=public.vippro_add_relative(p_anchor,p_kind,p_target,p_new,ids,p_type,p_note,p_allow_duplicate,p_accept_warning);
  IF p_kind IN ('father','mother') THEN PERFORM private.vippro2_check_order(p_anchor); END IF;
 END IF;
 IF p_draft IS NOT NULL THEN DELETE FROM public.vippro_sibling_drafts WHERE id=p_draft; END IF;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.vippro2_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vippro2_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean,jsonb,uuid) TO authenticated;

-- Change the explicit ranks as one transaction, with optimistic old-value check.
CREATE OR REPLACE FUNCTION public.vippro2_set_child_orders(p_parent uuid,p_updates jsonb) RETURNS int
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE x jsonb; pid uuid; old_pos int; new_pos int; n int:=0;
BEGIN
 IF NOT (public.is_admin() OR public.is_editor()) THEN RAISE EXCEPTION 'accessDenied'; END IF;
 IF jsonb_typeof(p_updates)<>'array' OR jsonb_array_length(p_updates) NOT BETWEEN 1 AND 1000
 OR jsonb_array_length(p_updates)<>(SELECT count(DISTINCT z->>'id') FROM jsonb_array_elements(p_updates) z) THEN RAISE EXCEPTION 'invalidProfile'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('giapha_vippro_family_entry'));
 LOCK TABLE public.relationships IN SHARE ROW EXCLUSIVE MODE;
 FOR x IN SELECT value FROM jsonb_array_elements(p_updates) LOOP
  pid:=(x->>'id')::uuid;
  IF NOT (x ? 'old' AND x ? 'order') OR NOT EXISTS(SELECT 1 FROM public.relationships WHERE person_a=p_parent AND person_b=pid AND type IN ('biological_child','adopted_child')) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
  SELECT birth_order INTO STRICT old_pos FROM public.persons WHERE id=pid FOR UPDATE;
  IF old_pos IS DISTINCT FROM (x->>'old')::int THEN RAISE EXCEPTION 'vip2StaleOrder'; END IF;
  new_pos:=(x->>'order')::int;
  IF new_pos IS NOT NULL AND new_pos<1 THEN RAISE EXCEPTION 'relationshipInvalidBirthOrder'; END IF;
  IF old_pos IS DISTINCT FROM new_pos THEN
   UPDATE public.persons SET birth_order=new_pos WHERE id=pid;
   n:=n+1;
  END IF;
 END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(p_updates) LOOP
  PERFORM private.vippro2_check_order((x->>'id')::uuid);
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.vippro2_set_child_orders(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vippro2_set_child_orders(uuid,jsonb) TO authenticated;
-- Also protect the original full-profile editor when it changes a rank.
-- Deferred to allow legitimate swaps within one transaction.
CREATE OR REPLACE FUNCTION private.vippro2_order_trigger() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM private.vippro2_check_order(NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.vippro2_order_trigger() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS vippro2_order_guard ON public.persons;
CREATE CONSTRAINT TRIGGER vippro2_order_guard AFTER UPDATE ON public.persons
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.birth_order IS DISTINCT FROM NEW.birth_order)
 EXECUTE FUNCTION private.vippro2_order_trigger();
NOTIFY pgrst,'reload schema';
