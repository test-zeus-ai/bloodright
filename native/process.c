#define _DARWIN_C_SOURCE
#define _GNU_SOURCE

#define _POSIX_C_SOURCE 200809L
#define _XOPEN_SOURCE 700
#include <errno.h>
#include <fcntl.h>
#include <ftw.h>
#include <poll.h>
#include <signal.h>
#include <spawn.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef __linux__
#include <sys/prctl.h>
#endif
#include <sys/stat.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

extern char **environ;
static int input = -1, output = -1;
static pid_t browser = -1;
static char profile[4096];
static char launch_note[320];
static volatile sig_atomic_t cancelled;

static void on_signal(int signal_number) { cancelled = signal_number; }

int32_t pwb_init(void) {
    struct sigaction action = {0};
    action.sa_handler = on_signal;
    sigemptyset(&action.sa_mask);
    if (sigaction(SIGTERM, &action, NULL) || sigaction(SIGINT, &action, NULL)) return -1;
    /* Keep ignoring SIGHUP when the caller asked for that, for example with nohup. */
    struct sigaction previous;
    if (sigaction(SIGHUP, NULL, &previous)) return -1;
    if (previous.sa_handler != SIG_IGN && sigaction(SIGHUP, &action, NULL)) return -1;
#ifdef __linux__
    /* Adopt orphaned Chromium helpers so cleanup can reap them when PID 1 does not. */
    (void)prctl(PR_SET_CHILD_SUBREAPER, 1L, 0L, 0L, 0L);
#endif
    action.sa_handler = SIG_IGN;
    return sigaction(SIGPIPE, &action, NULL);
}

int32_t pwb_cancelled(void) { return cancelled; }
void pwb_exit(int32_t code) { exit(code); }

static void close_slot(int *fd) {
    if (*fd >= 0) { close(*fd); *fd = -1; }
}

static int remove_entry(const char *path, const struct stat *info, int kind, struct FTW *where) {
    (void)info; (void)kind; (void)where;
    return remove(path);
}

static int remove_profile(void) {
    if (!profile[0]) return 0;
    if (nftw(profile, remove_entry, 16, FTW_DEPTH | FTW_PHYS) < 0 && errno != ENOENT) return -1;
    profile[0] = 0;
    return 0;
}

static int make_pipe(int ends[2]) {
    int originals[2];
    if (pipe(originals)) return -1;
    ends[0] = fcntl(originals[0], F_DUPFD_CLOEXEC, 10);
    ends[1] = fcntl(originals[1], F_DUPFD_CLOEXEC, 10);
    close(originals[0]); close(originals[1]);
    return ends[0] < 0 || ends[1] < 0 ? -1 : 0;
}

static int absolute_path(char *path, size_t capacity, const uint8_t *bytes, size_t length) {
    if (!length || length >= capacity || bytes[0] != '/' || memchr(bytes, 0, length)) return -1;
    memcpy(path, bytes, length);
    path[length] = 0;
    return 0;
}

