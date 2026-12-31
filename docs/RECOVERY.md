# HolyHub backup and recovery

The marketplace uses PostgreSQL for application data and Supabase Storage for image files. Keep both snapshots. The database dump by itself cannot restore missing files.

## Scheduled checks

The default branch controls the schedules. A review branch does not enable a new schedule.

- **C2 Database Backup** produces an encrypted logical dump of roles, schema and data.
- **C2 Storage Backup** checks five buckets (public product images and logos, their two private counterparts and private refund evidence) and writes their configuration and an object manifest with owner, version, content type, size and SHA-256. It downloads files over HTTPS from the expected project and compares a second inventory before accepting the snapshot. It encrypts the archive, decrypts it into temporary storage and checks the file hashes. It uploads only ciphertext and its checksum. An unexpected bucket, an ambiguous path, an object over 50 MiB or a changed inventory stops the job.
- The Storage job uses the same repository secrets for the database connection and archive passphrase as the database backup. It only needs an additional authorized read credential in `STORAGE_BACKUP_KEY` when a private object exists. The credential must work as a Supabase JWT for Storage downloads. On GitHub, private files stop the job before download unless the repository is private. Configure a private backup destination before accepting private uploads. The job fails if it cannot read a private object. Never add a credential to Git or to a support message.

GitHub keeps these artifacts for 30 days. Treat even encrypted artifacts in a public repository as publicly accessible. Keep an independently controlled encrypted copy and separate custody of a strong recovery passphrase. Replace the backup destination with private storage before collecting sensitive seller files. The two scheduled jobs run at different times. Before a release, pause writes and take matching snapshots.

## Database rehearsal

In Actions, select **C2 Restore Drill**. Choose the reviewed branch. Use **runner** for a fresh local Supabase stack on a hosted runner. **disposable** uses only the pre-approved, empty recovery project via the `RESTORE_DB_URL` secret. It must never be the project serving the website. A direct or session pooler PostgreSQL URI on port 5432 with TLS is required. The database password differs from Supabase dashboard sign-in.

The drill selects a successful main-branch backup, verifies the encrypted archive and loads it inside a transaction. It checks application records and policies, emits aggregate fingerprints, rolls back, and checks that the test target is empty again. Compare the catalogue, user and storage results with the source at snapshot time. A successful job alone does not establish a match. Check managed Auth, role settings, external hooks, signed URLs and integration settings separately.

## Image rehearsal

Verify the encrypted checksum against an independent copy. Decrypt into a restricted temporary directory using GPG's secure prompt. Inspect the archive members before extracting. Check the hash and byte count of every file against `manifest.json`. Read `buckets.json` for the original bucket settings. Older local public-only archives may have the manifest alone.

Use an empty, isolated Supabase Storage instance. Restore each file through the Storage API at its original bucket and path, with overwrite disabled. Preserve access policies, content types and ownership. Never write directly to the Storage metadata tables to manufacture a file. Re-download every object and compare its bytes, check the application references in both directions and verify private access using an owner, another seller and a guest. Test public files only after verifying that they are intended to be public. If a comparison fails, stop the release and preserve the original backups.

Run `python3 scripts/test_backup_storage.py` for the offline snapshot checks. These checks do not use live credentials or substitute for a recovery rehearsal.
