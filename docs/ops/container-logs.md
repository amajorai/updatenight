# Reading container logs

On 28 Dec 2026 the Docker daemon held 6 GB while four `docker service logs` reads
ran together, and the server ran out of memory. With `docker service logs` the
daemon reads faster than your command takes the lines, and keeps the rest in its
own memory. That is the server's memory, not that of your command.

Measured on a test machine with Docker 29.9.2 and one log of 234 MB (daemon memory
before, and at most during the read):

| Read | Before | At most |
| --- | --- | --- |
| `docker logs --tail 200` | 128 MB | 128 MB |
| `docker logs`, whole log, slow reader | 128 MB | 128 MB |
| `docker service logs`, one, fast reader | 118 MB | 162 MB |
| `docker service logs`, one, slow reader | 130 MB | 588 MB |
| `docker service logs`, two, slow readers | 120 MB | 1,203 MB |
| `docker service logs`, three together | 120 MB | 1,512 MB |

A pipe into `grep`, or a read over SSH, can be a slow reader. A whole `docker logs`
does not fill the daemon, but it still reads the whole file from the disk.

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
