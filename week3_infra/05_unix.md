# Day 19 — Unix and Linux

> **Marked N/A — never tested, with an L2 checklist showing 0 of 2 completed.** An untested area on a scorecard is an open question, and open questions get asked next time. Your physics/HPC background means you likely know more of this than the scorecard suggests; today makes it retrievable.

**What you need before starting.** `foundations/01_how_computers_run_programs.md` §2–§3 (kernel, system calls, processes). The three ideas you need are repeated here in a sentence each.

**Where to type the commands.** You need Linux. On a Mac, use a container, because macOS has other versions of these tools and no `/proc`:

```bash
docker run -it --rm --name box --cap-add SYS_PTRACE python:3.14 bash
apt-get update && apt-get install -y procps lsof strace jq iproute2 sysstat     # inside the container
```

(The systemd commands in §1.4 need a full Linux machine; a container has no systemd.) `-it` gives you an interactive terminal, `--rm` deletes the container when you leave, and `--cap-add SYS_PTRACE` allows debugging tools to look into other processes. For a second terminal in the same container: `docker exec -it box bash`.

The outputs in this chapter come from real runs on Linux, unless they are marked as illustrative. Some are shortened, and user and folder names are replaced. Your process numbers will differ.

**How to study it.** Two sittings: §1–§2, then §3–§5.

---

## 1. Processes and signals

### 1.1 What a process is and how it is born

A **process** is a running program: its own memory, at least one thread, a table of open files, a user, and a number called the **PID** (process ID). The **kernel** is the core of the operating system; programs ask it for everything through **system calls**.

A new process appears in two steps, and this surprises most people:

1. **`fork()`** duplicates the current process. Now two almost identical processes run the same code. The original is the **parent**, the copy is the **child**.
2. **`exec()`** replaces the program inside a process by another one. The PID stays.

Later the parent calls **`wait()`** to learn how the child ended.

This is what happens each time you type a command in a shell. `strace` prints the system calls of a program. Here it watches `bash` running `ls` (shortened):

```text
$ strace -f -e trace=process bash -c '/bin/ls /etc/hostname; echo done'
execve("/usr/bin/bash", ["bash", "-c", "/bin/ls /etc/hostname; echo done"], …) = 0
clone(…) = 32                                       ← fork: a child with PID 32
[pid    31] wait4(-1, …                             ← the parent waits
[pid    32] execve("/bin/ls", ["/bin/ls", "/etc/hostname"], …) = 0
/etc/hostname
[pid    32] +++ exited with 0 +++
<... wait4 resumed>[{WIFEXITED(s) && WEXITSTATUS(s) == 0}], 0, NULL) = 32
done
```

(On Linux the system call behind `fork()` is named `clone`.) The **exit status** in the last lines is a number from 0 to 255. **0 means success, everything else means failure.** `&&`, `if`, CI pipelines and Docker all depend on this convention.

### 1.2 Process states, and the zombie

`ps` lists processes. The `STAT` column shows what each one is doing:

| State | Meaning | Typical reason |
|---|---|---|
| `R` | Running, or ready and waiting for a CPU core | Calculation |
| `S` | Interruptible sleep | Waiting for a request, a timer, the network. Most processes, most of the time |
| `D` | **Uninterruptible** sleep | Inside a disk or network-storage operation. Even SIGKILL has to wait |
| `T` | Stopped | Ctrl-Z, or a debugger |
| `Z` | **Zombie** | Ended, but the parent hasn't collected the exit status |

When a process ends, the kernel frees its memory and closes its files. But the parent may still want to ask "how did it end?". So the kernel keeps a small entry with the exit status until the parent calls `wait()`. During this time the process is a **zombie**. Make one:

```python
# zombie.py
import os
import time

pid = os.fork()
if pid == 0:                       # we are in the child
    os._exit(7)                    # the child ends at once with exit status 7

print(f"parent {os.getpid()}, child {pid}", flush=True)
time.sleep(30)                     # the parent does something else and doesn't collect
_, status = os.waitpid(pid, 0)     # now it does
print("collected, exit status", os.waitstatus_to_exitcode(status), flush=True)
time.sleep(30)
```

Run it with `python3 zombie.py &` (the `&` starts it in the background) and look:

```text
parent 10, child 12
$ ps -o pid,ppid,stat,comm --ppid 10 -p 10
    PID    PPID STAT COMMAND
     10       7 S    python3
     12      10 Z    python3 <defunct>
$ kill -9 12                       # no effect: PID 12 is still listed as Z
collected, exit status 7           # after waitpid(), the entry is gone
```

`PPID` is the parent's PID. `<defunct>` is how `ps` marks a zombie.

A zombie uses no CPU and no memory. One is harmless. Ten thousand are a problem, because the number of PIDs is limited, and then no new process can start.

An **orphan** is the opposite: the child still runs, but its parent has died. The kernel gives it a new parent, normally PID 1, the first process of the system. It is a duty of PID 1 to collect them.

> **The zombie question is a favourite.** "A zombie is a process that has exited but whose parent hasn't called `wait()` to collect its exit status, so the kernel keeps the entry in the process table. You can't kill a zombie — it's already dead. You either fix or kill the *parent*, at which point PID 1 adopts and reaps it. This is exactly why containers need a proper init like `tini` — if your application is PID 1 and doesn't reap children, zombies accumulate."

### 1.3 Signals

A **signal** is a small message from the kernel or from another process: only a number, no text. When it arrives, the process is interrupted and one of three things happens: the **default action** (often: terminate), a **handler** function that the program registered, or nothing, if the program ignores it.

`kill` sends signals. The name is misleading: `kill -HUP 1234` often means "reload your configuration".

| Signal | Number | Behaviour |
|---|---|---|
| `SIGHUP` | 1 | Terminal closed; conventionally "reload config" for daemons |
| `SIGINT` | 2 | Ctrl-C. Catchable; in Python it becomes `KeyboardInterrupt` |
| `SIGQUIT` | 3 | Ctrl-\\, terminates and writes a core dump (a copy of the memory, for debugging) |
| `SIGKILL` | **9** | **Cannot be caught, blocked, or ignored.** Kernel kills it. No cleanup. |
| `SIGTERM` | **15** | Default of `kill`. **Catchable — polite shutdown request.** |
| `SIGSTOP`/`SIGCONT` | 19/18 | Suspend / resume; `SIGSTOP` also uncatchable |
| `SIGCHLD` | 17 | A child changed state; the parent should call `wait()` |
| `SIGPIPE` | 13 | Wrote to a closed pipe |

(The numbers are for Linux on x86 and ARM. Use the names.)

**The difference that matters in production.** This worker registers a handler for SIGTERM:

```python
# worker.py
import signal
import sys
import time
from types import FrameType


def handle(signum: int, frame: FrameType | None) -> None:
    print("draining: finish work, close connections", flush=True)
    sys.exit(0)


signal.signal(signal.SIGTERM, handle)
print("working", flush=True)
while True:
    time.sleep(1)
```

