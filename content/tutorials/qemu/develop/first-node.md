# Your first node

## Write a counter

A node is a function that TAIL OS runs on a fixed period. Your first one counts how many times it has run and publishes the count. Another program reads it.

```mermaid
flowchart LR
    accTitle: The counter node and its topic
    accDescr: The counter node runs every 100 milliseconds and publishes the count on the topic counter/releases. The topic echo command reads that topic and prints it.
    counter("counter.py<br/>runs every 100 ms"):::prog
    topic(["counter/releases"]):::chan
    echo("topic echo<br/>prints what it reads"):::svc
    counter --> topic
    topic --> echo
```

On the booted image, open a new file with `vi /counter.py`. Press `i` to type. When you are done, press Esc, then type `:wq` and Enter to save. `vi` may keep the indent of the line above when you start a new one, so a line you meant to start at the margin, such as `run()`, can come out indented. To stop it, type `:set noai` and Enter in `vi` before you type the program. If a line still comes out indented, delete the extra spaces before you save; Python is strict about indentation.

```text
vi /counter.py
```

```python
# counter.py

from periodic import periodic, publish, run, now, Payload, Skip, Topic

# What the counter publishes on every release: releases run so far, and when this one ran.
Releases = Payload("count:u64 stamp_ns:u64", "Releases")

# The counter's releases, published by the counter alone.
COUNTER_RELEASES = Topic("counter/releases", Releases, lane="kernel")

count = 0


@periodic(every="100ms", on_overrun=Skip)
def counter(releases=publish(COUNTER_RELEASES)):
    global count
    count += 1
    releases.publish(Releases.instance(count=count, stamp_ns=now()))


run()
```

There is no loop and no sleep. `@periodic` turns the function into a node, and `run()` runs it.

## Run it and read its topic

Start it in the background, wait a few seconds for Python to load, then list the running nodes. `topic echo` reads the topic as any other program would. Your pid and counts will differ. The `tsh>` in the sample stands for the shell prompt, which shows as `/$` on your screen.

```text
tsh> python /counter.py &
tsh> node list
counter  pid 9  python
tsh> topic echo -n 3 --as "count:u64 stamp_ns:u64" counter/releases
# counter/releases: kernel lane, --as, 16 B, layout 0x79e81151
count=2 stamp_ns=3888115504
count=3 stamp_ns=3988053776
count=4 stamp_ns=4088056880
```

Each count is one more release, 100 ms apart. The counter's topic is on the kernel lane because a kernel-lane topic keeps its newest 8 publications, which a tool such as `topic echo` can show. A topic only nodes read can take the safe lane instead.
