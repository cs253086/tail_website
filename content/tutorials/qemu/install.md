# Install TAIL OS in QEMU

## Install QEMU

QEMU pretends to be a Raspberry Pi 3, so you need no board. You need a Linux computer.

```bash
sudo apt-get update
sudo apt-get install -y qemu-system-arm qemu-utils
```

## Download the launcher and run it

The launcher downloads TAIL OS, checks it, and starts it. The first run downloads about 15 MiB, which unpacks to about 263 MiB in the cache. It shows no progress until it is done, so on a slow connection it can look stuck: wait for the prompt.

```bash
curl -O https://tail-os.com/downloads/run_tailos_qemu.sh
chmod +x run_tailos_qemu.sh
./run_tailos_qemu.sh
```

When it works, you see the TAIL OS shell:

```text
TAIL OS Shell (tsh)
Type 'exit' to quit, 'help' for built-in commands.

/$
```

## See what just booted

TAIL OS started in a few steps, from the emulated board up to the shell.

```mermaid
flowchart TB
    accTitle: How TAIL OS boots in QEMU
    accDescr: QEMU emulates a Raspberry Pi 3 and loads tail_qemu.rfs. The startup code hands over to the kernel. The kernel starts the user-space servers, and the last thing started is the tsh shell.
    qemu("QEMU<br/>emulates a Raspberry Pi 3"):::ext
    startup("aarch64-startup<br/>early boot"):::hw
    kernel("kernel<br/>process, thread, IPC"):::kern
    servers("servers<br/>serial, SD card, files, network"):::svc
    tsh("tsh<br/>the shell"):::prog
    qemu --> startup
    startup --> kernel
    kernel --> servers
    servers --> tsh
```

QEMU loads the image, the startup code switches the processor into its normal mode, and the kernel starts each server. The shell comes last.

## Try the shell

Type each command at the `/$` prompt and wait for the prompt to return before the next one.

```text
/$ ls /
etc       hello.py  usr
```

## Look at the processes

```text
/$ ps
PID    PPID   STATE      THREADS  NAME
0      -      LOADING    0        startup
1      -      RUNNING    11       kernel
2      -      RUNNING    2        uart_pl011
3      -      RUNNING    3        log_server
4      -      RUNNING    1        pipe_server
5      -      RUNNING    2        dwc2_rpi3
6      -      RUNNING    4        network
8      -      RUNNING    5        gpio_rpi3
9      -      RUNNING    1        sd_sdhost_rpi3
10     -      RUNNING    1        read_only_file_system_server
11     -      RUNNING    1        fat_file_system_server
13     -      RUNNING    1        tsh
14     13     RUNNING    1        ps
```

Your pids and thread counts may differ by a build. This is what a microkernel looks like from the inside. The serial driver, the USB and SD card drivers, both filesystems and the network stack are not part of `kernel`. Each one is a process of its own, listed here beside the shell.

## Run a Python program

```text
/$ python /hello.py
hello from tailos
```

## Leave QEMU

Press **Ctrl-A**, then a lowercase **x**. QEMU prints this and you are back at your own shell:

```text
QEMU: Terminated
```
