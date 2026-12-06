# Your first node

## Write a counter

A node is a function that TAIL OS runs on a fixed period. Your first one counts how many times it has run and publishes the count. Another program reads it.

```mermaid
flowchart LR
    accTitle: The counter node and its topic
    accDescr: The counter node runs every 100 milliseconds and publishes the count on the topic counter/releases. The topic echo command reads that topic and prints it.
    counter("counter<br/>runs every 100 ms"):::prog
    topic(["counter/releases"]):::chan
    echo("topic echo<br/>prints what it reads"):::svc
    counter --> topic
    topic --> echo
```

Save this file in the `bsp-rpi3` folder as `app/counter/src/main.rs`. You write no `Cargo.toml` and no `main`: the attribute writes the `main`.

```rust
// app/counter/src/main.rs

use periodic::{periodic, KernelLane, Out, Topic};
use wire_plain::WirePlain;

/// What the counter publishes on every release.
#[derive(Clone, Copy, Debug, WirePlain)]
#[repr(C)]
pub struct Releases {
    /// Releases run so far, this one included.
    pub count: u64,
    /// When this release ran [ns since boot].
    pub stamp_ns: u64,
}

/// The counter's releases, published by the counter alone.
const COUNTER_RELEASES: Topic<Releases, KernelLane> = Topic::new("counter/releases");

#[periodic(every = "100ms", on_overrun = Skip, init = 0u64)]
fn counter(count: &mut u64, #[publish(COUNTER_RELEASES)] releases: Out<Releases>) {
    *count += 1;
    releases.publish(Releases { count: *count, stamp_ns: periodic::now() });
}
```

There is no loop and no sleep. `init` builds the state once, and `#[periodic]` runs the function every 100 ms.

## Put the counter on the image and run it

Add this line to the `[disk]` section of `tail.build`, then build the image again. `make-disk.sh` builds the program against the SDK and puts it in `/usr/bin`. Build with `make-disk.sh`, not with `rustc` or `cargo` yourself: the SDK's libraries are prebuilt, and `make-disk.sh` links them for you.

```text
/usr/bin/counter=counter
```

```bash
./make-disk.sh
```

Flash the new `tailos_sd.img` to the SD card as before, boot the Pi, and at the shell start the node in the background. Then list the nodes and read the topic. Your pid and counts will differ.

```bash
sudo dd if=tailos_sd.img of=/dev/sdX bs=4M status=progress
sync
```

```text
tsh> counter &
tsh> node list
counter  pid 5  counter
tsh> topic echo -n 3 --as "count:u64 stamp_ns:u64" counter/releases
# counter/releases: kernel lane, --as, 16 B, layout 0x79e81151
count=1 stamp_ns=161062928
count=2 stamp_ns=260987952
count=3 stamp_ns=360967504
```

Each count is one more release, 100 ms apart. The counter's topic is on the kernel lane because a kernel-lane topic keeps its newest 8 publications, which a tool such as `topic echo` can show. A topic only nodes read can take the safe lane instead.
