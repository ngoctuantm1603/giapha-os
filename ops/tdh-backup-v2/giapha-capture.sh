#!/usr/bin/env bash
# Full application snapshot; restore and verify in an isolated temporary DB.
set -euo pipefail
umask 077
b=${1:?absolute new backup directory required}
case "$b" in /opt/giapha-backups/pre-vippro24-*|/var/backups/tdh-v2/work/giapha-*/snapshot) ;; *) echo "Unsafe backup destination" >&2; exit 1;; esac
mkdir -m700 "$b"
docker exec giapha-db pg_dump -U postgres -d postgres -Fc >"$b/postgres.dump"
docker exec giapha-db pg_dumpall -U postgres --globals-only >"$b/postgres-globals.sql"
tar -C /opt/giapha-supabase/docker --exclude=volumes/db/data --exclude='*.log' -czf "$b/supabase-config-and-storage.tar.gz" .
git -C /opt/giapha-os rev-parse HEAD >"$b/source-commit.txt"
git -C /opt/giapha-os bundle create "$b/source.bundle" --all
# The deployed checkout may be shallow; a complete working tree is recoverable without GitHub.
git -C /opt/giapha-os archive --format=tar.gz --output="$b/source-tree.tar.gz" HEAD
tar -tzf "$b/source-tree.tar.gz" >/dev/null
cp -p /opt/giapha-os/.env.local "$b/web.env.local"
docker inspect giapha-web --format '{{.Image}}' >"$b/web-image-id.txt"
cat >"$b/counts.sql" <<'SQL'
select 'persons',count(*) from public.persons union all select 'relationships',count(*) from public.relationships union all select 'profiles',count(*) from public.profiles union all select 'auth_users',count(*) from auth.users union all select 'private_details',count(*) from public.person_details_private union all select 'gallery_items',count(*) from public.gallery_items union all select 'gallery_tags',count(*) from public.gallery_item_persons union all select 'custom_events',count(*) from public.custom_events union all select 'storage_objects',count(*) from storage.objects union all select 'vippro_history',count(*) from public.vippro_history union all select 'sibling_drafts',count(*) from public.vippro_sibling_drafts;
SQL
cat >"$b/digests.sql" <<'SQL'
select 'auth_users',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by p.id),'')) from auth.users p union all
select 'storage_objects',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by p.id),'')) from storage.objects p union all
select 'persons',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by p.id),'')) from public.persons p union all
select 'relationships',md5(coalesce(string_agg(to_jsonb(r)::text,',' order by r.id),'')) from public.relationships r union all
select 'profiles',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by p.id),'')) from public.profiles p union all
select 'private',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by to_jsonb(p)::text),'')) from public.person_details_private p union all
select 'gallery',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by to_jsonb(p)::text),'')) from public.gallery_items p union all
select 'gallery_tags',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by to_jsonb(p)::text),'')) from public.gallery_item_persons p union all
select 'events',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by to_jsonb(p)::text),'')) from public.custom_events p union all
select 'history',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by p.id),'')) from public.vippro_history p union all select 'drafts',md5(coalesce(string_agg(to_jsonb(p)::text,',' order by to_jsonb(p)::text),'')) from public.vippro_sibling_drafts p;
SQL
docker exec -i giapha-db psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 <"$b/counts.sql" >"$b/counts.txt"
docker exec -i giapha-db psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 <"$b/digests.sql" >"$b/digests.txt"
docker exec -i giapha-db pg_restore --list <"$b/postgres.dump" >"$b/restore-list.txt"
tar -tzf "$b/supabase-config-and-storage.tar.gz" >/dev/null
git -C /opt/giapha-os bundle verify "$b/source.bundle" >/dev/null
(cd "$b"; sha256sum postgres.dump postgres-globals.sql supabase-config-and-storage.tar.gz source.bundle source-tree.tar.gz source-commit.txt web.env.local web-image-id.txt counts.sql counts.txt digests.sql digests.txt restore-list.txt >SHA256SUMS; sha256sum -c SHA256SUMS)

image=$(docker inspect giapha-db --format '{{.Image}}')
restore=giapha-capture-$(openssl rand -hex 6)
cleanup(){ docker rm -fv "$restore" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --name "$restore" --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" -e POSTGRES_USER=supabase_admin -e POSTGRES_DB=postgres "$image" >/dev/null
for i in $(seq 1 45); do docker exec "$restore" pg_isready -U supabase_admin >/dev/null 2>&1 && break; sleep 2; done
sleep 8
db=vippro24_$(date +%H%M%S)
docker exec "$restore" createdb -U supabase_admin -T template0 "$db"
docker exec -i "$restore" pg_restore -U supabase_admin -d "$db" --no-owner --no-privileges --exit-on-error <"$b/postgres.dump"
docker exec -i "$restore" psql -U supabase_admin -d "$db" -At -v ON_ERROR_STOP=1 <"$b/counts.sql" >"$b/restored-counts.txt"
docker exec -i "$restore" psql -U supabase_admin -d "$db" -At -v ON_ERROR_STOP=1 <"$b/digests.sql" >"$b/restored-digests.txt"
diff "$b/counts.txt" "$b/restored-counts.txt"
diff "$b/digests.txt" "$b/restored-digests.txt"
test "$(git -C /opt/giapha-os rev-parse HEAD)" = "$(cat "$b/source-commit.txt")"
echo "$db" >"$b/restore-db.txt"
touch "$b/VERIFIED"
echo "BACKUP_RESTORE_PASS $b"
cat "$b/counts.txt"