Start it twice and end it in two ways. In a shell, `$!` is the PID of the last background process and `$?` is the exit status of the last command:

```text
$ python3 worker.py &
working
$ kill -TERM $!; wait $!; echo "exit status $?"
draining: finish work, close connections
exit status 0

$ python3 worker.py &
working
$ kill -KILL $!; wait $!; echo "exit status $?"
exit status 137
```

With SIGKILL no line of your code runs any more. And note **137 = 128 + 9**: a shell reports "killed by signal N" as 128 + N. So 143 = 128 + 15 means "ended by SIGTERM without a handler". You will meet both numbers in Docker and Kubernetes.

What is lost with SIGKILL? Requests in progress, data in buffers, messages that were processed but not acknowledged. Transactions are safe, because the database rolls back when the connection breaks.

> 🎯 **"SIGTERM vs SIGKILL?"** — "`SIGTERM` asks the process to shut down and can be handled, so the application flushes buffers, closes connections, and finishes in-flight requests. `SIGKILL` cannot be caught — the kernel terminates immediately with no cleanup. The correct pattern is always SIGTERM first with a grace period, then SIGKILL. That's exactly what `docker stop` does: SIGTERM, wait 10 seconds, SIGKILL. Which is why a container running its entrypoint in shell form is a problem — the shell is PID 1 and doesn't forward signals, so your app never sees the SIGTERM and gets killed hard."

*Shell form* and *exec form* are two ways to write the start command in a Dockerfile: `CMD python app.py` starts a shell, which starts Python; `CMD ["python", "app.py"]` starts Python directly. `week3_infra/01_docker.md` §3 measures the difference.

### File descriptors — "everything is a file"

When a process opens a file, a socket, a pipe or a listening port, the kernel gives it a small integer, a **file descriptor** (fd). The process uses this number for each `read` and `write`. Every database connection, HTTP client connection and log file your service holds is one.

Linux shows them in `/proc`. This is not a real directory on disk; it is the kernel's live view of all processes, presented as files. A Python program that opened a file, a listening socket and a pipe:

```text
$ ls -l /proc/10/fd
0 -> /dev/pts/0            stdin, standard input: the terminal
1 -> /dev/pts/0            stdout, standard output
2 -> /dev/pts/0            stderr, for errors
3 -> /etc/hostname         open("/etc/hostname")
4 -> socket:[202249]       a listening socket
5 -> pipe:[202250]         the reading end of a pipe
6 -> pipe:[202250]         the writing end
```

0, 1 and 2 exist in every process. The next free number is given to each new file or socket.

**There is a limit per process.** `ulimit -n` shows it; 1024 is a common default, and containers often have more. When it is reached, each `open()`, `accept()` or `connect()` fails with **`OSError: [Errno 24] Too many open files`**. The service is running but can't accept a request, connect to the database or open a log.

**A leak looks like a number that only grows.** This test opened a connection "per request", never closed it, and had a limit of 256:

```text
$ ls /proc/$PID/fd | wc -l         # once per second
48
92
138
182
…
OSError: [Errno 24] Too many open files
```

A healthy service goes up and down with the traffic. A leak goes only up, also at night. To see *what* leaks, group the descriptors: `lsof -p <pid>` lists them with type and target. Two hundred sockets to the same address tell you which client is not closed. The usual cause is a file or HTTP client created per request. The repair is a `with` block or one shared client, not a higher limit (`week2_python/07_iterators_generators_context.md`).

Other useful files in `/proc/<pid>/`: `status` (state, threads, memory), `limits` (the limits that really apply to this process), `cmdline`, `environ` (its environment variables; readable only for the same user and root, and full of secrets).

**Deleted but still open.** Deleting a file removes only its *name*. The disk space is freed when the last name is gone **and** the last descriptor is closed. The experiment: a process writes 300 MB into `app.log` and keeps it open, and then you delete the file.

```text
$ df -m /tmp                         used: 5895 MB before, 6195 MB with the file
$ rm app.log
$ df -m /tmp                         used: 6195 MB      ← nothing was freed!
$ du -sh .
188K                                                    ← du can't see the file
$ lsof +L1
COMMAND PID USER   FD   TYPE DEVICE  SIZE/OFF NLINK  NODE NAME
python3  11  app    3w   REG  259,2 314572800     0 34118 /tmp/demo/app.log (deleted)
```

`df` asks the filesystem how many blocks are used. `du` walks through directories and adds up what it finds by name. So **`df` says full and `du` says empty** means: a deleted file is still open. `lsof +L1` lists open files with fewer than 1 name (`NLINK 0`). `3w` means descriptor 3, open for writing.

This happens when somebody deletes a large log by hand. To free the space, restart the process, or tell it to reopen its logs. In an emergency, empty the file through its descriptor: `: > /proc/11/fd/3` (it worked in the test: back to 5895 MB).

### Memory pressure and the OOM killer

When the machine runs out of memory, the kernel must choose: stop everything or sacrifice someone. The **OOM killer** (out of memory) picks a process, usually the one that uses the most, and sends it SIGKILL.

The same happens inside a container. A **cgroup** (control group) is the kernel's way to limit a group of processes. If the container has a limit of 512 MB and uses more, a process *in it* is killed, even if the machine has plenty of free memory.

The symptoms: no traceback, no log message, the process is gone. The container ends with exit code **137** (128 + 9). Where is it recorded?

```text
$ dmesg -T | grep -i "killed process"          # the kernel's log; illustrative output
[Tue Dec 22 03:12:07 2026] Memory cgroup out of memory: Killed process 4211 (python)
  total-vm:1893440kB, anon-rss:523264kB, …
```

`anon-rss` is the memory it really used, here 511 MB. In Docker, `docker inspect -f '{{.State.OOMKilled}}' <name>` prints `true`. In Kubernetes, `kubectl describe pod` shows `Reason: OOMKilled`.

⚠️ 137 only says "SIGKILL". It is also what you get when a container ignores SIGTERM and the grace period ends. Check the kernel log or `OOMKilled` before you say "memory". A Python service that restarts every few hours with OOM is a memory leak until proven otherwise (`week2_python/05_internals_memory.md`).

### 1.4 Services and systemd

**The problem.** You start your worker on a server through SSH and close the laptop. The terminal ends, the worker gets SIGHUP and dies. And who starts it after a reboot or a crash?

A program that runs in the background without a terminal is a **daemon**. In the past, a program had to detach itself: fork, call `setsid()` to leave the terminal's session, and fork again. Today a **service manager** does this work, and your program stays an ordinary program in the foreground. On most Linux distributions it is **systemd**, which is also PID 1.

You describe the service in a **unit file**, `/etc/systemd/system/payments-worker.service`:

