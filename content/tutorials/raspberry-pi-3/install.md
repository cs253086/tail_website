# Install TAIL OS on a Raspberry Pi 3

## What you need

You build the SD card yourself on a Linux computer, then put it in the Pi. A USB-to-TTL serial adapter gives you the shell.

- A Raspberry Pi 3B or 3B+
- A microSD card, 8 GB or more
- A USB-to-TTL serial adapter, 3.3 V (FTDI, CP2102 or similar)
- A 5 V, 2.5 A power supply
- A Linux computer to build and flash with

```mermaid
flowchart LR
    accTitle: What connects to what
    accDescr: The Linux computer builds the SD card image and writes it to the microSD card. The card goes into the Raspberry Pi 3. The USB-to-TTL serial adapter joins the Pi's GPIO header to the Linux computer, and the Pi has its own power supply.
    host("Linux computer<br/>builds and flashes"):::ext
    card(["microSD card<br/>tailos_sd.img"]):::chan
    pi("Raspberry Pi 3<br/>runs TAIL OS"):::hw
    serial("USB-to-TTL adapter<br/>the serial console"):::svc
    host --> card
    card --> pi
    pi --> serial
    serial --> host
```

## Install the SDK

The SDK holds the toolchain and the prebuilt operating system. You need `rustup`, `curl` and `tar` first. The download is 289 MiB.

```bash
curl -O https://tail-os.com/downloads/tail-sdk-installer-0.1.0.tar.gz
curl -O https://tail-os.com/downloads/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
```

```bash
tar xzf tail-sdk-installer-0.1.0.tar.gz
cd tail-sdk-installer-0.1.0
./install.sh --prefix ~/tail-sdk
```

The installer ends by compiling a throwaway program, so a successful run means the next step will work.

## Download the BSP and build the image

The board support package (BSP) holds the Pi 3's startup code and drivers, and the script that builds the image. `<install dir>` is the directory you gave the SDK installer, `~/tail-sdk` above.

```bash
curl -fsSLO https://tail-os.com/downloads/bsp-rpi3.zip
curl -fsSLO https://tail-os.com/downloads/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
unzip bsp-rpi3.zip
cd bsp-rpi3
source <install dir>/tail-sdk-env.sh
./make-disk.sh
```

`make-disk.sh` writes `tailos_sd.img`. The first run downloads about 3 MB of Raspberry Pi boot firmware. A BSP and an SDK are published as a pair: if the check rejects your SDK, install the SDK from the same day's downloads.

## Flash the SD card

Replace `/dev/sdX` with your SD card's device. Check it twice: `dd` overwrites whatever it is given.

```bash
sudo dd if=tailos_sd.img of=/dev/sdX bs=4M status=progress
sync
```

## Wire the serial console

Connect the adapter to the Pi's GPIO header. TX goes to the Pi's RX, so the two wires cross.

```text
USB-TTL Adapter          RPi3 GPIO Header
+-----------+            +----------------+
|           |            |                |
|  TX  o----+----------->| Pin 10 (RXD)  |  GPIO 15
|           |            |                |
|  RX  o<---+-----------o| Pin 8  (TXD)  |  GPIO 14
|           |            |                |
|  GND o----+----------->| Pin 6  (GND)  |
|           |            |                |
+-----------+            +----------------+
```

**Do not connect the adapter's VCC or 5V pin to the Pi.** Power the Pi from its own supply.

## Open the serial terminal

On your Linux computer, open the console at 115200 baud. Use either one.

```bash
screen /dev/ttyUSB0 115200
# or
minicom -D /dev/ttyUSB0 -b 115200
```

## Power on

Put the SD card in the Pi and plug in the power. The boot log appears on the serial console, and the shell prompt follows it.

```mermaid
flowchart TB
    accTitle: How the Raspberry Pi 3 boots TAIL OS
    accDescr: The GPU ROM loads bootcode.bin from the boot partition, which loads start.elf. start.elf reads config.txt and loads kernel8.img. The TAIL OS startup code switches from EL3 to EL1 and starts the MMU, then the kernel loads the drivers and servers, mounts the data partition and starts the tsh shell.
    rom("GPU ROM<br/>loads bootcode.bin"):::hw
    boot("bootcode.bin<br/>loads start.elf"):::hw
    elf("start.elf<br/>reads config.txt, loads kernel8.img"):::hw
    startup("TAIL OS startup<br/>EL3 to EL1, MMU on"):::kern
    kernel("TAIL OS kernel<br/>drivers and servers, mounts the data partition"):::kern
    tsh("tsh<br/>the shell"):::prog
    rom --> boot
    boot --> elf
    elf --> startup
    startup --> kernel
    kernel --> tsh
```

```text
/$
```

If nothing appears, check these in order:

- The TX and RX wires are crossed, and the baud rate is 115200.
- The Pi's power LED is on but the activity LED never blinks: the SD card may not be readable. Flash it again.
- `make-disk.sh` rejected the SDK: install the SDK published with the BSP, then run it again.

## Check the image in QEMU first

If the Pi does not boot, run the same image in QEMU, from the `bsp-rpi3` folder. If it works there, the fault is in the hardware or the wiring. QEMU needs at least 2 CPUs.

```bash
qemu-system-aarch64 -M raspi3b -kernel images/tail.rfs -serial mon:stdio \
    -display none -drive file=tailos_sd.img,format=raw,if=sd
```

The QEMU boot log shows four messages that are not faults. QEMU has no Bluetooth controller and no USB device.

```text
route: the stack refused 10.0.2.2 on netdev_usb0: InvalidInput
[FAIL] usb      no device on the root port
[FAIL] bluetoot bt: opcode 0x0c03 — 0 bytes from controller (unpowered / not routed / wrong baud?)
[FAIL] bt       startup failed: TimedOut
```

Leave QEMU with **Ctrl-A**, then a lowercase **x**.
