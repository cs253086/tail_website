# Plan the robot

## Plan a robot

Now a robot's worth of nodes. A topic is a named channel that carries one payload type. The lane is how a topic's messages travel from publisher to readers. In this plan, `drive` reads a range reading and a velocity command, and publishes the velocity the motors should have.

```mermaid
flowchart LR
    accTitle: The drive node and its topics
    accDescr: A range node publishes sensor/range on the safe lane, and a pad or planner publishes cmd/velocity on the kernel lane. drive reads both every 20 ms and publishes drive/velocity on the safe lane, which the motor driver reads.
    ranger("a range node<br/>(not written here)"):::ext
    pad("a pad, a planner<br/>(not written here)"):::ext
    range(["sensor/range<br/>safe lane"]):::chan
    command(["cmd/velocity<br/>kernel lane"]):::chan
    drive("drive<br/>every 20 ms"):::prog
    velocity(["drive/velocity<br/>safe lane"]):::chan
    motors("the motor driver<br/>(not written here)"):::ext
    ranger --> range
    pad --> command
    range --> drive
    command --> drive
    drive --> velocity
    velocity --> motors
```

The range node, the pad or planner, and the motor driver are not written here. They can be Rust nodes or Python nodes.

## Define a topic once

A topic is defined once, with three facts: its name, its payload and its lane. All three belong to the topic, not to a node, because every end of a topic must agree on them. The lane is `"kernel"`, `"safe"` or `"fast"`, and it has no default.

```python
from tail_messages import Range

# The front ranger's readings, in the `range_front` frame.
SENSOR_RANGE = Topic("sensor/range", Range, lane="safe")
```

This snippet leaves out `from periodic import Topic`; the full programs below import it. Standard payloads such as `Range` and `Twist` come from `tail_messages`, which is generated from the same definitions as Rust's `robot_messages`. A Python node and a Rust node hold one definition.