```ini
[Unit]
Description=Payments worker
Wants=network-online.target
After=network-online.target

[Service]
User=payments
WorkingDirectory=/opt/payments
EnvironmentFile=/etc/payments/worker.env
ExecStart=/opt/payments/.venv/bin/python -m app.worker
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
LimitNOFILE=65536
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```

- `Wants` and `After`: start the network first.
- `User`: not root. `EnvironmentFile`: configuration outside the code.
- `ExecStart`: an absolute path; no virtual environment is "activated".
- `Restart=on-failure`: start again after a crash or a kill, 5 seconds later (`RestartSec`), but not after a clean exit.
- `TimeoutStopSec=30`: when stopping, send SIGTERM, wait 30 s, then send SIGKILL. The same pattern again; the default is 90 s.
- `LimitNOFILE` is the descriptor limit, `MemoryMax` the memory limit of its cgroup.
- `WantedBy=multi-user.target`: start it in the normal boot.

```bash
sudo systemctl daemon-reload                    # read changed unit files
sudo systemctl enable --now payments-worker     # start at each boot, and also now
systemctl status payments-worker                # running? since when? the last log lines
journalctl -u payments-worker --since "1 hour ago"    # its log
journalctl -u payments-worker -f                # follow new lines
```

systemd collects everything the service writes to stdout and stderr in its **journal**; `journalctl` reads it. So write logs to stdout, as you do in a container.

### 1.5 The section in one minute

`fork()` duplicates a process, `exec()` replaces its program, `wait()` collects the exit status. Exit status 0 is success, 128 + N means "killed by signal N". A zombie is dead and waits to be collected by its parent; an orphan is alive and is adopted by PID 1. SIGTERM can be handled, SIGKILL can't; send the first, wait, then the second. Every file and socket is a descriptor, with a limit per process; a number that only grows is a leak. A deleted file occupies space until it is closed. Exit code 137 without a traceback is SIGKILL, often from the OOM killer. systemd starts, restarts, limits and logs services.

---

## 2. The command toolkit

### 2.1 The idea: small programs connected by pipes

Each Unix tool does one small thing with lines of text. You combine them. Every program reads from **stdin** (descriptor 0) and writes results to **stdout** (1) and errors to **stderr** (2). The shell can connect these to something else before the program starts:

| Syntax | Effect |
|---|---|
| <code>a &#124; b</code> | **Pipe**: stdout of `a` becomes stdin of `b`; both run at the same time |
| `cmd > f` | stdout into file `f`, which is emptied first |
| `cmd >> f` | stdout appended to `f` |
| `cmd < f` | stdin comes from `f` |
| `cmd 2> f` | stderr into `f` |
| `cmd > f 2>&1` | Both into `f`. Read `2>&1` as "2 goes where 1 goes **now**" |
| `cmd &> f` | The same, short form of bash |
| `cmd <<< "text"` | The text is stdin |
| `diff <(cmd1) <(cmd2)` | Each command's output is presented as a file |

The order matters. `cmd 2>&1 > f` sends errors to the terminal, because at the moment of `2>&1`, descriptor 1 was still the terminal.

### 2.2 Text processing on a real log

Create a file to work with. This script writes ten minutes of an access log. The last column is the duration of the request in seconds:

```python
# make_log.py
import random

random.seed(7)
ips = ["203.0.113.9"] * 40 + ["198.51.100.23"] * 25 + ["192.0.2.77"] * 15 + [f"192.0.2.{n}" for n in range(1, 21)]
paths = ["/payments"] * 6 + ["/health"] * 3 + ["/refunds", "/payments/export"]
with open("access.log", "w") as log:
    for second in range(600):
        for _ in range(random.randint(1, 5)):
            path = random.choice(paths)
            slow = path == "/payments/export"
            status = random.choices([200, 404, 500, 502], [92, 4, 1, 12 if slow else 1])[0]
            seconds = random.uniform(2, 9) if slow else random.uniform(0.01, 0.3)
            minute, rest = divmod(second, 60)
            log.write(f'{random.choice(ips)} - - [22/Dec/2026:10:{minute:02d}:{rest:02d} +0100] '
                      f'"GET {path} HTTP/1.1" {status} {random.randint(200, 9000)} {seconds:.3f}\n')
```

```text
$ python3 make_log.py; wc -l access.log; head -2 access.log
1746 access.log
192.0.2.77 - - [22/Dec/2026:10:00:00 +0100] "GET /payments HTTP/1.1" 200 1742 0.024
203.0.113.9 - - [22/Dec/2026:10:00:00 +0100] "GET /payments HTTP/1.1" 200 814 0.274
```

`wc -l` counts lines, `head -2` shows the first two (`tail -20` the last twenty, `tail -f` waits for new ones).

**The most-asked one-liner: "find the top 10 IPs in an access log."**

```bash
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10
```

```text
    683 203.0.113.9
    430 198.51.100.23
    251 192.0.2.77
     29 192.0.2.7
```

Step by step (the first four of the ten lines are shown):

1. `awk '{print $1}'` splits each line at spaces and prints column 1, the IP.
2. `sort` puts equal lines next to each other.
3. `uniq -c` replaces a group of equal **neighbouring** lines by one, with a count. That is why it needs `sort` before it.
4. `sort -rn` sorts by number (`-n`), largest first (`-r`). Without `-n`, "29" comes before "251", because text is compared character by character.
5. `head -10` keeps the first ten.

Be able to write that without hesitating. `sort | uniq -c | sort -rn` is the pattern behind half of all log analysis.

**`awk`** runs a small program for each line. The form is `condition {action}`. `$1`, `$2` are columns, `$0` the whole line, `$NF` the last column, `NR` the line number. In this log the status is column 9 and the path column 7:

```bash
awk '$9 >= 500 {print $7}' access.log | sort | uniq -c | sort -rn       # which paths fail?
```

```text
     24 /payments
     15 /payments/export
     14 /health
      4 /refunds
```

`/payments` has the most errors, but it also has the most requests. You need rates. `awk` has dictionaries and an `END` block that runs after the last line:

```bash
awk '{n[$7]++; t[$7] += $NF; if ($9 >= 500) e[$7]++}
     END {for (p in n) printf "%-18s %5d req  %.3f s avg  %4.1f%% 5xx\n", p, n[p], t[p]/n[p], 100*e[p]/n[p]}' access.log
```

```text
/payments/export     180 req  5.672 s avg   8.3% 5xx
/health              440 req  0.155 s avg   3.2% 5xx
/payments            979 req  0.152 s avg   2.5% 5xx
/refunds             147 req  0.145 s avg   2.7% 5xx
```

Now the picture is different: the export is 37 times slower than the others and fails three times as often. That is a finding.

**The rest of the toolbox:**

