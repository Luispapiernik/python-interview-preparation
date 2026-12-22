# Day 19 — Unix and Linux

> **Marked N/A — never tested, with an L2 checklist showing 0 of 2 completed.** An untested area on a scorecard is an open question, and open questions get asked next time. Your physics/HPC background means you likely know more of this than the scorecard suggests; today makes it retrievable.

---

## 1. Processes and signals

**Process states:** Running · Sleeping (interruptible `S` / uninterruptible `D`) · Stopped `T` · **Zombie `Z`** (finished, but the parent hasn't reaped its exit status).

> **The zombie question is a favourite.** "A zombie is a process that has exited but whose parent hasn't called `wait()` to collect its exit status, so the kernel keeps the entry in the process table. You can't kill a zombie — it's already dead. You either fix or kill the *parent*, at which point `init`/PID 1 adopts and reaps it. This is exactly why containers need a proper init like `tini` — if your application is PID 1 and doesn't reap children, zombies accumulate."

**Signals worth knowing:**

| Signal | Number | Behaviour |
|---|---|---|
| `SIGHUP` | 1 | Terminal closed; conventionally "reload config" for daemons |
| `SIGINT` | 2 | Ctrl-C. Catchable. |
| `SIGQUIT` | 3 | Ctrl-\, dumps core |
| `SIGKILL` | **9** | **Cannot be caught, blocked, or ignored.** Kernel kills it. No cleanup. |
| `SIGTERM` | **15** | Default of `kill`. **Catchable — polite shutdown request.** |
| `SIGSTOP`/`SIGCONT` | 19/18 | Suspend / resume; `SIGSTOP` also uncatchable |
| `SIGCHLD` | 17 | A child changed state |
| `SIGPIPE` | 13 | Wrote to a closed pipe |

> 🎯 **"SIGTERM vs SIGKILL?"** — "`SIGTERM` asks the process to shut down and can be handled, so the application flushes buffers, closes connections, and finishes in-flight requests. `SIGKILL` cannot be caught — the kernel terminates immediately with no cleanup. The correct pattern is always SIGTERM first with a grace period, then SIGKILL. That's exactly what `docker stop` does: SIGTERM, wait 10 seconds, SIGKILL. Which is why a container running its entrypoint in shell form is a problem — `sh -c` doesn't forward signals, so your app never sees the SIGTERM and always gets killed hard."

```python
import signal, sys
def handle(signum, frame):
    print("draining...")     # close connections, finish work
    sys.exit(0)
signal.signal(signal.SIGTERM, handle)
```

**Process relationships:** `fork()` duplicates, `exec()` replaces the image, `wait()` reaps. Orphans are adopted by PID 1. A **daemon** double-forks and calls `setsid()` to detach from the controlling terminal.

### File descriptors — "everything is a file"

When a process opens a file, a socket, a pipe or a listening port, the kernel gives it a small integer, a **file descriptor** (0 = stdin, 1 = stdout, 2 = stderr, then 3, 4, …). Every database connection, HTTP client connection and log file your service holds is one.

- There's a **per-process limit**: `ulimit -n` (often 1024 by default, higher in containers and systemd units). Exceed it and every `open()`/`accept()`/`connect()` fails with **`OSError: [Errno 24] Too many open files`** — the service is up but can't do anything.
- **A leak looks like a number that only grows:** `ls /proc/<pid>/fd | wc -l` (Linux) or `lsof -p <pid> | wc -l`. The usual causes are files or HTTP clients created per request and never closed — the fix is `with` blocks and shared clients (Week 2, Day 13a).
- **`/proc/<pid>/`** is the kernel's live view of a process: `fd/` (open descriptors, as symlinks to what they point at), `status` (memory, threads), `limits` (its actual limits), `cmdline`, `environ`.
- **Deleted but still open:** deleting a file only removes its name; the disk space is freed when the last descriptor closes. A log file rotated (deleted) while the app still writes to it keeps consuming space invisibly — `df` says full, `du` can't find it. `lsof +L1` lists open files with no remaining name; restarting (or signalling the app to reopen its logs) frees the space.

### Memory pressure and the OOM killer

When the machine — or a container's cgroup — runs out of memory, the kernel's **OOM killer** picks a process (usually the biggest) and sends it SIGKILL. No traceback, no cleanup: the process just disappears, the container exits with code **137** (128 + 9), and `dmesg -T | grep -i oom` (or `kubectl describe pod` → `OOMKilled`) records it. A Python service restarting every few hours with exit 137 is a memory leak until proven otherwise (Week 2, Day 12).

---

## 2. The command toolkit

**Text processing — know these fluently:**

```bash
grep -rn "pattern" .              # recursive, line numbers
grep -c / -v / -i / -E            # count / invert / ignore case / extended regex
awk '{print $2}' f                # column 2
awk -F',' '$3 > 100 {print $1}'   # CSV filter
sed 's/old/new/g' f               # substitute
sed -i.bak 's/a/b/g' f            # in-place with backup
cut -d',' -f1,3 f
sort | uniq -c | sort -rn         # ← THE frequency-count idiom. Memorise it.
tr -d '\r' < f                    # strip carriage returns
head -100 f | tail -20            # lines 81-100
jq '.items[] | .name' f.json
xargs -P 4 -n 1 cmd               # parallel execution
```

**The most-asked one-liner: "find the top 10 IPs in an access log."**
```bash
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10
```
Be able to write that without hesitating. `sort | uniq -c | sort -rn` is the pattern behind half of all log analysis.

**Files and search:**
```bash
find . -name "*.log" -mtime +7 -delete
find . -type f -size +100M -exec ls -lh {} \;
du -sh * | sort -rh | head          # what's eating disk
df -h                               # filesystem usage
lsof -i :8080                       # who has this port
lsof +D /path                       # who has files open here
lsof +L1                            # ← deleted-but-open files: the "df says full,
                                    #    du says empty" mystery
```

**Permissions:**
```
rwxr-xr-x  =  755   owner rwx, group r-x, other r-x
rw-r--r--  =  644
```
`chmod` · `chown` · `umask` · **setuid/setgid/sticky bit** (sticky on `/tmp` means only the owner can delete their files). On a directory, **`x` means "can traverse into it"**, not "execute."

**Monitoring:**
```bash
top / htop
ps aux --sort=-%mem | head
free -h                    # look at "available", not "free" — Linux caches aggressively
iostat -x 1 / vmstat 1
uptime                     # load average: 1/5/15 min. Compare to core count.
dmesg -T | tail            # kernel messages — OOM killer lands here
journalctl -u svc -f --since "1 hour ago"
strace -p PID              # syscalls — what is this process actually doing?
```

> **Load average nuance:** "Load average counts runnable *plus* uninterruptible-sleep processes on Linux, so high load with low CPU usually means I/O wait, not CPU saturation. And it's meaningful only relative to core count — load 8 on 16 cores is fine."

---

## 3. Debugging a production box — the narrative

**Q: "The server is slow. What do you do?"** — have a *sequence*, not a list of commands:

> "I'd work outside-in.
>
> **First, is it the machine or the application?** `uptime` for load average relative to core count, `top` to see whether one process dominates. `vmstat 1` splits it: high `us` is CPU-bound application work, high `sy` is kernel/syscall overhead, high `wa` is I/O wait, and high `si`/`so` means it's swapping, which is its own emergency.
>
> **If it's I/O**, `iostat -x 1` for device utilisation and await time, and `df -h`/`du -sh` for a full disk. A trap here: if `df` shows full but `du` doesn't account for it, look for deleted-but-still-open files with `lsof | grep deleted` — a log file that was rotated while a process still held the handle.
>
> **If it's memory**, `free -h` reading *available* rather than *free*, and `dmesg -T | grep -i oom` to see whether the OOM killer has been active.
>
> **If it's the network**, `ss -s` for socket summary, `ss -tn state time-wait | wc -l` for TIME_WAIT accumulation, and check whether we're hitting the file descriptor limit with `ulimit -n` and `lsof -p`.
>
> **Then narrow to the process.** `strace -p` to see what syscalls it's making — if it's spinning on `futex` that's lock contention, if it's blocked in `read` it's waiting on something external. `py-spy top --pid` for a Python service gives me a live profile without restarting it, which is the tool I'd actually reach for first in our stack.
>
> And throughout: `journalctl -u service --since` and the application logs, because the answer is often just sitting there."

**That answer demonstrates a diagnostic method, which is what's actually being tested.**

**`py-spy` deserves a specific mention** — sampling profiler that attaches to a running Python process without modifying or restarting it. `py-spy dump --pid N` gives you every thread's stack right now. It is the single best tool for "the Python service is hung in production" and mentioning it marks real experience.

---

## 4. Shell scripting

```bash
#!/usr/bin/env bash
set -euo pipefail          # ← the line that matters
IFS=$'\n\t'
```

- `-e` exit on error · `-u` error on undefined variable · `-o pipefail` a pipeline fails if *any* stage fails (without it, `false | true` succeeds).

**Always quote your variables:** `"$var"`, `"$@"` not `$@`. Unquoted variables word-split on spaces, which is the source of most shell bugs.

`$?` exit status · `$$` PID · `$@` all args · `$#` count · `${var:-default}` · `trap 'cleanup' EXIT` · `command -v x` to test availability. Redirection: `>` `>>` `2>&1` `&>` `<<<` `<(cmd)`.

---

## 5. Lab

```bash
# 1. Write and test a SIGTERM handler in Python; kill -15 vs kill -9 it.
# 2. Create a zombie deliberately (fork, don't wait) and observe it in ps.
# 3. Log analysis on any access log:
#    - top 10 IPs, top 10 URLs, count of 5xx, requests per minute
# 4. Find the 10 largest files modified in the last week.
# 5. Simulate a full disk with a deleted-open file; find it with lsof.
# 6. Profile a running Python process with py-spy without restarting it.
# 7. Write a script with set -euo pipefail, trap cleanup EXIT, and arg parsing.
# 8. Use strace to watch a Python script's file I/O.
```

---

## 6. Self-check

1. What is a zombie process? How do you get rid of one? Why does it matter in containers?
2. SIGTERM vs SIGKILL — and why does exec-form ENTRYPOINT matter?
3. What does `755` mean? What does `x` mean on a *directory*?
4. Write the top-10-frequency one-liner from memory.
5. What does `set -euo pipefail` do, clause by clause?
6. `df` says full, `du` says empty — diagnose it.
7. High load average, low CPU — what's the likely cause?
8. Why read "available" rather than "free" in `free -h`?
9. Which tool profiles a running Python process without restarting it?
10. What does `strace` tell you that logs don't?
11. What is a file descriptor, what's the error when you run out, and how do you see a leak growing?
12. A container exits with code 137 and no traceback. What happened and where do you confirm it?

**Tomorrow: networking — the other N/A.**