int32_t pwb_spawn(const uint8_t *executable, size_t executable_length,
                  const uint8_t *root, size_t root_length) {
    char program[4096], directory[4096], arg[4128];
    int to_browser[2] = {-1, -1}, from_browser[2] = {-1, -1};
    int status = -1;
    if (browser > 0 || profile[0] || cancelled ||
        absolute_path(program, sizeof program, executable, executable_length) ||
        absolute_path(directory, sizeof directory, root, root_length)) return -1;
    int length = snprintf(profile, sizeof profile, "%s/pwb-browser-XXXXXX", directory);
    if (length <= 0 || (size_t)length >= sizeof profile || !mkdtemp(profile)) {
        snprintf(launch_note, sizeof launch_note, "profile directory: %s", strerror(errno));
        profile[0] = 0;
        return -1;
    }
    char errors[4128];
    snprintf(errors, sizeof errors, "%s/pwb-stderr.log", profile);
    snprintf(arg, sizeof arg, "--user-data-dir=%s", profile);
    if (make_pipe(to_browser) || make_pipe(from_browser)) goto done;
    if (fcntl(to_browser[1], F_SETFL, O_NONBLOCK) < 0 ||
        fcntl(from_browser[0], F_SETFL, O_NONBLOCK) < 0) goto done;

    posix_spawn_file_actions_t files;
    posix_spawnattr_t attrs;
    if (posix_spawn_file_actions_init(&files)) goto done;
    if (posix_spawnattr_init(&attrs)) {
        posix_spawn_file_actions_destroy(&files);
        goto done;
    }
    sigset_t empty, defaults;
    sigemptyset(&empty); sigemptyset(&defaults);
    sigaddset(&defaults, SIGPIPE);
    int error = posix_spawnattr_setflags(&attrs, POSIX_SPAWN_SETPGROUP |
        POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
    if (!error) error = posix_spawnattr_setpgroup(&attrs, 0);
    if (!error) error = posix_spawnattr_setsigmask(&attrs, &empty);
    if (!error) error = posix_spawnattr_setsigdefault(&attrs, &defaults);
    if (!error) error = posix_spawn_file_actions_adddup2(&files, to_browser[0], 3);
    if (!error) error = posix_spawn_file_actions_adddup2(&files, from_browser[1], 4);
    if (!error) error = posix_spawn_file_actions_addopen(&files, 0, "/dev/null", O_RDONLY, 0);
    if (!error) error = posix_spawn_file_actions_addopen(&files, 1, "/dev/null", O_WRONLY, 0);
    if (!error) error = posix_spawn_file_actions_addopen(&files, 2, errors, O_WRONLY | O_CREAT | O_APPEND, 0600);
    char *argv[] = {program, "--headless", "--remote-debugging-pipe", arg,
        "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
        "--disable-dev-shm-usage", "--no-startup-window", "--window-size=1280,720", NULL};
    if (!error) error = posix_spawn(&browser, program, &files, &attrs, argv, environ);
    if (error) snprintf(launch_note, sizeof launch_note, "browser executable: %s", strerror(error));
    posix_spawnattr_destroy(&attrs);
    posix_spawn_file_actions_destroy(&files);
    if (!error) {
        input = to_browser[1]; to_browser[1] = -1;
        output = from_browser[0]; from_browser[0] = -1;
        status = 0;
    }
done:
    close_slot(&to_browser[0]); close_slot(&to_browser[1]);
    close_slot(&from_browser[0]); close_slot(&from_browser[1]);
    if (status) {
        browser = -1;
        if (remove_profile()) return -2;
    }
    return status;
}

/* One printable line explaining a failed launch. Prefer FATAL, then ERROR, then the first line. */
int32_t pwb_launch_error(uint8_t *bytes, size_t length) {
    if (!launch_note[0] && profile[0]) {
        char path[4128], text[8192];
        snprintf(path, sizeof path, "%s/pwb-stderr.log", profile);
        int fd = open(path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
        ssize_t count = fd < 0 ? 0 : read(fd, text, sizeof text - 1);
        if (fd >= 0) close(fd);
        if (count < 0) count = 0;
        for (ssize_t at = 0; at < count; at++) if (!text[at]) text[at] = ' ';
        text[count] = 0;
        const char *line = strstr(text, "FATAL:");
        if (!line) line = strstr(text, "ERROR:");
        if (!line) line = text;
        size_t size = strcspn(line, "\r\n");
        snprintf(launch_note, sizeof launch_note, "%.*s", (int)(size > 300 ? 300 : size), line);
    }
    size_t size = strlen(launch_note);
    if (size > length) size = length;
    for (size_t at = 0; at < size; at++) {
        unsigned char c = (unsigned char)launch_note[at];
        bytes[at] = c < 32 || c > 126 ? '?' : c;
    }
    return (int32_t)size;
}

/* Zero when a new file can be created at path, 1 when it exists, -1 otherwise. */
int32_t pwb_can_create(const uint8_t *path, size_t length) {
    char destination[4096];
    struct stat info;
    if (absolute_path(destination, sizeof destination, path, length)) return -1;
    if (!lstat(destination, &info)) return 1;
    if (errno != ENOENT) return -1;
    char *slash = strrchr(destination, '/');
    slash[slash == destination ? 1 : 0] = 0;
    return !stat(destination, &info) && S_ISDIR(info.st_mode) && !access(destination, W_OK | X_OK) ? 0 : -1;
}

/* Positive byte count, zero when not ready, -1 on EOF/fault, -2 on cancellation. */
static int32_t transfer(int fd, uint8_t *read_buffer, const uint8_t *write_buffer,
                        size_t length, int32_t budget) {
    if (cancelled) return -2;
    if (fd < 0 || !length) return -1;
    struct pollfd watch = {fd, write_buffer ? POLLOUT : POLLIN, 0};
    // Some pipe implementations keep a descriptor open briefly after process exit.
    // Observe the owned child without reaping it and cap each poll interval.
    int ready = poll(&watch, 1, budget > 50 ? 50 : budget);
    if (!ready && browser > 0) {
        siginfo_t info = {0};
        if (!waitid(P_PID, (id_t)browser, &info, WEXITED | WNOHANG | WNOWAIT) && info.si_pid == browser) return -1;
    }
    if (ready > 0 && (watch.revents & (POLLHUP | POLLERR | POLLNVAL)) &&
        !(watch.revents & (write_buffer ? POLLOUT : POLLIN))) return -1;
    if (cancelled) return -2;
    if (!ready || (ready < 0 && errno == EINTR)) return 0;
    if (ready < 0) return -1;
    ssize_t count = write_buffer ? write(fd, write_buffer, length) : read(fd, read_buffer, length);
    if (count < 0 && (errno == EAGAIN || errno == EINTR)) return 0;
    return count <= 0 ? -1 : (int32_t)count;
}

int32_t pwb_read(uint8_t *bytes, size_t length, int32_t budget) {
    return transfer(output, bytes, NULL, length, budget);
}
int32_t pwb_write(const uint8_t *bytes, size_t length, int32_t budget) {
    return transfer(input, NULL, bytes, length, budget);
}
void pwb_end_input(void) { close_slot(&input); }

static int64_t monotonic_ms(void) {
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
}

/* Keep the group identity pinned through escalation by reaping only at the end. */
int32_t pwb_cleanup(void) {
    close_slot(&input);
    close_slot(&output);
    int clean = 0;
    if (browser > 0) {
        int64_t start = monotonic_ms();
        bool term = false, force = false, reaped = false;
        while (monotonic_ms() - start < 2000) {
            siginfo_t info = {0};
            int status = waitid(P_PID, (id_t)browser, &info, WEXITED | WNOHANG | WNOWAIT);
            if (status == 0 && info.si_pid == browser) {
                // Darwin can return EPERM for a group whose only member is the zombie leader.
                // Check the group again after reaping before treating cleanup as complete.
                if (!force) kill(-browser, SIGKILL);
                reaped = waitpid(browser, NULL, WNOHANG) == browser;
                break;
            }
            if (status < 0 && errno != EINTR) break;
            int64_t elapsed = monotonic_ms() - start;
            if (!term && elapsed >= 600) {
                kill(-browser, SIGTERM);
                term = true;
            }
            if (!force && elapsed >= 1200) {
                kill(-browser, SIGKILL);
                force = true;
            }
            struct timespec tick = {0, 10000000};
            nanosleep(&tick, NULL);
        }
        if (!reaped) {
            kill(-browser, SIGKILL);
            reaped = waitpid(browser, NULL, WNOHANG) == browser;
        }
        bool gone = false;
        while (monotonic_ms() - start < 2200) {
            while (waitpid(-browser, NULL, WNOHANG) > 0) {}
            if (kill(-browser, 0) < 0 && errno == ESRCH) { gone = true; break; }
            struct timespec tick = {0, 10000000};
            nanosleep(&tick, NULL);
        }
        if (!reaped || !gone) clean = -1;
        browser = -1;
    }
    if (remove_profile()) clean = -1;
    return clean;
}

int32_t pwb_save(const uint8_t *path, size_t length, const uint8_t *bytes, size_t size) {
    char destination[4096];
    if (absolute_path(destination, sizeof destination, path, length)) return -1;
    int fd = open(destination, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
    if (fd < 0) return -1;
    for (size_t offset = 0; offset < size;) {
        ssize_t count = write(fd, bytes + offset, size - offset);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) { close(fd); unlink(destination); return -1; }
        offset += (size_t)count;
    }
    if (close(fd)) { unlink(destination); return -1; }
    return 0;
}

/* Local regular files only. The extra-byte check detects an oversized input. */
int32_t pwb_read_file(const uint8_t *path, size_t length, uint8_t *bytes, size_t size) {
    char source[4096];
    if (absolute_path(source, sizeof source, path, length)) return -1;
    int fd = open(source, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
    if (fd < 0) return -1;
    struct stat info;
    if (fstat(fd, &info) || !S_ISREG(info.st_mode) || info.st_size < 0 ||
        (uintmax_t)info.st_size >= size) { close(fd); return -1; }
    size_t offset = 0;
    while (offset < size) {
        ssize_t count = read(fd, bytes + offset, size - offset);
        if (count < 0 && errno == EINTR) continue;
        if (count < 0) { close(fd); return -1; }
        if (!count) break;
        offset += (size_t)count;
    }
    close(fd);
    return offset < size ? (int32_t)offset : -1;
}

void pwb_pause(int32_t ms) {
    if (!cancelled && ms > 0) {
        struct timespec delay = {ms / 1000, (ms % 1000) * 1000000L};
        nanosleep(&delay, NULL);
    }
}
