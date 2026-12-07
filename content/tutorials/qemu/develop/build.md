# Build the robot

## Write a publisher

A node declares its output on the parameter that publishes it. This one publishes a range reading every 20 ms. Save it as `/publisher.py`, as you saved the counter. The reading is simulated, a range that grows with the count, so it needs no sensor.

```python
from periodic import periodic, publish, run, monotonic_ns, Skip, Topic
from tail_messages import Range, RANGE_INFRARED

# The front ranger's readings, in the `range_front` frame.
FROM_PYTHON = Topic("pair/from_python", Range, lane="kernel")

count = 0


@periodic(every="20ms", on_overrun=Skip)
def sensor(reading=publish(FROM_PYTHON)):
    global count
    count += 1
    reading.publish(Range.instance(stamp_ns=monotonic_ns(), radiation_type=RANGE_INFRARED,
                                   field_of_view=0.05, min_range=0.02, max_range=4.0,
                                   range=0.25 * count, variance=0.0))


run()
```

On every release the body gets an `Out` in that parameter. `reading.publish(value)` hands it the release's value, and the framework publishes it once the body returns. A node that reads hardware stamps with `monotonic_ns()`, the instant it read the device.

## Write a node that reads two topics

`drive` passes the commanded velocity on while the range reading says the way is clear, and publishes a stop otherwise. Save it as `/drive.py`.

```python
from periodic import periodic, publish, run, subscribe, Skip, Topic
from tail_messages import Range, Twist, Vector3

# Velocity commands, in the `base_link` frame.
CMD_VELOCITY = Topic("cmd/velocity", Twist, lane="kernel")
# The front ranger's readings, in the `range_front` frame.
SENSOR_RANGE = Topic("sensor/range", Range, lane="safe")
# The velocity the drive is given, in the `base_link` frame.
DRIVE_VELOCITY = Topic("drive/velocity", Twist, lane="safe")

STOP_WITHIN_M = 0.3
STILL = Vector3.instance(x=0.0, y=0.0, z=0.0)
STOP = Twist.instance(linear=STILL, angular=STILL)


@periodic(every="20ms", on_overrun=Skip)
def drive(command=subscribe(CMD_VELOCITY, stale_after="310ms"),
          lidar=subscribe(SENSOR_RANGE, stale_after="70ms"),
          velocity=publish(DRIVE_VELOCITY)):
    twist, reading = command.get(), lidar.get()
    if twist is not None and reading is not None and reading.range > STOP_WITHIN_M:
        velocity.publish(twist)
    else:
        # The command or the range is absent or stale, or an obstacle is close.
        velocity.publish(STOP)


run()
```

Two inputs on two lanes, each with its own bound, and one output. A command may be 310 ms old and still be used. A range reading may be only 70 ms old. `get()` returns `None` both when nothing has arrived and when what it holds is too old, so one `else` branch covers a sensor that goes quiet and one that never came up.

## Write a node that publishes two topics

`steer` steers towards x = 2 m. It commands a velocity on every release that has a usable odometry reading. On the releases when the robot stands still, it also reports where it stopped. Save it as `/steer.py`.

```python
from periodic import periodic, publish, run, subscribe, Payload, Skip, Topic
from tail_messages import Odometry, Twist, Vector3

DriveState = Payload("stamp_ns:u64 x:f64 y:f64", "DriveState")

# The robot's estimated pose and velocity, in the `odom` frame.
ODOMETRY = Topic("odometry", Odometry, lane="safe")
# Velocity commands, in the `base_link` frame.
CMD_VELOCITY = Topic("cmd/velocity", Twist, lane="kernel")
# Where the robot last stood still, in the `odom` frame.
DRIVE_STATE = Topic("drive/state", DriveState, lane="kernel")

GOAL_X_M = 2.0
GAIN_PER_S = 0.5
STILL_BELOW_M_S = 0.01

# Built once and rewritten on every release: an output keeps a reference until the body
# returns, and packs it then.
velocity = Twist.instance(linear=Vector3.instance(x=0.0, y=0.0, z=0.0),
                          angular=Vector3.instance(x=0.0, y=0.0, z=0.0))
stop = DriveState.instance(stamp_ns=0, x=0.0, y=0.0)


@periodic(every="20ms", on_overrun=Skip)
def drive(odometry=subscribe(ODOMETRY, stale_after="50ms"),
          command=publish(CMD_VELOCITY),
          state=publish(DRIVE_STATE)):
    reading = odometry.get()
    if reading is None:
        return                          # absent or stale: neither output publishes
    velocity.linear.x = GAIN_PER_S * (GOAL_X_M - reading.pose.position.x)
    command.publish(velocity)
    if abs(reading.twist.linear.x) < STILL_BELOW_M_S:
        stop.stamp_ns = reading.stamp_ns
        stop.x, stop.y = reading.pose.position.x, reading.pose.position.y
        state.publish(stop)


run()
```

Run any of your nodes the way you ran the counter, in the background with `&`. Start the publisher first, or start them all within ten seconds: a safe-lane input waits up to ten seconds for its publisher, and a node that waited that long exits with an error. A kernel-lane input opens at once.
