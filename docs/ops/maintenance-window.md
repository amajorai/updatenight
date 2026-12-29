# One maintenance window: Docker restart, Postgres and MongoDB

Three jobs, one interruption (#299, #240, #241):

- Docker holds gigabytes of memory after large log reads. A restart frees them.
- Postgres warns that its text sorting rules changed under it: a loose image tag
  brought another system library. Its text indexes must be rebuilt.
- MongoDB is on a loose tag too, so any restart can bring another version.

**The whole plan needs yes.** Every service on the server is down for a few
minutes, so tell the owners of the other services the time. Do not start with a
release or the ingestion job running. Keep every file below outside the repository.

## Before, no interruption

1. Write down what runs now. Pin exactly this, not something newer. Do it for
   both database containers:

   ```sh
   docker inspect -f '{{.Config.Image}}' <container>
   docker image inspect -f '{{json .RepoDigests}}' "$(docker inspect -f '{{.Image}}' <container>)"
   docker exec <postgres> psql -U <user> -d <db> -Atc 'SHOW server_version' \
     -c "SELECT extversion FROM pg_extension WHERE extname = 'vector'"
   docker exec <mongo> mongod --version
   ```

   The pin is `name:<exact version>@sha256:<digest>`, for example
   `mongo:7.0.x@sha256:...`. `docker pull` it now: it must say that the image is
   up to date.

2. Dump both, and copy the files to another machine.

   ```sh
   umask 077
   docker exec <postgres> pg_dump -U <user> -Fc <db> > pg.dump
   docker exec -i <postgres> pg_restore --list < pg.dump | tail -3
   docker exec -it <mongo> mongodump --username <admin> --authenticationDatabase admin \
     --archive=/tmp/mongo.archive.gz --gzip     # asks for the password
   docker cp <mongo>:/tmp/mongo.archive.gz . && docker exec <mongo> rm /tmp/mongo.archive.gz
   gzip -t mongo.archive.gz
   ```

3. Rebuild the Postgres indexes at a quiet hour. Reads and writes go on. **Rebuild
   first, refresh second:** the refresh only silences the warning, Postgres does
   not check that you rebuilt.

   ```sh
   docker exec -it <postgres> psql -U <user> -d <db>
   ```

   ```sql
   REINDEX (VERBOSE) DATABASE CONCURRENTLY <db>;
   -- Must give no rows. After a failure: drop an index ending in _ccnew and
   -- rebuild again; only drop one ending in _ccold.
   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
   ALTER DATABASE <db> REFRESH COLLATION VERSION;
   ALTER DATABASE postgres REFRESH COLLATION VERSION;
   ALTER DATABASE template1 REFRESH COLLATION VERSION;
   -- The two versions must be equal
   SELECT datname, datcollversion, pg_database_collation_actual_version(oid) FROM pg_database;
   ```

   If the rebuild says that a unique value is there twice, stop: do not refresh,
   and look at those rows first. Any other database of ours in this Postgres
   needs the same rebuild before its refresh.

4. Limit the size of logs. Copy `/etc/docker/daemon.json` to
   `/etc/docker/daemon.json.before` if it exists, and add this to what is in it:

   ```json
   { "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
   ```

   `dockerd --validate --config-file=/etc/docker/daemon.json` must say OK.

5. Keep the numbers and a trace of what holds the memory. The restart wipes them.
   The journal names the file of the trace: copy it away.

   ```sh
   free -m; ps -o rss,etime,cmd -C dockerd
   kill -USR1 "$(pidof dockerd)"   # writes a stack trace, does not stop Docker
   journalctl -u docker -n 50 --no-pager | grep -i stack
   docker service ls               # write down the replicas of every service
   ```

## During

Stop our services, web first. Pin the databases while nothing runs, so two
containers never open the same data files.

```sh
docker service scale <web>=0 <server>=0
docker service scale <postgres>=0 <mongo>=0
docker service update --detach --image '<postgres pin>' <postgres>
docker service update --detach --image '<mongo pin>' <mongo>
systemctl restart docker
docker node ls                    # Ready
docker service scale <postgres>=1 <mongo>=1
# Both accept connections? Then:
docker service scale <server>=1 <web>=1
docker service ls                 # the same replicas as before
```

Put the same two pins in the Dokploy settings of the databases, saved without a
deploy. Otherwise the next deploy there brings the loose tag back.

## After

- [ ] `https://api.updatenight.com/ping` answers, `/version` is the same commit.
- [ ] Sign in, open a tool, and search: the same results as before.
- [ ] Both databases run the version you wrote down, and a new `psql` connection
      gives no collation warning.
- [ ] `docker inspect -f '{{json .HostConfig.LogConfig}}' <container>` shows the
      limit. It counts only for new containers: `docker service update --force
      <service>` makes a new one, for a database only in a window.
- [ ] The other services on the server are back.
- [ ] `free -m`: about 3 GB more available than before. Write down the size of
      `dockerd` once a day for a week. The restart does not cure the growth; the
      log rule in [container-logs.md](container-logs.md) prevents the known cause.

## Undo

- Docker does not start: put `daemon.json.before` back (or delete the new file),
  `systemctl reset-failed docker`, `systemctl start docker`. A reboot is the last step.
- A database does not start: scale it to 0, set the old image name again with
  `docker service update --detach --image`, scale it to 1. The version is the
  same, so the data files fit.
- Data is damaged: stop the server and web app, then restore the dumps into empty
  databases with `pg_restore` and `mongorestore --archive --gzip`. Needs its own yes.
- The index rebuild needs no undo.

## Later: update a database on purpose

Read the release notes, stay in the same major version, dump, `docker pull` the
new exact version, then scale to 0, set the pin, scale to 1. One restart. Check
sign-in, a tool page and search, and write the new version in the issue.