```bash
grep -n ' 502 ' access.log        # lines that contain the text, with line numbers
grep -c ' 502 ' access.log        # count them: 40
grep -v '/health' access.log      # all lines WITHOUT it
grep -E '" 50[0-9] ' access.log   # extended regular expression: 500 to 509
grep -rin "timeout" src/          # recursive in a folder, ignoring upper/lower case
sed 's/CHF/EUR/g' f               # replace each CHF, print the result; f is unchanged
sed -i.bak 's/a/b/g' f            # change the file itself, keep the old one as f.bak
sed -n '81,100p' f                # print only lines 81 to 100
cut -d',' -f1,3 f.csv             # columns 1 and 3, separated by commas
tr -d '\r' < f                    # delete characters: Windows line ends become Unix ones
```

- **CSV:** `awk -F',' 'NR > 1 && $3 > 100 {print $1}' p.csv` uses the comma as separator and prints the ID of all rows with an amount above 100. `NR > 1` skips the header. Without it the header `amount` is compared with 100 *as text*, which is true, and `id` appears in the result. For CSV with quoted commas, use Python's `csv` module.
- **JSON:** `jq` understands the structure. With `{"items":[{"name":"P1","status":"paid"},{"name":"P2","status":"failed"}]}`, the command `jq -r '.items[] | select(.status=="failed") | .name' f.json` prints `P2`. `.items[]` goes through the list, `select` filters, `-r` prints without quotes.
- **`xargs`** turns input lines into arguments of a command. `seq 1 6 | xargs -P 3 -n 2 echo batch` calls `echo batch 1 2`, `echo batch 3 4` and `echo batch 5 6`. `-n 2` gives two arguments per call, `-P 3` runs up to three calls in parallel.

### 2.3 Files and disk

```bash
find . -type f -size +2M -exec ls -lh {} \;     # files over 2 MB; run ls -lh for each
find /var/log/app -name "*.log" -mtime +7       # not modified for more than 7 days
df -h                                           # how full is each filesystem?
du -sh * | sort -rh | head                      # which folder here is the biggest?
```

`find` goes through a directory tree and tests each entry; the conditions are combined with AND. `{}` is replaced by the file name, and `\;` ends the command. `-mtime +7` counts complete days, so it means 8 days or more. With `-delete` at the end, `find` deletes the matches. ⚠️ Run it without `-delete` first and read the list, and put `-delete` last: `find . -delete -name "*.log"` deletes everything.

`-h` means human-readable (K, M, G), and `sort -h` understands these units.

```text
$ df -h /
Filesystem      Size  Used Avail Use% Mounted on
/dev/nvme0n1p1  9.5G  5.8G  3.3G  65% /
```

There is a second way for a disk to be full. Each file needs an **inode**, the record with its owner, permissions and block list. Millions of tiny files can use up all inodes while there is free space. The error is the same, `No space left on device`. `df -i` shows it.

`lsof` (list open files) answers "who has this open?":

```bash
lsof -i :8080            # which process uses port 8080?
lsof +D /var/log/app     # which processes have files open in this folder?
lsof +L1                 # deleted but still open (§1)
```

### 2.4 Permissions

```text
$ ls -l p.csv
-rw-r--r-- 1 app app 51 Dec 22 14:51 p.csv
│└┬┘└┬┘└┬┘   │   └ group
│ │  │  └ other: read only
│ │  └ group: read only
│ └ owner: read and write
└ type: - file, d directory, l link
```

Three classes (owner, group, everybody else), and for each the rights `r`, `w`, `x`. The kernel takes the **first class that matches you** and ignores the rest.

**The arithmetic.** Each right has a value: `r` = 4, `w` = 2, `x` = 1. Add them for each class:

```text
rwx r-x r-x  =  (4+2+1)(4+0+1)(4+0+1)  =  755     programs, directories
rw- r-- r--  =  (4+2+0)(4+0+0)(4+0+0)  =  644     normal files
rw- --- ---  =  600                               private keys, files with secrets
```

`chmod 640 f` sets the rights; `chmod u+x f` adds one (`u` user, `g` group, `o` other, `a` all). `chown app:app f` changes owner and group; only root may give a file to another user.

**On a directory the letters mean something else:**

| | On a file | On a directory |
|---|---|---|
| `r` | Read the content | List the names |
| `w` | Change the content | Create, rename and delete entries |
| `x` | Execute it | **Go through it** to reach something inside |

The test with a folder `d` that contains a readable file `x`. Run it as a normal user: root bypasses these checks, and in the container you are root, so start a shell with `su -s /bin/bash nobody` and work in `/tmp`:

```text
$ chmod 644 d; cat d/x      → cat: d/x: Permission denied    (r without x: no way in)
$ chmod 311 d; ls d         → Permission denied              (x without r: can't list …)
             ; cat d/x      → hi                             (… but can open a known name)
```

Two consequences. If `/srv/app/config/app.ini` gives "Permission denied" although the file is 644, one of the directories above it has no `x` for you; `namei -l /srv/app/config/app.ini` shows the rights of each part. And deleting a file needs `w` on the *directory*, not on the file.

**`umask`** contains the rights that new files do *not* get. Programs ask for 666 for files and 777 for directories. With `umask 022` the result is 644 and 755. With `umask 027` a test gave 640 and 750, so others can't read anything.

**The three special bits:**

- **setuid** (4000): the program runs with the rights of its *owner*, not of the user who starts it. `/usr/bin/passwd` is `4755`, `-rwsr-xr-x`, because a normal user must be able to change one line in a file that belongs to root. A mistake in such a program gives root rights to an attacker.
- **setgid** (2000): on a program the same with the group. On a directory, new files inherit the directory's group, which is useful for shared folders.
- **sticky** (1000): in a directory where everybody can write, only the owner of a file (or of the directory, or root) may delete it. `/tmp` is `1777`, `drwxrwxrwt`.

`chmod 777` is never the answer. Find out which user the process runs as (`ps -o user,pid,cmd -p <pid>`) and give that user the right it needs.

### 2.5 Monitoring: read the output

**`uptime`** — how busy is the machine?

```text
 14:51:23 up  1:40,  0 users,  load average: 0.11, 0.07, 0.11
```

The three numbers are averages over the last 1, 5 and 15 minutes. Compare the first with the last to see whether the load is rising or falling. **Load average** on Linux counts processes in state `R` (running or waiting for a core) **plus** state `D` (waiting for disk). It only means something relative to the number of cores, which `nproc` prints.

> **Load average nuance:** "Load average counts runnable *plus* uninterruptible-sleep processes on Linux, so high load with low CPU usually means I/O wait, not CPU saturation. And it's meaningful only relative to core count — load 8 on 16 cores is fine."

**`vmstat 1`** — one line per second. This is a machine with 4 cores, and 6 processes that calculate without a pause:

```text
procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st
 7  0      0 3034824  70068 655820    0    0     0     0 4025 1050 100  0  0  0  0
```

