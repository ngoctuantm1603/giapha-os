-- VIP PRO: narrower editor permissions, audit history and atomic family entry.
DROP POLICY IF EXISTS "Admins and Editors can delete persons" ON public.persons;
DROP POLICY IF EXISTS "Admins can delete persons" ON public.persons;
CREATE POLICY "Admins can delete persons" ON public.persons FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert gallery" ON public.gallery_items;
CREATE POLICY "Admins can insert gallery" ON public.gallery_items FOR INSERT TO authenticated
WITH CHECK ((public.is_admin() OR public.is_editor()) AND auth.uid() = created_by);
DROP POLICY IF EXISTS "Admins can update gallery" ON public.gallery_items;
CREATE POLICY "Admins can update gallery" ON public.gallery_items FOR UPDATE TO authenticated
USING (public.is_admin() OR public.is_editor()) WITH CHECK (public.is_admin() OR public.is_editor());
DROP POLICY IF EXISTS "Admins can delete gallery" ON public.gallery_items;
CREATE POLICY "Admins can delete gallery" ON public.gallery_items FOR DELETE TO authenticated
USING (public.is_admin() OR public.is_editor());
DROP POLICY IF EXISTS "Admins can insert gallery tags" ON public.gallery_item_persons;
CREATE POLICY "Admins can insert gallery tags" ON public.gallery_item_persons FOR INSERT TO authenticated
WITH CHECK (public.is_admin() OR public.is_editor());
DROP POLICY IF EXISTS "Admins can update gallery tags" ON public.gallery_item_persons;
CREATE POLICY "Admins can update gallery tags" ON public.gallery_item_persons FOR UPDATE TO authenticated
USING (public.is_admin() OR public.is_editor()) WITH CHECK (public.is_admin() OR public.is_editor());
DROP POLICY IF EXISTS "Admins can delete gallery tags" ON public.gallery_item_persons;
CREATE POLICY "Admins can delete gallery tags" ON public.gallery_item_persons FOR DELETE TO authenticated
USING (public.is_admin() OR public.is_editor());
DROP POLICY IF EXISTS "Admins can upload gallery files" ON storage.objects;
CREATE POLICY "Admins can upload gallery files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'gallery' AND (public.is_admin() OR public.is_editor()));
DROP POLICY IF EXISTS "Admins can update gallery files" ON storage.objects;
CREATE POLICY "Admins can update gallery files" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'gallery' AND (public.is_admin() OR public.is_editor()))
WITH CHECK (bucket_id = 'gallery' AND (public.is_admin() OR public.is_editor()));
DROP POLICY IF EXISTS "Admins can delete gallery files" ON storage.objects;
CREATE POLICY "Admins can delete gallery files" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'gallery' AND (public.is_admin() OR public.is_editor()));

