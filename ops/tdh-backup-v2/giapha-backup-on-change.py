#!/usr/bin/env python3
"""Gia Pha OS backup adapter for TDH Backup V2; no modification to production data."""
import datetime, fcntl, hashlib, importlib.util, json, os, pathlib, re, shutil, subprocess, tarfile, tempfile
BASE = pathlib.Path(__file__).resolve().parent
GROUP = 'giapha-os'
STATE = BASE / 'GIAPHA-VERIFIED-BASELINE.json'

def load(name, file):
    spec = importlib.util.spec_from_file_location(name, BASE / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def checked_snapshot(path):
    if not (path / 'VERIFIED').is_file():
        raise RuntimeError('snapshot restore not verified')
    subprocess.run(['sha256sum', '-c', 'SHA256SUMS'], cwd=path, check=True, stdout=subprocess.DEVNULL)
    for name in ('counts', 'digests'):
        if (path / (name + '.txt')).read_bytes() != (path / ('restored-' + name + '.txt')).read_bytes():
            raise RuntimeError('restore comparison failed')

def normalized_sql_hash(path, command=None):
    h = hashlib.sha256()
    def add(stream):
        for line in stream:
            if not re.fullmatch(rb'\\(?:un)?restrict [A-Za-z0-9]+\s*', line):
                h.update(line)
    with path.open('rb') as f:
        if command:
            with subprocess.Popen(command, stdin=f, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
                add(proc.stdout)
                if proc.wait():
                    raise RuntimeError('logical dump failed')
        else:
            add(f)
    return h.hexdigest()

def fingerprint(path):
    h = hashlib.sha256(b'giapha-v2-snapshot-format-2\0')
    for name in ('source-commit.txt', 'web-image-id.txt', 'web.env.local', 'digests.txt'):
        h.update(name.encode() + b'\0' + hashlib.sha256((path / name).read_bytes()).digest())
    h.update(normalized_sql_hash(path / 'postgres.dump', ['docker','exec','-i','giapha-db','pg_restore','-f','-']).encode())
    h.update(normalized_sql_hash(path / 'postgres-globals.sql').encode())
    # Hash content and recovery-relevant metadata; gzip/tar timestamps are not changes.
    with tarfile.open(path / 'supabase-config-and-storage.tar.gz', 'r:gz') as tf:
        for member in sorted(tf.getmembers(), key=lambda m: m.name):
            h.update(json.dumps([member.name,member.mode,member.uid,member.gid,member.type.decode(),member.linkname],separators=(',',':')).encode())
            if member.isfile():
                with tf.extractfile(member) as f:
                    for block in iter(lambda: f.read(1024*1024), b''):
                        h.update(block)
    return h.hexdigest()

def main():
    os.umask(0o077)
    web = load('giapha_v2_web', 'web-backup-on-change.py')
    b = web.b
    with (b.ROOT / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(dir=b.ROOT/'work', prefix='giapha-') as td:
            snap = pathlib.Path(td) / 'snapshot'
            subprocess.run(['bash', str(BASE/'giapha-capture.sh'), str(snap)], check=True, stdout=subprocess.DEVNULL)
            checked_snapshot(snap)
            current = fingerprint(snap)
            if STATE.exists():
                prior = json.loads(STATE.read_text())
                web.verified(GROUP, prior)
                if prior['payload_fingerprint'] == current:
                    print('GIAPHA_UNCHANGED_VERIFIED', prior['archive'], flush=True)
                    return 0
            # Use the existing V2 encryption, remote immutable upload, hash
            # validation and manifest code, only for this verified snapshot.
            def make(group, stage):
                if group != GROUP:
                    raise RuntimeError('unexpected backup group')
                shutil.copytree(snap, stage/'opt/giapha-backup')
            b.make = make
            target = b.backup(GROUP, validate_stage=lambda stage: checked_snapshot(stage/'opt/giapha-backup'))
            entry = {'archive':target.name,'archive_sha256':b.hashfile(target),
                     'payload_fingerprint':current,'source_commit':(snap/'source-commit.txt').read_text().strip(),
                     'accepted_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
                     'source':'live Gia Pha OS verified restore snapshot'}
            web.verified(GROUP, entry)
            web.atomic_write(STATE, entry)
            print('GIAPHA_CHECKPOINT_COMMITTED',target.name,flush=True)
    return 0

if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as e:
        print('GIAPHA_BACKUP_FAILED',type(e).__name__,flush=True)
        raise SystemExit(1)