Read from the right. The CPU columns are percentages of the total:

| Column | Meaning | If it is high |
|---|---|---|
| `us` | user: your programs calculate | Profile the application |
| `sy` | system: the kernel works for programs | Very many system calls or network packets |
| `id` | idle | Nothing to do: the CPU is not the problem |
| `wa` | idle **while** a disk operation is pending | Slow or overloaded disk |
| `st` | stolen: the hypervisor gave the core to another VM | A crowded host, or a cloud instance out of CPU credits |

`r` is the number of processes that run or want a core: about 7 for 4 cores, so there is a queue. `b` counts processes blocked in state `D`. `si`/`so` (swap in/out) must be 0. **Swapping** means that memory is moved to disk because RAM is full, and everything becomes very slow. Newer versions of `vmstat` print one more column, `gu`: time spent running virtual machines, normally 0. ⚠️ Ignore the first line of `vmstat`; it is the average since boot.

For contrast, two `dd bs=1` processes, which copy one byte per system call: `us 10, sy 40, id 50`. The kernel does the work here, and the repair is a bigger block size.

**`free -h`** — memory:

```text
               total        used        free      shared  buff/cache   available
Mem:           3.9Gi       204Mi       3.0Gi       4.0Mi       705Mi       3.5Gi
```

Linux uses idle memory to cache files, and gives it back when a program needs it. So on a healthy server `free` is often close to zero. Look at **`available`**, the estimate of what programs can still get.

**`top`** and **`ps`** — who is it?

```text
$ ps aux --sort=-%cpu | head -3
USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND
app           38 56.2  0.1  16740  8048 ?        R    14:51   0:02 python3 -c while True: pass
app           39 55.5  0.1  16740  8036 ?        R    14:51   0:02 python3 -c while True: pass
```

100 % means one full core, so a process with several threads can show 400 %. **RSS** (resident set size) is the RAM that the process really uses, in KB; VSZ is only reserved address space. `top` shows the same live (press `M` to sort by memory, `P` by CPU, `1` for each core, `q` to quit); `htop` is a nicer version.

**`iostat -x 1`** (package `sysstat`) shows each disk. Illustrative line, shortened:

```text
Device   r/s    w/s   rkB/s    wkB/s  r_await  w_await  aqu-sz  %util
nvme0n1  12.0  950.0   480.0  60800.0     1.10    38.50   36.70  99.60
```

`w_await` is the average time of a write in milliseconds, including the queue: 38 ms is very slow for an SSD, where about 1 ms or less is normal. `aqu-sz` is the queue length. `%util` near 100 % means that the disk was never without work; for SSDs and network disks this alone does not prove saturation, so look at `await`.

**`dmesg -T | tail`** shows the kernel's messages (OOM killer, disk errors). **`journalctl -u svc`** shows the logs of a service (§1.4).

### 2.6 `strace`: what is it doing right now?

A process that does nothing visible is waiting in a system call. `strace -f -p <pid>` attaches to it and prints each call (`-f` includes all threads). Two real cases:

```text
connect(4, {sa_family=AF_INET, sin_port=htons(9100), sin_addr=inet_addr("127.0.0.1")}, 16) = 0
sendto(4, "GET /rates HTTP/1.1\r\nHost: bank\r"..., 35, 0, NULL, 0) = 35
recvfrom(4,                                                  ← hangs here
```

The program sent a request to port 9100 and waits for an answer, without a timeout. When you attach later you see only the last line; then `ls -l /proc/<pid>/fd/4` and `lsof -p <pid>` tell you who is on the other side of descriptor 4.

```text
futex(0xb459906f5830, FUTEX_WAIT_BITSET_PRIVATE|…, 0, NULL, FUTEX_BITSET_MATCH_ANY   ← thread 1
futex(0xb459906d2910, FUTEX_WAIT_BITSET_PRIVATE|…, 0, NULL, FUTEX_BITSET_MATCH_ANY   ← thread 2
```

**`futex`** is the system call behind locks. Here two threads wait for each other's lock: a deadlock. But one thread that waits in `futex` is normal: every idle thread pool looks like that.

It also answers "which file does it look for?":

```text
$ strace -e trace=openat python3 readcfg.py 2>&1 | grep settings
openat(AT_FDCWD, "settings.ini", O_RDONLY|O_CLOEXEC) = -1 ENOENT (No such file or directory)
```

⚠️ `strace` stops the process at each call and can slow it down a lot. On a production system use it for seconds, not minutes. "Operation not permitted" means that you need root, or in a container the capability `SYS_PTRACE`.

### 2.7 The section in one minute

`sort | uniq -c | sort -rn | head` counts frequencies. `awk` selects and adds up columns, `grep` filters lines, `sed` replaces, `jq` reads JSON. `r`=4, `w`=2, `x`=1; on a directory `x` means "may go through". `uptime` against `nproc`, `vmstat 1` for the kind of load, `free -h` with *available*, `ps aux --sort` for the process, `iostat -x 1` for the disk, `strace` for the system call where it waits.

---

## 3. Debugging a production box — the narrative

### 3.1 The method

**Q: "The server is slow. What do you do?"** — have a *sequence*, not a list of commands. The sequence goes from the outside to the inside:

```text
0. What exactly is slow, since when, for whom, and what changed?   (a deployment? more traffic?)
1. The machine: which resource is exhausted?    CPU · memory · disk · network · descriptors
2. The process: which one uses it, or which one waits?
3. The code: what is it doing at this moment?
```

Step 0 saves the most time. Many incidents start with a deployment, and then the answer is to roll back first and investigate later.

### 3.2 A worked session

An alert says: the payments API has a p95 of 6 s; normal is 0.3 s. (**p95**, the 95th percentile, means that 95 % of the requests are faster than this.) No deployment today. You log in. The log is the one from §2.2; the other outputs are illustrative and belong to the same story.

**Step 1: is it really slow, and which part?**

```text
$ awk '{print $NF}' access.log | sort -n | awk '{a[NR]=$1} END {print "p50", a[int(NR*.50)], "p95", a[int(NR*.95)]}'
p50 0.168 p95 5.904
```

The median (p50) is healthy. So the machine is not generally slow; *some* requests are. The table by path from §2.2 names them: `/payments/export`, 5.7 s on average.

**Step 2: which resource?**

```text
$ uptime; nproc
 10:14:02 up 41 days,  load average: 0.42, 0.40, 0.38
4
$ vmstat 1 2 | tail -1
 0  0      0 812344  70100 2656040   0    0     0    12  870 1130  4  1 95  0  0
$ free -h | grep Mem
Mem:           7.8Gi       2.9Gi       790Mi        12Mi       4.1Gi       4.6Gi
```

Load 0.4 for 4 cores. CPU 95 % idle, no I/O wait, no swapping, 4.6 GB available. **The machine has nothing to do.** So the requests don't work, they *wait*. For what?

