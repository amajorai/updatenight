# Database backups

Every night at 19:00 UTC the server saves each database to its own disk and keeps
7 days. At 19:20 UTC it encrypts the files and sends them to private storage
elsewhere, which keeps 30 days. The server can only add files there. It cannot
read, change or delete them, and it does not hold the key that opens them.

## Did last night work?

```sh
ssh <server> bash -s < scripts/ops/backup-check.sh
```

It reads the two logs, needs no root and changes nothing. The last line is `OK`,
or a `PROBLEM` line says what is wrong and the exit code is 1. It reports:

- a run that failed, or that was skipped because the disk was too full (the
  backup itself calls that a success)
- a night without a run, for example because cron or the server was off
- a run that ended well but without the MongoDB or Postgres of Update Night

The check runs every morning from outside the server, so it also notices when the
server cannot be reached. It sends a message only when something is wrong.

## After a PROBLEM

1. Read the end of `/var/log/ryu-db-backup.log` or `/var/log/ryu-db-offsite.log`.
2. Fix the cause. Too little disk space: the backup needs 30 GB free.
3. **Needs yes:** run the script that failed again, `ryu-db-backup.sh` or
   `ryu-db-offsite.sh <day>` in `/usr/local/sbin`, with its output added to the
   same log. For a day that is already stored, the second one only adds what is
   missing.
4. Run the check again.

## Test restore

A backup counts only once it was restored. Do this every three months and after
every change to the backup scripts, on another machine than the server:

1. Download one night and compare the files with its `SHA256SUMS`.
2. Decrypt them where the key is. The key never goes to another machine.
3. Restore into empty databases: `mongorestore --archive --gzip --nsInclude` for
   the MongoDB file, `pg_restore` for the Postgres file.
4. Compare the number of collections, documents, tables and rows with the server.
5. Delete the decrypted files and the test databases. They hold members' data.

Write the date and the counts on #401.
