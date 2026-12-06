# Plan the robot

## Plan a robot: three nodes

Now a small robot. Three nodes share two topics. A topic is a named channel that carries one payload type. The lane is how a topic's messages travel from publisher to readers.

```mermaid
flowchart TB
    accTitle: The three nodes of your first robot and their topics
    accDescr: lidar runs every 20 ms and publishes sensor/range on the safe lane, which brake and drive both read. drive also reads cmd/velocity on the kernel lane, published by a pad or a planner that this tutorial does not write.
    lidar("lidar<br/>every 20 ms"):::prog
    range(["sensor/range<br/>SafeLane"]):::chan
    brake("brake<br/>every 20 ms"):::prog
    drive("drive<br/>every 20 ms"):::prog
    velocity(["cmd/velocity<br/>KernelLane"]):::chan
    pad("a pad, a planner<br/>(not written here)"):::ext
    lidar --> range
    range --> brake
    range --> drive
    pad --> velocity
    velocity --> drive
```

`lidar` reads a distance sensor and publishes it. `brake` and `drive` both read it. `drive` also reads a velocity command, which a pad or a planner would publish. This tutorial does not write that part.

## Define the topics once

Put every topic's name, payload and lane in one file, and have each program use it. No program states a fact twice, so two programs that import the same definition cannot disagree. Save this as `app/robot_topics.rs`.

```rust
// app/robot_topics.rs

// Each program uses some of these definitions and not others.
#![allow(dead_code)]

use periodic::{KernelLane, SafeLane, Topic};
pub use robot_messages::{geometry::Twist, sensor::Range};

/// The front range sensor's readings, in the `range_front` frame: one writer, so the safe
/// lane.
pub const SENSOR_RANGE: Topic<Range, SafeLane> = Topic::new("sensor/range");

/// Velocity commands, in the `base_link` frame: a pad and a planner both write them, so
/// the kernel lane.
pub const CMD_VELOCITY: Topic<Twist, KernelLane> = Topic::new("cmd/velocity");
```

`Range` and `Twist` are standard payloads from the `robot_messages` crate. The lane is a choice per topic. A sensor with one writer, read only by nodes, takes the safe lane. A command that a pad and a planner both write takes the kernel lane. The counter in the first lesson used the kernel lane for a different reason: a kernel-lane topic keeps its newest 8 publications, which a tool such as `topic echo` can show.