**Step 3: what is the process waiting for?**

```text
$ ss -tnp | grep 'pid=2310'
ESTAB  0  0  10.0.2.15:40674  203.0.113.50:443  users:(("uvicorn",pid=2310,fd=14))
ESTAB  0  0  10.0.2.15:40702  203.0.113.50:443  users:(("uvicorn",pid=2310,fd=15))
… 18 more to the same address
```

`ss -tnp` lists TCP connections (`-t`), with numbers instead of names (`-n`) and the process (`-p`). Twenty open connections go to one external address.

**Step 4: confirm it in the code.** `py-spy` prints the Python stack of each thread:

```text
$ py-spy dump --pid 2310
Thread 2341 (idle): "AnyIO worker thread"
    recv (ssl.py:…)
    …
    get (httpx/_client.py:…)
    fetch_rates (app/export.py:48)
    export_payments (app/export.py:21)
```

All worker threads are in `fetch_rates`, waiting for an answer from the exchange-rate provider.

**Conclusion.** The provider is slow. The export calls it without a short timeout and occupies a worker thread each time. If more exports arrive, all threads are taken and then `/payments` gets slow as well. *Now:* switch the export off with its feature flag, or set a short timeout. *Later:* cache the rates, add a timeout and a circuit breaker (`week3_infra/06_networks.md` §8), and an alert on the provider's latency.

Notice the method. Each step excluded something, and the numbers decided the next command.

### 3.3 The other branches

| What you see | Meaning | Next command | Typical cause |
|---|---|---|---|
| `us` high | Your code calculates | `ps aux --sort=-%cpu`, then `py-spy top` | A slow algorithm, a big JSON, an endless loop |
| `sy` high | The kernel works | `strace -c -p <pid>` for 5 s: a table of calls | Tiny reads and writes, a connection per request |
| `wa` high, processes in `D` | Disk | `iostat -x 1`, `df -h`, `df -i` | Full or slow disk, a big query |
| `si`/`so` above 0 | Swapping | `ps aux --sort=-%mem`, <code>dmesg -T &#124; grep -i oom</code> | A memory leak, too many workers |
| `st` high | Not your machine | The cloud console | A small instance without CPU credits |
| All idle, still slow | Waiting | `ss -tnp`, `py-spy dump`, database locks | A slow dependency, a lock, an exhausted pool |
| `Too many open files` | Descriptors | <code>ls /proc/&lt;pid>/fd &#124; wc -l</code>, `/proc/<pid>/limits` | A leak |
| `df` full, `du` not | Deleted, open file | `lsof +L1` | A deleted log |

`strace -c` doesn't print each call; it counts them and prints a summary when you press Ctrl-C.

### 3.4 `py-spy`

**`py-spy` deserves a specific mention.** It is a **sampling profiler**: about 100 times per second it reads the memory of the Python process from outside and notes which function is running. The program needs no change and no restart, and it is slowed down very little.

- `py-spy dump --pid N`: the stack of each thread at this moment. The tool for "the service hangs".
- `py-spy top --pid N`: a live list of the functions that use the most time.
- `py-spy record -o profile.svg --pid N --duration 30`: a flame graph, a picture in which the width of a function is its share of the time.

Install it with `uv tool install py-spy`. It needs the right to read another process: root, or `SYS_PTRACE` in a container. Python 3.15 has a similar profiler in the standard library: `python -m profiling.sampling attach N`. It must have the same minor version as the target (3.15 for a 3.15 process). `py-spy` also has to know your Python version: 0.4.2 (April 2026) added 3.14, and its release notes don't mention 3.15 yet.

### 3.5 🎯 The answer

> "I'd work outside-in.
>
> **First, is it the machine or the application?** `uptime` for load average relative to core count, `top` to see whether one process dominates. `vmstat 1` splits it: high `us` is CPU-bound application work, high `sy` is kernel/syscall overhead, high `wa` is I/O wait, and high `si`/`so` means it's swapping, which is its own emergency.
>
> **If it's I/O**, `iostat -x 1` for device utilisation and await time, and `df -h`/`du -sh` for a full disk. A trap here: if `df` shows full but `du` doesn't account for it, look for deleted-but-still-open files with `lsof +L1` — a log file that was rotated while a process still held the handle.
>
> **If it's memory**, `free -h` reading *available* rather than *free*, and `dmesg -T | grep -i oom` to see whether the OOM killer has been active.
>
> **If it's the network**, `ss -s` for a socket summary, `ss -tan state time-wait | wc -l` for TIME_WAIT accumulation, and check whether the process is near its file descriptor limit: `/proc/<pid>/limits` against the count in `/proc/<pid>/fd`.
>
> **Then narrow to the process.** `strace -p` to see what syscalls it's making — threads that sit in `futex` while requests hang suggest lock contention, and if it's blocked in `read` or `recvfrom` it's waiting on something external. `py-spy top --pid` for a Python service gives me a live profile without restarting it, which is the tool I'd actually reach for first in our stack.
>
> And throughout: `journalctl -u service --since` and the application logs, because the answer is often just sitting there."

**That answer demonstrates a diagnostic method, which is what's actually being tested.**

---

## 4. Shell scripting

### 4.1 The problem: bash continues after errors

```bash
cd /srv/uploads/old
rm -rf ./*
```

Somebody renamed the folder. `cd` fails and prints an error. Python would stop here. Bash runs the next line, in the directory where it was started, and deletes everything there. A test confirms the behaviour:

```text
$ bash -c 'cd /nonexistent; echo "still running in $PWD"'
bash: line 1: cd: /nonexistent: No such file or directory
still running in /tmp/demo
```

So serious scripts begin like this:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

Line 1, the **shebang**, tells the kernel which program must run this file; `env` finds `bash` in the `PATH`. Line 2 switches on three protections.

### 4.2 `set -euo pipefail`, clause by clause

**`-e`: stop at the first command that fails** (exit status not 0).

**`-u`: an undefined variable is an error.** Without it, it is an empty text:

```text
$ bash -c 'echo "rm -rf ${DIR}/cache"'
rm -rf /cache                                    ← DIR was never set
$ bash -c 'set -u; echo "rm -rf ${DIR}/cache"'
bash: line 1: DIR: unbound variable
```

**`-o pipefail`: a pipeline fails if any part fails.** Normally only the last command counts:

```text
$ bash -c 'false | true; echo "status $?"'                        status 0
$ bash -c 'set -o pipefail; false | true; echo "status $?"'       status 1
```

(`false` and `true` are commands that only fail or succeed.) Think of `pg_dump shop | gzip > backup.gz`. If `pg_dump` fails, `gzip` still succeeds, and without `pipefail` you have an empty backup and a green job.

**`-e` has gaps.** You should know the two most common:

- Inside a condition it is switched off, also for everything in a called function. With `if deploy; then …`, a failing command in the middle of `deploy` does not stop it.
- `local v="$(cmd)"` hides the failure of `cmd`, because the status is that of `local`. Write two lines: `local v` and then `v="$(cmd)"`.

And if a failure is acceptable, say so: `grep -c ERROR app.log || true` (`grep` returns 1 when it finds nothing).

### 4.3 Always quote your variables

After replacing a variable, bash splits the result at spaces and expands `*`. This is called **word splitting**. The file is named `monthly report.csv`:

```text
$ f="monthly report.csv"
$ ls $f
ls: cannot access 'monthly': No such file or directory
ls: cannot access 'report.csv': No such file or directory
$ ls "$f"
monthly report.csv
```

With `rm` instead of `ls`, you delete the wrong files. So write `"$var"` and `"$(command)"` always.

For all arguments of a script, use `"$@"`. Called with the two arguments `a b` and `c`, each form gives:

```text
$@      →  [a] [b] [c]        broken into three
"$@"    →  [a b] [c]          correct
"$*"    →  [a b c]            all in one text
```

Some scripts also set `IFS=$'\n\t'`. `IFS` contains the characters at which bash splits; without the space, forgotten quotes do less damage. Quotes are still the real solution.

### 4.4 A complete safe script

```bash
#!/usr/bin/env bash
# Copy a directory into a dated, compressed archive and delete old archives.
set -euo pipefail

usage() {
  echo "Usage: ${0##*/} -s SOURCE_DIR -d DEST_DIR [-k DAYS_TO_KEEP]" >&2
  exit 2
}

keep=7
source_dir=""
dest_dir=""
while getopts "s:d:k:" option; do
  case "$option" in
    s) source_dir="$OPTARG" ;;
    d) dest_dir="$OPTARG" ;;
    k) keep="$OPTARG" ;;
    *) usage ;;
  esac
done
[[ -n "$source_dir" && -n "$dest_dir" ]] || usage
[[ -d "$source_dir" ]] || { echo "not a directory: $source_dir" >&2; exit 1; }
mkdir -p "$dest_dir"

tmp="$(mktemp "$dest_dir/.backup.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

target="$dest_dir/backup-$(date +%Y%m%d-%H%M%S).tar.gz"
tar -czf "$tmp" -C "$source_dir" .
mv "$tmp" "$target"
find "$dest_dir" -name 'backup-*.tar.gz' -mtime "+$keep" -delete
echo "created $target"
```

- `>&2` writes messages for people to stderr, so that stdout contains only results. `${0##*/}` is the script's name without its path.
- `getopts "s:d:k:"` reads options; the colon means "this one needs a value", which arrives in `OPTARG`.
- `[[ … ]]` is a test. `-n` means "not empty", `-d` "is a directory". `a || b` runs `b` only if `a` failed.
- `mktemp` creates a file with a unique name, so two runs at the same time don't overwrite each other.
- **`trap '…' EXIT`** runs the command whenever the script ends: normally, after an error, or after Ctrl-C. It is the `finally` of bash.
- The archive is first written under a temporary name and then renamed. `mv` within one filesystem is atomic, so nobody ever sees a half-written backup.
- `tar -czf file -C dir .` creates (`c`) a gzip-compressed (`z`) archive with this file name (`f`), after changing into `dir`.
- The old archives are deleted last, only after the new one exists.

Real output, with a 10-day-old archive in `bk`:

```text
$ ./backup.sh; echo "exit $?"
Usage: backup.sh -s SOURCE_DIR -d DEST_DIR [-k DAYS_TO_KEEP]
exit 2
$ ./backup.sh -s nope -d bk; echo "exit $?"
not a directory: nope
exit 1
$ ./backup.sh -s "my data" -d bk; echo "exit $?"; ls bk
created bk/backup-20261222-145215.tar.gz
exit 0
backup-20261222-145215.tar.gz
```

### 4.5 The small vocabulary

| Syntax | Meaning |
|---|---|
| `$?` | Exit status of the last command |
| `$$`, `$!` | PID of this shell, PID of the last background process |
| `$1`, `$#`, `"$@"` | First argument, number of arguments, all arguments |
| `${var:-default}` | The value, or `default` if it is unset or empty |
| `${var:?message}` | The value, or stop with this message |
| `$(cmd)` | The output of a command |
| `command -v jq` | Prints the path if `jq` exists, otherwise fails. Test for a tool |
| `cmd1 && cmd2` | `cmd2` only if `cmd1` succeeded |

**ShellCheck** (`shellcheck script.sh`) finds missing quotes and most of the mistakes above. Run it in CI.

**When not to use bash?** When you need data structures, calculations, JSON or error handling with several cases, or when the script grows beyond about 100 lines. Then write Python. Bash is right for starting programs one after another.

### 4.6 The section in one minute

Start with `set -euo pipefail`: stop on errors, on undefined variables, and when any part of a pipeline fails. Quote every variable, use `"$@"`. Clean up with `trap … EXIT`, create temporary files with `mktemp`, write then rename. Errors go to stderr, and the exit status tells the caller the truth.

---

## 5. Lab

**Setup:** the container from the top of the page, with a second terminal. Create a folder `/lab` and save `zombie.py`, `worker.py` (§1) and `make_log.py` (§2.2) there; an editor is not included, so paste each one with `cat > zombie.py`, then Ctrl-D on an empty line. Time: about 90 minutes.

**1. Signals.** Start `python3 worker.py &`. End it with `kill -15 $!`, then `wait $!; echo $?`. Repeat with `kill -9`. Then remove the `signal.signal` line and use `kill -15` again. Predict the three exit statuses first.

<details markdown="1">
<summary><strong>Solution</strong></summary>

0 with the handler, because it calls `sys.exit(0)`. 137 = 128 + 9 with SIGKILL. 143 = 128 + 15 without a handler: the default action of SIGTERM terminates the process.

</details>

**2. A zombie.** Run `python3 zombie.py &`, and within 30 s `ps -eo pid,ppid,stat,comm | grep -w Z`. Try to kill it. How can you remove it?

<details markdown="1">
<summary><strong>Solution</strong></summary>

`kill -9` on the zombie has no effect. It disappears when the parent calls `waitpid()` after 30 s, or when you kill the parent: then PID 1 adopts the zombie. In this container PID 1 is your `bash`, which collects its children. If your application were PID 1 and never called `wait()`, the zombie would stay. That is the reason for `docker run --init`.

</details>

**3. Log analysis.** With `access.log`: top 10 IPs, top 10 paths, number of 5xx answers, requests per minute.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```bash
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10
awk '{print $7}' access.log | sort | uniq -c | sort -rn | head -10
awk '$9 >= 500' access.log | wc -l
awk '{print substr($4, 2, 17)}' access.log | uniq -c
```