CREATE TABLE IF NOT EXISTS public.vippro_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_role text,
  entity text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE')),
  before_data jsonb,
  after_data jsonb
);
ALTER TABLE public.vippro_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vippro_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vippro_history TO authenticated;
DROP POLICY IF EXISTS "Admins can view VIP PRO history" ON public.vippro_history;
CREATE POLICY "Admins can view VIP PRO history" ON public.vippro_history FOR SELECT TO authenticated USING (public.is_admin());
CREATE OR REPLACE FUNCTION private.vippro_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid := auth.uid(); ar text;
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW) THEN RETURN NEW; END IF;
  SELECT role::text INTO ar FROM public.profiles WHERE id = actor;
  INSERT INTO public.vippro_history(actor_id, actor_role, entity, operation, before_data, after_data)
  VALUES (actor, ar, TG_TABLE_NAME, TG_OP,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.vippro_audit() FROM PUBLIC, anon, authenticated;
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['persons','relationships','person_details_private','gallery_items','gallery_item_persons'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS vippro_audit ON public.%I', tbl);
    EXECUTE format('CREATE TRIGGER vippro_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.vippro_audit()', tbl);
  END LOOP;
END;
$$;

-- Compare partial dates only at the precision both dates share.
CREATE OR REPLACE FUNCTION private.vippro_date_cmp(ay int, am int, ad int, byear int, bm int, bd int)
RETURNS int LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN ay IS NULL OR byear IS NULL THEN NULL WHEN ay <> byear THEN ay - byear
    WHEN am IS NULL OR bm IS NULL THEN 0 WHEN am <> bm THEN am - bm
    WHEN ad IS NULL OR bd IS NULL THEN 0 ELSE ad - bd END
$$;
GRANT EXECUTE ON FUNCTION private.vippro_date_cmp(int,int,int,int,int,int) TO authenticated;
-- Normalize Vietnamese names consistently with the accent-insensitive picker.
CREATE OR REPLACE FUNCTION private.vippro_name_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT regexp_replace(translate(lower(regexp_replace(normalize(btrim(value), NFD), '[̀-ͯ]', '', 'g')), 'đ', 'd'), '[[:space:]]+', ' ', 'g')
$$;
GRANT EXECUTE ON FUNCTION private.vippro_name_key(text) TO authenticated;
-- Security invoker: every write is still constrained by the original RLS policies.
CREATE OR REPLACE FUNCTION public.vippro_add_relative(
  p_anchor uuid, p_kind text, p_target uuid, p_new jsonb, p_parent_ids uuid[],
  p_type public.relationship_type_enum, p_note text, p_allow_duplicate boolean DEFAULT false,
  p_accept_warning boolean DEFAULT false
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  anchor public.persons%ROWTYPE; target public.persons%ROWTYPE;
  pa public.persons%ROWTYPE; ch public.persons%ROWTYPE;
  target_id uuid; parent_id uuid; child_id uuid; other_id uuid; rel_type public.relationship_type_enum;
  ids uuid[] := coalesce(p_parent_ids, ARRAY[]::uuid[]); parents uuid[]; new_name text; new_year int; new_order int;
  edges_added int := 0; existing_type public.relationship_type_enum;
  gen int; gender_value public.gender_enum; expected text;
BEGIN
  IF NOT (public.is_admin() OR public.is_editor()) THEN RAISE EXCEPTION 'accessDenied'; END IF;
  IF p_kind NOT IN ('father','mother','spouse','child','sibling') OR p_kind IS NULL
      OR (p_target IS NULL) = (p_new IS NULL) OR
      p_type NOT IN ('biological_child','adopted_child') OR p_type IS NULL THEN
    RAISE EXCEPTION 'invalidProfile';
  END IF;
  -- Serialize family-entry transactions so validation cannot race another form.
  PERFORM pg_advisory_xact_lock(hashtext('giapha_vippro_family_entry'));
  LOCK TABLE public.relationships IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO STRICT anchor FROM public.persons WHERE id = p_anchor;
  IF cardinality(ids) <> (SELECT count(DISTINCT x) FROM unnest(ids) AS x) THEN RAISE EXCEPTION 'relationshipSelfLink'; END IF;
  IF p_kind = 'child' THEN
    IF cardinality(ids) > 1 OR EXISTS (SELECT 1 FROM unnest(ids) AS x WHERE x = p_anchor OR NOT EXISTS (
      SELECT 1 FROM public.relationships r WHERE r.type = 'marriage' AND ((r.person_a=p_anchor AND r.person_b=x) OR (r.person_b=p_anchor AND r.person_a=x))
    )) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
  ELSIF p_kind = 'sibling' THEN
    IF cardinality(ids) = 0 OR cardinality(ids) > 2 OR EXISTS (SELECT 1 FROM unnest(ids) AS x WHERE NOT EXISTS (
      SELECT 1 FROM public.relationships r WHERE r.person_a=x AND r.person_b=p_anchor AND r.type IN ('biological_child','adopted_child')
    )) THEN RAISE EXCEPTION 'vipInvalidParents'; END IF;
  ELSIF cardinality(ids) <> 0 THEN RAISE EXCEPTION 'vipInvalidParents';
  END IF;
  IF p_target IS NOT NULL THEN
    SELECT * INTO STRICT target FROM public.persons WHERE id = p_target;
    target_id := target.id;
  ELSE
    new_name := btrim(p_new->>'full_name');
    new_year := nullif(p_new->>'birth_year','')::int;
    new_order := nullif(p_new->>'birth_order','')::int;
    IF new_order IS NOT NULL AND new_order<1 THEN RAISE EXCEPTION 'relationshipInvalidBirthOrder'; END IF;
    gender_value := (p_new->>'gender')::public.gender_enum;
    IF new_name IS NULL OR length(new_name) NOT BETWEEN 1 AND 200 OR gender_value IS NULL THEN RAISE EXCEPTION 'invalidProfile'; END IF;
    IF new_year IS NOT NULL AND (new_year < 1 OR new_year > extract(year from current_date)) THEN RAISE EXCEPTION 'relationshipInvalidBirthYear'; END IF;
    IF NOT p_allow_duplicate AND EXISTS (
      SELECT 1 FROM public.persons p WHERE private.vippro_name_key(p.full_name) = private.vippro_name_key(new_name)
        AND (p.birth_year IS NULL OR new_year IS NULL OR p.birth_year = new_year)
    ) THEN RAISE EXCEPTION 'vipDuplicatePerson'; END IF;
    gen := CASE p_kind WHEN 'child' THEN anchor.generation + 1 WHEN 'father' THEN nullif(anchor.generation - 1,0) WHEN 'mother' THEN nullif(anchor.generation - 1,0) ELSE anchor.generation END;
    INSERT INTO public.persons(full_name,gender,birth_year,birth_order,generation,is_in_law)
    VALUES (new_name,gender_value,new_year,new_order,CASE WHEN gen > 0 THEN gen ELSE NULL END,p_kind='spouse' AND NOT anchor.is_in_law)
    RETURNING * INTO target;
    target_id := target.id;
  END IF;
  IF target_id = p_anchor THEN RAISE EXCEPTION 'relationshipSelfLink'; END IF;
  IF p_kind IN ('father','mother') THEN
    expected := CASE p_kind WHEN 'father' THEN 'male' ELSE 'female' END;
    IF target.gender::text <> expected AND target.gender::text <> 'other' THEN RAISE EXCEPTION 'vipInvalidGender'; END IF;
  END IF;
  IF p_kind = 'spouse' THEN
    IF EXISTS(SELECT 1 FROM public.relationships r WHERE r.type='marriage' AND ((r.person_a=p_anchor AND r.person_b=target_id) OR (r.person_a=target_id AND r.person_b=p_anchor))) THEN RAISE EXCEPTION 'relationshipDuplicateSpouse'; END IF;
    IF NOT p_accept_warning AND (EXISTS(SELECT 1 FROM public.relationships r WHERE r.type IN ('biological_child','adopted_child') AND ((r.person_a=p_anchor AND r.person_b=target_id) OR (r.person_a=target_id AND r.person_b=p_anchor)))
      OR EXISTS(SELECT 1 FROM public.relationships a JOIN public.relationships b ON a.person_a=b.person_a WHERE a.person_b=p_anchor AND b.person_b=target_id AND a.type='biological_child' AND b.type='biological_child')
      OR private.vippro_date_cmp(anchor.death_year,anchor.death_month,anchor.death_day,target.birth_year,target.birth_month,target.birth_day)<0
      OR private.vippro_date_cmp(target.death_year,target.death_month,target.death_day,anchor.birth_year,anchor.birth_month,anchor.birth_day)<0)
    THEN RAISE EXCEPTION 'vipWarningMarriage'; END IF;
    INSERT INTO public.relationships(type,person_a,person_b,note) VALUES('marriage',p_anchor,target_id,nullif(p_note,''));
    edges_added := 1;
  ELSE
    IF p_kind = 'child' THEN parents := array_prepend(p_anchor,ids); child_id := target_id;
    ELSIF p_kind = 'sibling' THEN parents := ids; child_id := target_id;
    ELSE parents := ARRAY[target_id]; child_id := p_anchor; END IF;
    FOREACH parent_id IN ARRAY parents LOOP
      IF parent_id = child_id THEN RAISE EXCEPTION 'relationshipSelfLink'; END IF;
      rel_type := p_type;
      SELECT r.type INTO existing_type FROM public.relationships r WHERE r.person_a=parent_id AND r.person_b=child_id AND r.type IN ('biological_child','adopted_child') LIMIT 1;
      IF FOUND THEN
        IF existing_type <> rel_type THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
        CONTINUE; -- permits attaching a missing second parent, without duplicating the first.
      END IF;
      SELECT * INTO STRICT pa FROM public.persons WHERE id=parent_id;
      SELECT * INTO STRICT ch FROM public.persons WHERE id=child_id;
      IF rel_type='biological_child' AND ((SELECT count(DISTINCT r.person_a) FROM public.relationships r WHERE r.person_b=child_id AND r.type='biological_child')>=2
        OR (pa.gender IN ('male','female') AND EXISTS(SELECT 1 FROM public.relationships r JOIN public.persons p ON p.id=r.person_a WHERE r.person_b=child_id AND r.type='biological_child' AND p.gender=pa.gender))) THEN RAISE EXCEPTION 'relationshipTooManyParents'; END IF;
      IF EXISTS(WITH RECURSIVE descendants(id) AS (SELECT child_id UNION SELECT r.person_b FROM descendants d JOIN public.relationships r ON r.person_a=d.id WHERE r.type IN ('biological_child','adopted_child')) SELECT 1 FROM descendants WHERE id=parent_id) THEN RAISE EXCEPTION 'relationshipCycle'; END IF;
      IF private.vippro_date_cmp(ch.birth_year,ch.birth_month,ch.birth_day,pa.birth_year,pa.birth_month,pa.birth_day)<0 THEN RAISE EXCEPTION 'relationshipChildOlderThanParent'; END IF;
      IF rel_type='biological_child' AND pa.gender='female' AND private.vippro_date_cmp(pa.death_year,pa.death_month,pa.death_day,ch.birth_year,ch.birth_month,ch.birth_day)<0 THEN RAISE EXCEPTION 'relationshipMotherDiedBeforeBirth'; END IF;
      IF rel_type='biological_child' AND pa.gender='male' AND NOT p_accept_warning AND
        (CASE WHEN pa.death_month IS NULL OR pa.death_day IS NULL OR ch.birth_month IS NULL OR ch.birth_day IS NULL THEN ch.birth_year-pa.death_year>1 ELSE
        (ch.birth_year*12+ch.birth_month,ch.birth_day) > (pa.death_year*12+pa.death_month+10,pa.death_day) END) THEN RAISE EXCEPTION 'relationshipFatherDiedLongBeforeBirth'; END IF;
      INSERT INTO public.relationships(type,person_a,person_b,note) VALUES(rel_type,parent_id,child_id,nullif(p_note,''));
      edges_added := edges_added+1;
    END LOOP;
    IF edges_added=0 THEN RAISE EXCEPTION 'relationshipDuplicateParent'; END IF;
  END IF;
  gen := CASE p_kind WHEN 'child' THEN anchor.generation+1 WHEN 'father' THEN anchor.generation-1 WHEN 'mother' THEN anchor.generation-1 ELSE anchor.generation END;
  IF gen>0 AND target.generation IS NULL THEN UPDATE public.persons SET generation=gen WHERE id=target_id AND generation IS NULL; END IF;
  RETURN target_id;
END;
$$;
REVOKE ALL ON FUNCTION public.vippro_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vippro_add_relative(uuid,text,uuid,jsonb,uuid[],public.relationship_type_enum,text,boolean,boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
