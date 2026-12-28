"""Allow a native-build skip only for a nonempty documentation-only PR."""
import subprocess
import sys


def docs_only(paths):
    return bool(paths) and all(
        path in (b"README.md", b"PLAN.md")
        or (path.startswith(b"docs/") and path.endswith(b".md"))
        or (path.startswith(b"docs/images/") and path.endswith(b".png"))
        for path in paths
    )


if __name__ == "__main__":
    assert docs_only([b"README.md", b"PLAN.md", b"docs/guide.md", b"docs/images/example.png"])
    assert not docs_only([])
    assert not docs_only([b"docs/images/example.png", b"sensors/wifi.m"])
    assert not docs_only([b".github/workflows/ci.yml"])
    assert not docs_only([b"docs/unknown"])
    base, head = sys.argv[1:]
    # Keep both paths of a rename and preserve unusual filenames verbatim.
    changes = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", f"{base}...{head}", "--"]
    )
    paths = changes.rstrip(b"\0").split(b"\0") if changes else []
    print("docs=true" if docs_only(paths) else "docs=false")
