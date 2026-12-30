"""Offline checks. No Supabase login, files or network access needed."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import backup_storage as backup


class TestStorageBackup(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'images.tar.gz'
        self.inventory = dict(
            buckets=[dict(id=b, public=b in backup.PUBLIC) for b in backup.EXPECTED],
            objects=[dict(key='product-images/fixture/photo.png', bytes=4)],
        )

    def test_verified_restore(self):
        items = backup.pack(self.path, lambda: self.inventory, lambda _: b'data')
        backup.verify(self.path, items)
        items[0]['sha256'] = '0' * 64
        with self.assertRaises(ValueError):
            backup.verify(self.path, items)

    def test_change_during_backup(self):
        responses = iter([self.inventory, dict(self.inventory, objects=[])])
        with self.assertRaisesRegex(ValueError, 'changed during backup'):
            backup.pack(self.path, lambda: next(responses), lambda _: b'data')

    def test_unexpected_bucket_visibility(self):
        self.inventory['buckets'][0]['public'] = not self.inventory['buckets'][0]['public']
        with self.assertRaisesRegex(ValueError, 'bucket configuration'):
            backup.pack(self.path, lambda: self.inventory, lambda _: b'data')

    def test_truncated_object(self):
        with self.assertRaisesRegex(ValueError, 'Wrong file size'):
            backup.pack(self.path, lambda: self.inventory, lambda _: b'x')

    @patch.dict(os.environ, {}, clear=True)
    def test_private_without_authorization(self):
        with self.assertRaisesRegex(ValueError, 'Private files'):
            backup.fetch(dict(key='lister-logos-private/fixture/logo.png', bytes=4))

    def test_unsafe_paths_and_destinations(self):
        for path in ['product-images/../escape', 'other/fixture', 'lister-logos//bad']:
            with self.assertRaisesRegex(ValueError, 'Invalid object name'):
                backup.fetch(dict(key=path, bytes=4))
        with patch.dict(os.environ, SUPABASE_DB_URL='postgres://postgres:fixture@example.invalid/postgres'):
            with self.assertRaisesRegex(ValueError, 'Unexpected backup source'):
                backup.inventory()


if __name__ == '__main__':
    unittest.main()
