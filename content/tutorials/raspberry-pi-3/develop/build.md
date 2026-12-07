# Build the robot

## Write a publisher: lidar

`lidar` reads a sensor every 20 ms and publishes the reading, stamped with the time it was taken. This is the whole program, saved as `app/lidar/src/main.rs`.

```rust
// app/lidar/src/main.rs

#[path = "../../robot_topics.rs"]
mod robot_topics;

use periodic::{periodic, Out};
use robot_topics::{Range, SENSOR_RANGE};

#[periodic(every = "20ms", on_overrun = Skip)]
fn lidar(#[publish(SENSOR_RANGE)] range: Out<Range>) {
    range.publish(Range {
        stamp_ns: periodic::monotonic_ns(),
        radiation_type: Range::INFRARED,
        field_of_view: 0.05,
        min_range: 0.02,
        max_range: 8.0,
        range: 4.2,
        variance: 0.0,
    });
}
```

A node that reads hardware stamps its output with `periodic::monotonic_ns()`, the instant it read the device.

The device calls in this lesson are placeholders, so the programs run without any hardware. `lidar` publishes a fixed 4.2 m reading, `brake_for` does nothing, and `Motors::attach()` claims no device. Replace each with your own sensor and actuator code.

## Write a subscriber: brake

`brake` reads `sensor/range` every 20 ms and brakes on it. Save it as `app/brake/src/main.rs`.

```rust
// app/brake/src/main.rs

#[path = "../../robot_topics.rs"]
mod robot_topics;

use periodic::{periodic, Cycle};
use robot_topics::{Range, SENSOR_RANGE};

#[periodic(every = "20ms", on_overrun = Skip)]
fn brake(#[subscribe(SENSOR_RANGE, stale_after = "70ms")] lidar: Cycle<Range>) {
    match lidar.get() {
        Some(reading) => brake_for(reading.range),
        None => brake_for(0.0), // absent or stale
    }
}

// Your actuator call goes here: brake for an obstacle `range` metres away, 0 meaning now.
fn brake_for(_range: f32) {}
```

`stale_after` says how old a reading may be before it counts as absent. When the sensor goes quiet, `get()` returns `None`, so the fail-safe arm runs.

## Write a node with two inputs: drive

`drive` stops for obstacles. It reads a velocity command on the kernel lane and a range reading on the safe lane, each with its own freshness bound. It keeps a device handle between releases. Save it as `app/drive/src/main.rs`.

```rust
// app/drive/src/main.rs

#[path = "../../robot_topics.rs"]
mod robot_topics;

use periodic::{periodic, Cycle};
use robot_topics::{Range, Twist, CMD_VELOCITY, SENSOR_RANGE};

/// The range inside which whatever is ahead is an obstacle [m].
const STOP_WITHIN: f32 = 0.3;

/// The motor driver, and the speed it was last given.
struct Motors {
    speed: f64,
}

impl Motors {
    /// The motors, at rest. Claim the device here.
    fn attach() -> Self {
        Motors { speed: 0.0 }
    }

    /// Drive at the commanded forward speed [m/s].
    fn drive(&mut self, twist: &Twist) {
        self.speed = twist.linear.x;
    }

    /// Stop, if moving.
    fn stop(&mut self) {
        if self.speed != 0.0 {
            self.speed = 0.0;
        }
    }
}

#[periodic(every = "20ms", on_overrun = Skip, safety, init = Motors::attach())]
fn drive(
    motors: &mut Motors,
    #[subscribe(CMD_VELOCITY, stale_after = "310ms")] command: Cycle<Twist>,
    #[subscribe(SENSOR_RANGE, stale_after = "70ms")] range: Cycle<Range>,
) {
    match (command.get(), range.get()) {
        (Some(twist), Some(range)) if range.range > STOP_WITHIN => motors.drive(twist),
        _ => motors.stop(), // no usable command, no usable range, or an obstacle
    }
}
```

A command may be 310 ms old and still be used. A range reading may be only 70 ms old. One `match` arm covers every way either input can be missing.

## Put all three on the image and run them

Add these three lines to the `[disk]` section of `tail.build`, then build the image, flash it and boot, as before.

```text
/usr/bin/lidar=lidar
/usr/bin/brake=brake
/usr/bin/drive=drive
```

At the shell, start the nodes in the background. Start `lidar` first, or start all three within ten seconds: an input waits up to ten seconds for its publisher, and a node that waited that long exits with an error.

```text
lidar &
brake &
drive &
```

No program names another: the framework opens each topic and waits for its publisher. Nothing here publishes `cmd/velocity`, so `drive` runs and stays stopped, because that input is absent.
