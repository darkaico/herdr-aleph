# How Aleph reads Codex and Claude

[Back to the README](../README.md)

**Quota** tells you how much of a provider’s usage window you’ve used. **Activity** tells you what’s happening on this Mac right now. The two readings come from different sources, so you can see a quota even when activity is unavailable.

| Reading | Local source | Network request by Aleph | Refresh while visible |
| --- | --- | --- | --- |
| Codex quota | Session logs | None | 60 seconds |
| Claude quota | Claude Code sign-in and cached usage | Anthropic usage API | 60 seconds |
| Codex activity | Running Codex app server | None | 10 seconds, panel or dialog |
| Claude activity | Session files and process checks | None | 10 seconds, panel or dialog |

The [Herdr view](../mods/herdr-aleph/main.js) checks once a second for work. Views sharing the same [feed](../mods/herdr-aleph/feed.js) reuse readings and skip requests already in progress. The intervals above are minimums. When several readings are due, Aleph can fetch them in parallel. Compact bars alone never trigger activity checks.

## Codex

```mermaid
sequenceDiagram
    participant A as Aleph
    participant L as Local logs
    participant H as Node helper
    participant S as Local Codex server
    par Quota due
        A->>L: Scan recent session logs
        L-->>A: Quota snapshots
        A->>A: Hide expired windows
    and Activity due in panel or dialog
        A->>H: Count loaded threads
        H->>S: Read thread states over local socket
        S-->>H: States and wait flags
        opt Idle thread
            H->>S: Check latest turn status
            S-->>H: Turn status
        end
        H-->>A: Counts by state
    end
```

The [quota reader](../mods/herdr-aleph/codex.js) scans the last 1 MiB of each of the six most recently modified rollout logs under `$CODEX_HOME/sessions` (default `~/.codex/sessions`). It selects the newest usable rate-limit snapshot for the five-hour or weekly window. The age shown is the age of that snapshot. Usage on another device can take time to appear here.

**No local usage** means the scan found no usable snapshot. **Snapshot expired** means all recorded windows have reset since the snapshot. Aleph waits for fresh local data instead of assuming zero usage.

The [activity helper](../mods/herdr-aleph/activity.mjs) counts loaded threads, including those waiting for approval or input. It checks the latest turn of idle threads to distinguish completed work from failures. Only counts reach the display. If the socket is unavailable, Aleph drops the old counts and leaves the server stopped.

## Claude Code

```mermaid
sequenceDiagram
    participant A as Aleph
    participant L as Local storage
    participant C as Anthropic API
    opt First usage check
        A->>L: Read cached usage
        L-->>A: Last reading and time, if saved
    end
    par Quota due
        A->>L: Look up Claude Code sign-in
        L-->>A: Sign-in if available
        A->>C: Request usage
        alt Valid response
            C-->>A: Usage and reset times
            A->>L: Save reading and time
        else Error or timeout
            A->>A: Keep prior reading and flag error
        end
    and Activity due in panel or dialog
        A->>L: Check session files and live processes
        L-->>A: Live session states
        A->>A: Count busy and total sessions
    end
```

The feed checks macOS Keychain first and falls back to the Claude Code credentials file. It uses the existing sign-in for Anthropic’s OAuth usage endpoint. This request sends no session logs or prompts and runs no inference.

Aleph saves the [parsed usage](../mods/herdr-aleph/system.js) and timestamp in Herdr’s mod data under `data/herdr-aleph/usage.json`. The cache contains no sign-in token. Reopening the panel within a minute of a saved reading reuses it. If a refresh fails, the previous reading may still be visible. For a sign-in error, open Claude Code to refresh the sign-in. For rate limiting, wait for a later poll.

Activity comes from `~/.claude/sessions`. Aleph checks that the process associated with each session file is still running before counting it. A busy count of zero means none of the detected sessions are busy. An unavailable reading means Aleph couldn’t complete the check.
