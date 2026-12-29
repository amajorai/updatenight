# Reading container logs

`docker logs` over many days made the Docker daemon grow to 6 GB, and it did not
give the memory back until a restart. The daemon reads the log for you, so the
memory it takes is the server's, not that of your command.

The rule: only the end of one log, one read at a time. Use the script:

```sh
scripts/ops/container-logs.sh <container or swarm service> [minutes] [lines]
```

It shows the last 10 minutes, at most 200 lines. It allows at most 60 minutes and
5,000 lines, stops after 30 seconds, and refuses while another read runs or less
than 1.5 GB is free. It needs no other file, so copy it to the server as
`/usr/local/bin/container-logs`.

Without the script:

```sh
timeout 30 docker logs --since 10m --tail 200 <container>
```

- Always give `--tail`. `--since` alone still reads the log from its start, and
  Docker takes a value it does not understand, such as `-1`, as "all".
- Never `docker service logs`, `docker logs` without `--tail`, or several in a loop.
- Do not open or cut the files under `/var/lib/docker/containers`. Docker writes
  them, and other tools can break them.
- For something older, look in the error log or the database, not in here.

Docker keeps logs without a size limit by default. The limit is set in
[maintenance-window.md](maintenance-window.md).