Results: `203.0.113.9` leads with 683; `/payments` with 979; there are 57 answers with 5xx; the first minute has 168 requests and the second 160. In the last command, `substr($4, 2, 17)` takes 17 characters of `[22/Dec/2026:10:00:00` from position 2, which is the time without seconds. It needs no `sort`, because a log is already in order of time.

</details>

**4. Big files.** Find the 10 largest files under `/usr` modified in the last week.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```bash
find /usr -type f -mtime -7 -printf '%s %p\n' | sort -rn | head -10
```

`-mtime -7` means less than 7 days ago. `-printf '%s %p\n'` prints size in bytes and path. If nothing appears, the image is older than a week; use `-mtime -60`. (`-printf` doesn't exist in the `find` of macOS.)

</details>

**5. The invisible file.** Save this as `hold.py`. Then follow the steps.

```python
import time

log = open("app.log", "wb")
log.write(b"x" * 300 * 1024 * 1024)
log.flush()
time.sleep(300)
```

```bash
df -m .; python3 hold.py & sleep 2; df -m .     # used space grows by 300 MB
rm app.log; df -m .; du -sh .                   # df doesn't change, du is small
lsof +L1                                        # find the process
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

`lsof +L1` shows `python3 … 3w … 314572800 … app.log (deleted)`. The space comes back with `kill <pid>`, or with `: > /proc/<pid>/fd/3` without stopping the program. In production the lasting repair is a log rotation that tells the program to reopen its file, or logging to stdout.

</details>

**6. Profile a running process.** `pip install py-spy`, start `python3 -c "sum(i * i for i in range(10**10))" &`, then `py-spy dump --pid $!` and `py-spy top --pid $!`.

<details markdown="1">
<summary><strong>What you should see</strong></summary>

`dump` prints one thread, `(active)`, with `<genexpr>` and `<module>`. `top` shows almost 100 % in the same two lines. Quit with Ctrl-C and end the process with `kill %1`. "Permission denied" means that the container was started without `--cap-add SYS_PTRACE`.

</details>

**7. A safe script.** Write `cleanup.sh -d DIR -k DAYS [-n]`. It deletes `*.log` files older than DAYS days in DIR. With `-n` it only prints them (a "dry run"). It must stop with an error for a missing option or directory.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```bash
#!/usr/bin/env bash
set -euo pipefail

usage() { echo "Usage: ${0##*/} -d DIR -k DAYS [-n]" >&2; exit 2; }

dir="" days="" action=-delete
while getopts "d:k:n" option; do
  case "$option" in
    d) dir="$OPTARG" ;;
    k) days="$OPTARG" ;;
    n) action=-print ;;
    *) usage ;;
  esac
done
[[ -n "$dir" && "$days" =~ ^[0-9]+$ ]] || usage
[[ -d "$dir" ]] || { echo "not a directory: $dir" >&2; exit 1; }

find "$dir" -type f -name '*.log' -mtime "+$days" "$action"
```

`=~ ^[0-9]+$` tests against a regular expression: only digits. Test it with `touch -d '10 days ago' old.log`, first with `-n`.

</details>

**8. System calls.** Save `from pathlib import Path; print(Path("settings.ini").read_text())` as `readcfg.py` and run `strace -e trace=openat python3 readcfg.py 2>&1 | tail -20`.

<details markdown="1">
<summary><strong>What you should see</strong></summary>

A line with `"settings.ini" … = -1 ENOENT`: Python asked for the file in the current directory and the kernel answered "does not exist". The other `openat` lines are Python loading its own modules and preparing the error message.

</details>

More practice: drill D3.6 in `practice/U03_infrastructure.md` (find a descriptor leak in a server).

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
13. Requests are slow, but the CPU is 95 % idle, there is no I/O wait and enough memory. What does that tell you, and what do you check next?
14. What does `cmd > f 2>&1` do, and why is `cmd 2>&1 > f` different?
15. Which lines of a systemd unit decide what happens after a crash and during a stop?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A process that has ended, whose parent hasn't collected the exit status with `wait()`. You can't kill it. Fix or end the parent; then PID 1 adopts it and collects it. In a container your application is often PID 1 and doesn't do this, so zombies accumulate until no PID is free. Use `docker run --init` (tini).

**2.** SIGTERM is a request that a handler can answer with a clean shutdown. SIGKILL can't be caught, and no cleanup runs. With exec form the application is PID 1 and receives the SIGTERM. With shell form the shell is PID 1 and doesn't forward it, so after the grace period everything is killed.

**3.** Owner 7 = 4+2+1 = `rwx`; group and others 5 = 4+1 = `r-x`. On a directory `x` is the right to go through it and reach entries by name; listing the names needs `r`.

**4.** `awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10`

**5.** `-e` stops the script when a command fails. `-u` makes an undefined variable an error. `-o pipefail` makes a pipeline fail if any of its commands fails, not only the last one.

**6.** A process still has a deleted file open. The name is gone, so `du` can't count it, but the blocks are in use until the descriptor is closed. Find it with `lsof +L1`; restart the process or let it reopen its log. (If `df -h` has space but writing fails, check inodes with `df -i`.)

**7.** Processes in uninterruptible sleep, usually waiting for disk or network storage. Linux counts them in the load. Check `vmstat` (`wa`, `b`) and `iostat -x 1`.

**8.** Linux uses idle memory as a file cache and gives it back when needed. `free` is therefore low on a healthy server. `available` estimates what programs can still get.

**9.** `py-spy`: `dump` for the current stacks, `top` for a live view, `record` for a flame graph. Since Python 3.15 also `python -m profiling.sampling attach`.

**10.** The system calls: which file it can't find, which address it connects to, and the call in which it hangs (`recvfrom` means waiting for a peer, `futex` for a lock). Logs contain only what a programmer decided to write.

**11.** A small number with which a process refers to an open file, socket or pipe. `OSError: [Errno 24] Too many open files`. Count `ls /proc/<pid>/fd | wc -l` over time; a leak only grows. `lsof -p <pid>` shows what the descriptors are.

**12.** 137 = 128 + 9: it was killed with SIGKILL. Most often the OOM killer, because the container went over its memory limit; otherwise a grace period that ended. Confirm with `OOMKilled` in `docker inspect` or `kubectl describe pod`, or with `dmesg -T`.

**13.** The requests don't use a resource of this machine; they wait. Check connections to other systems (`ss -tnp`), the stacks (`py-spy dump`), locks in the database, and whether a thread or connection pool is exhausted.

**14.** Redirections are processed from left to right. The first sends stdout to `f`, then stderr to the same place. The second sends stderr to where stdout points at that moment, the terminal, and only then stdout to `f`.

**15.** `Restart=` and `RestartSec=` after a crash. `TimeoutStopSec=` during a stop: SIGTERM, then this waiting time, then SIGKILL.

</details>

**Tomorrow: networking — the other N/A.**
