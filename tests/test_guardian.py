"""Exercise the Windows scheduled backup command against disposable Git repositories."""

import shutil
import subprocess
import time
from pathlib import Path

import pytest

POWERSHELL = shutil.which("powershell.exe")
GIT = shutil.which("git")
ROOT = Path(__file__).resolve().parents[1]
pytestmark = pytest.mark.skipif(not POWERSHELL or not GIT, reason="Requires Windows PowerShell and Git")


def git(repo, *args, check=True):
    return subprocess.run(
        [GIT, "-C", str(repo), *args], check=check, capture_output=True, text=True, timeout=20,
    )


def configure_author(repo):
    git(repo, "config", "user.name", "Guardian fixture")
    git(repo, "config", "user.email", "guardian@example.com")
    git(repo, "config", "commit.gpgsign", "false")


def write_hook(repo, relative_path, body):
    hook = repo / relative_path
    hook.write_bytes(f"#!/bin/sh\n{body}\n".encode("ascii"))


def heads(work, remote):
    return git(work, "rev-parse", "HEAD").stdout.strip(), git(remote, "rev-parse", "refs/heads/main").stdout.strip()


def command(work):
    return [POWERSHELL, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
            "-File", str(work / "scripts/backup.ps1")]


def backup(work):
    return subprocess.run(command(work), cwd=work, capture_output=True, text=True, timeout=40)


@pytest.fixture
def repos(tmp_path):
    work = tmp_path / "working copy"
    remote = tmp_path / "remote.git"
    work.mkdir()
    remote.mkdir()
    git(work, "init", "-b", "main")
    git(remote, "init", "--bare", "-b", "main")
    configure_author(work)
    git(work, "remote", "add", "origin", str(remote))
    (work / "scripts").mkdir()
    shutil.copyfile(ROOT / "scripts/backup.ps1", work / "scripts/backup.ps1")
    shutil.copyfile(ROOT / ".gitignore", work / ".gitignore")
    (work / "first.md").write_text("untracked fixture\n", encoding="utf-8")
    result = backup(work)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "BACKUP SUCCEEDED" in result.stdout
    return work, remote


def test_normal_backup_and_clean_sync(repos):
    work, remote = repos
    assert "first.md" in git(remote, "ls-tree", "--name-only", "main").stdout
    before = heads(work, remote)
    assert before[0] == before[1]
    result = backup(work)
    assert result.returncode == 0
    assert "already synchronized" in result.stdout
    assert heads(work, remote) == before


def test_failed_push_is_retried_even_on_clean_worktree(repos):
    work, remote = repos
    write_hook(remote, "hooks/pre-receive", "exit 1")
    (work / "second.md").write_text("pending push\n", encoding="utf-8")
    result = backup(work)
    assert result.returncode != 0 and "Push failed" in result.stdout
    local, live = heads(work, remote)
    assert local != live
    assert not git(work, "status", "--porcelain").stdout
    write_hook(remote, "hooks/pre-receive", "exit 0")
    result = backup(work)
    assert result.returncode == 0 and "Found unpushed local commits" in result.stdout
    assert heads(work, remote) == (local, local)


def test_connectivity_failure_is_reported_on_clean_worktree(repos):
    work, remote = repos
    git(work, "remote", "set-url", "origin", str(work.parent / "unreachable.git"))
    result = backup(work)
    assert result.returncode != 0 and "Unable to contact origin" in result.stdout
    git(work, "remote", "set-url", "origin", str(remote))
    assert backup(work).returncode == 0


def test_divergence_and_remote_ahead_are_refused(repos):
    work, remote = repos
    other = work.parent / "other"
    git(work.parent, "clone", str(remote), str(other))
    configure_author(other)
    git(other, "commit", "--allow-empty", "-m", "incoming")
    git(other, "push", "origin", "main")
    before = heads(work, remote)
    result = backup(work)
    assert result.returncode != 0 and "Origin is ahead" in result.stdout
    assert heads(work, remote) == before
    git(work, "commit", "--allow-empty", "-m", "independent work")
    before = heads(work, remote)
    result = backup(work)
    assert result.returncode != 0 and "diverged" in result.stdout
    assert heads(work, remote) == before


def test_commit_failure_preserves_staged_changes(repos):
    work, remote = repos
    write_hook(work, ".git/hooks/pre-commit", "exit 1")
    before = heads(work, remote)
    (work / "staged.md").write_text("keep this change\n", encoding="utf-8")
    result = backup(work)
    assert result.returncode != 0 and "Git commit failed" in result.stdout
    assert heads(work, remote) == before
    assert "staged.md" in git(work, "diff", "--cached", "--name-only").stdout


