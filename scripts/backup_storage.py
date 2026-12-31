"""Back up Storage file bytes separately from PostgreSQL. Never print object keys."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import quote, unquote, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

PROJECT = 'ueqwzpuiuidihzhtbmvo'
ORIGIN = f'https://{PROJECT}.supabase.co/storage/v1/object/'
PUBLIC = {'product-images', 'lister-logos'}
EXPECTED = PUBLIC | {'product-images-private', 'lister-logos-private', 'refund-evidence'}
SQL = """
select json_build_object(
  'buckets', (select json_agg(json_build_object('id',id,'public',public,
    'limit',file_size_limit,'mime',allowed_mime_types) order by id) from storage.buckets),
  'objects', (select json_agg(json_build_object('key',bucket_id||'/'||name,
    'bytes',(metadata->>'size')::bigint,'mime',metadata->>'mimetype',
    'owner',owner_id,'version',version,'updated',updated_at) order by bucket_id,name)
    from storage.objects)
);
"""


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def inventory():
    url = os.environ['SUPABASE_DB_URL']
    uri = urlsplit(url)
    direct = uri.hostname == f'db.{PROJECT}.supabase.co' and uri.username == 'postgres'
    pool = (re.fullmatch(r'aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com', uri.hostname or '')
            and uri.username == f'postgres.{PROJECT}')
    check((direct or pool) and uri.scheme in ('postgres', 'postgresql') and
          uri.path == '/postgres' and uri.port in (5432, None) and not uri.fragment
          and uri.query in ('','sslmode=require','sslmode=verify-full','sslmode=verify-ca'),
          'Unexpected backup source')
    env = dict(PATH=os.environ['PATH'], PGHOST=uri.hostname, PGPORT='5432', PGDATABASE='postgres',
               PGUSER=uri.username, PGPASSWORD=unquote(uri.password or ''),
               PGSSLMODE=uri.query.removeprefix('sslmode=') or 'require',
               PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=20000')
    result = subprocess.run(['psql', '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-c', SQL],
                            env=env, capture_output=True, timeout=35, check=True)
    return json.loads(result.stdout)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError('Storage redirected the download')


def fetch(item):
    bucket, *parts = item['key'].split('/')
    check(bucket in EXPECTED and parts and all(p and p not in ('.','..') and '\\' not in p
          and not any(ord(c) < 32 for c in p) for p in parts), 'Invalid object name')
    size = item['bytes']
    check(isinstance(size, int) and 0 < size <= 52428800, 'Missing or unexpected object size')
    headers = {}
    mode = 'public'
    if bucket not in PUBLIC:
        key = os.environ.get('STORAGE_BACKUP_KEY')
        check(key, 'Private files need authorized read access')
        headers = {'apikey': key, 'Authorization': 'Bearer ' + key}
        mode = 'authenticated'
    path = '/'.join(quote(p, safe='') for p in [bucket, *parts])
    req = Request(ORIGIN + mode + '/' + path, headers=headers)
    with build_opener(NoRedirect()).open(req, timeout=30) as res:
        data = res.read(size + 1)
        check(res.status == 200 and len(data) == size, 'File length mismatch')
        if item.get('mime'):
            check(res.headers.get_content_type() == item['mime'].split(';')[0], 'File type mismatch')
    return data


def add(archive, name, data):
    info = tarfile.TarInfo(name)
    info.size = len(data)
    info.mode = 0o600
    archive.addfile(info, io.BytesIO(data))


def pack(path, read_inventory=inventory, read_file=fetch):
    before = read_inventory()
    buckets = {b['id']: b['public'] for b in before['buckets']}
    check(buckets == {b: b in PUBLIC for b in EXPECTED}, 'Unexpected bucket configuration')
    check(before['objects'], 'Refusing to certify an empty snapshot')
    if os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('REPOSITORY_VISIBILITY') != 'private':
        check(all(item['key'].split('/', 1)[0] in PUBLIC for item in before['objects']),
              'Private objects need a private backup destination')
    seen = set()
    manifest = []
    with tarfile.open(path,'x:gz') as archive:
        for item in before['objects']:
            key = item['key']
            check(key.casefold() not in seen, 'Ambiguous key')
            seen.add(key.casefold())
            data = read_file(item)
            check(len(data) == item['bytes'], 'Wrong file size')
            add(archive,key,data)
            manifest.append({**item, 'sha256': hashlib.sha256(data).hexdigest()})
        add(archive,'manifest.json',json.dumps(manifest,sort_keys=True).encode())
        add(archive,'buckets.json',json.dumps(before['buckets'],sort_keys=True).encode())
    check(before == read_inventory(), 'Files changed during backup')
    return manifest


def verify(path, manifest):
    with tarfile.open(path,'r:gz') as archive:
        expected = [i['key'] for i in manifest] + ['manifest.json','buckets.json']
        check(archive.getnames() == expected, 'Archive members differ')
        check(json.load(archive.extractfile('manifest.json')) == manifest, 'Manifest differs')
        for item in manifest:
            b = archive.extractfile(item['key']).read()
            check(hashlib.sha256(b).hexdigest() == item['sha256'], 'Hash differs')


def main():
    os.umask(0o077)
    key = os.environ.pop('BACKUP_ENCRYPTION_PASSPHRASE').encode()
    check(key and b'\n' not in key, 'Missing or unsupported backup passphrase')
    target = Path('holyhub-storage.tar.gz.gpg')
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        original, recovered = work/'source.tgz', work/'recovered.tgz'
        manifest = pack(original)
        def gpg(args):
            subprocess.run(['gpg','--batch','--no-options','--homedir',d,'--pinentry-mode',
                            'loopback','--passphrase-fd','0',*args], input=key, capture_output=True,
                           env={'PATH':os.environ['PATH']}, check=True)
        gpg(['--symmetric','--cipher-algo','AES256','--output',str(target),str(original)])
        gpg(['--decrypt','--output',str(recovered),str(target)])
        with original.open('rb') as first, recovered.open('rb') as second:
            check(hashlib.file_digest(first,'sha256').digest() ==
                  hashlib.file_digest(second,'sha256').digest(), 'Decrypted archive differs')
        verify(recovered,manifest)
        with target.open('rb') as encrypted:
            checksum = hashlib.file_digest(encrypted,'sha256').hexdigest()
        Path(str(target)+'.sha256').write_text(f'{checksum}  {target.name}\n')
    print('Storage archive decrypted and verified against the full inventory.')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        reason = str(exc) if type(exc) is ValueError and str(exc) in {
            'Private files need authorized read access','Unexpected backup source',
            'Unexpected bucket configuration','Files changed during backup',
            'Refusing to certify an empty snapshot','File type mismatch','File length mismatch',
            'Private objects need a private backup destination'
        } else type(exc).__name__
        sys.exit('Storage backup failed safely: ' + reason)