def test_active_merge_is_left_for_manual_resolution(repos):
    work, remote = repos
    before = heads(work, remote)
    (work / ".git/MERGE_HEAD").write_text(before[0] + "\n", encoding="ascii")
    (work / "merge-notes.md").write_text("untracked merge notes\n", encoding="utf-8")
    result = backup(work)
    assert result.returncode != 0 and "integration operation is in progress" in result.stdout
    assert heads(work, remote) == before
    assert not git(work, "diff", "--cached", "--name-only").stdout


def test_staged_sensitive_path_and_template_contents_are_reviewed(repos):
    work, remote = repos
    before = heads(work, remote)
    (work / ".env.example").write_text("MAPBOX_TOKEN=\n", encoding="utf-8")
    assert backup(work).returncode == 0
    assert heads(work, remote)[0] != before[0]
    local_file = work / ".env.prod"
    local_file.write_text("APP_ENV=production\n", encoding="utf-8")
    git(work, "add", "-f", ".env.prod")
    local_file.unlink()
    before = heads(work, remote)
    result = backup(work)
    assert result.returncode != 0 and "Sensitive local path" in result.stdout
    assert heads(work, remote) == before


def test_outgoing_history_is_scanned_even_if_the_file_was_removed(repos):
    work, remote = repos
    sample = "ghp_" + "Z" * 36
    (work / "example.txt").write_text(sample, encoding="utf-8")
    git(work, "add", "example.txt")
    git(work, "commit", "-m", "add fixture")
    (work / "example.txt").unlink()
    git(work, "add", "-u")
    git(work, "commit", "-m", "remove fixture")
    before = heads(work, remote)
    result = backup(work)
    if sample in result.stdout + result.stderr:
        pytest.fail("The scanner printed the synthetic credential.")
    assert result.returncode != 0 and "Possible credential" in result.stdout
    assert heads(work, remote) == before


def test_scans_staged_blob_even_if_worktree_was_cleaned_up(repos):
    work, remote = repos
    sample = "ghp_" + "Z" * 36
    path = work / "staged.txt"
    path.write_text(sample, encoding="utf-8")
    git(work, "add", "staged.txt")
    path.write_text("harmless working copy\n", encoding="utf-8")
    before = heads(work, remote)
    result = backup(work)
    if sample in result.stdout + result.stderr:
        pytest.fail("The scanner printed the synthetic credential.")
    assert result.returncode != 0 and "Possible credential" in result.stdout
    assert heads(work, remote) == before


@pytest.mark.parametrize("payload, expected", [
    (b"x" * (2 * 1024 * 1024), "BACKUP SUCCEEDED"),
    (b"x" * (2 * 1024 * 1024) + b"\n" + b"ghp_" + b"Z" * 36, "Possible credential"),
    (b"x" * (8 * 1024 * 1024 + 1), "Oversized file"),
    (b"\x00\xff\x80", "Binary or"),
])
def test_large_and_binary_handling(repos, payload, expected):
    work, remote = repos
    (work / "sample.txt").write_bytes(payload)
    before = heads(work, remote)
    result = backup(work)
    assert expected in result.stdout
    if expected == "BACKUP SUCCEEDED":
        assert result.returncode == 0
        local, live = heads(work, remote)
        assert local == live != before[0]
    else:
        assert result.returncode != 0
        assert heads(work, remote) == before
        assert not git(work, "diff", "--cached", "--name-only").stdout


def test_concurrent_invocation_never_touches_the_active_backup(repos):
    work, remote = repos
    write_hook(work, ".git/hooks/pre-commit",
               'touch .git/guardian-entered\nwhile test ! -e .git/guardian-release; do sleep 0.1; done')
    (work / "new.md").write_text("concurrent fixture\n", encoding="utf-8")
    first = subprocess.Popen(command(work), cwd=work, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        deadline = time.monotonic() + 15
        while not (work / ".git/guardian-entered").exists() and first.poll() is None:
            if time.monotonic() >= deadline:
                pytest.fail("The first backup did not reach its commit hook.")
            time.sleep(0.05)
        assert first.poll() is None
        second = backup(work)
        assert second.returncode == 75 and "holds the repository lock" in second.stdout
    finally:
        (work / ".git/guardian-release").touch()
        out, errors = first.communicate(timeout=30)
    assert first.returncode == 0, out + errors
    local, live = heads(work, remote)
    assert local == live
