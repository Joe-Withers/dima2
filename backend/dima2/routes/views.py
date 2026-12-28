import json
import os
from pathlib import Path

from fastapi import APIRouter, HTTPException

from .. import db
from ..served import project_file

router = APIRouter()

MAX_FILES = 5000  # per source: a runaway symlink or huge plugin must not hang the page
MAX_BYTES = 1_000_000
SKIP_DIRS = {".git", "node_modules", "__pycache__"}

# (group, directory relative to a source's base) for a project or the home dir
CONFIG_GROUPS = [
    ("Agents", ".claude/agents"),
    ("Skills", ".claude/skills"),
    ("Commands", ".claude/commands"),
    ("Flows", ".thenn"),
]
# A plugin's install dir holds the same folders at its top level
PLUGIN_GROUPS = [("Agents", "agents"), ("Skills", "skills"), ("Commands", "commands")]


def walk_files(directory: Path) -> list[Path]:
    """Every file below directory, following symlinked folders (skills are often linked in), without loops."""
    out: list[Path] = []
    seen: set[Path] = set()
    for current, dirs, files in os.walk(directory, followlinks=True):
        real = Path(current).resolve()
        if real in seen:
            dirs[:] = []
            continue
        seen.add(real)
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith("."))
        out += [Path(current) / f for f in sorted(files) if not f.startswith(".")]
        if len(out) >= MAX_FILES:
            break
    return [f for f in out[:MAX_FILES] if f.is_file()]  # is_file skips broken symlinks


def scan_source(source: str, label: str, base: Path, groups: list[tuple[str, str]]) -> list[dict]:
    return [
        {"source": source, "label": label, "group": group, "path": str(f.relative_to(base)), "rel": str(f.relative_to(base / directory))}
        for group, directory in groups
        for f in walk_files(base / directory)
    ]


def read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def active_plugins(project_root: Path) -> list[tuple[str, Path]]:
    """(name, install dir) of the plugin versions Claude Code would load here: user-wide installs, or ones for this project."""
    config = Path.home() / ".claude"
    installed = read_json(config / "plugins" / "installed_plugins.json").get("plugins", {})
    enabled = read_json(config / "settings.json").get("enabledPlugins", {})
    out = []
    for key, installs in installed.items():
        if enabled.get(key) is False or not isinstance(installs, list):
            continue
        usable = [i for i in installs if i.get("scope") == "user" or Path(i.get("projectPath", "")) == project_root]
        usable = [i for i in usable if Path(i.get("installPath", "")).is_dir()]
        if usable:  # several versions can be installed: the most recently updated one is the live one
            out.append((key.split("@")[0], Path(max(usable, key=lambda i: i.get("lastUpdated", ""))["installPath"])))
    return out


def sources(project_root: Path) -> dict[str, tuple[str, Path, list[tuple[str, str]]]]:
    found = {"project": ("Project", project_root, CONFIG_GROUPS)}
    if project_root != Path.home():  # otherwise the project and global sources would be the same folder
        found["global"] = ("Global", Path.home(), CONFIG_GROUPS)
    for name, path in active_plugins(project_root):
        found[f"plugin:{name}"] = (f"Plugin · {name}", path, PLUGIN_GROUPS)
    return found


def parse_frontmatter(text: str) -> tuple[dict[str, str], str]:
    """Split a leading `---` block of `key: value` lines from the body."""
    if not text.startswith("---\n"):
        return {}, text
    head, sep, body = text[4:].partition("\n---")
    if not sep:
        return {}, text
    pairs = (line.partition(":") for line in head.splitlines() if ":" in line)
    return {k.strip(): v.strip() for k, _, v in pairs}, body.lstrip("\n").removeprefix("\n")


def project_root(id: int) -> Path:
    with db.connect() as conn:
        return Path(db.get(conn, "projects", id)["root_path"])


@router.get("/projects/{id}/views")
def list_views(id: int):
    return [e for source, (label, base, groups) in sources(project_root(id)).items() for e in scan_source(source, label, base, groups)]


def listed_file(id: int, source: str, path: str) -> Path:
    found = sources(project_root(id)).get(source)
    if not found:
        raise HTTPException(404, "unknown source")
    label, base, groups = found
    if path not in {e["path"] for e in scan_source(source, label, base, groups)}:  # only files the scanner listed
        raise HTTPException(404, "not a known definition")
    return base / path


@router.get("/projects/{id}/views/page/{source}/{path:path}")
def view_page(id: int, source: str, path: str):
    """A listed file as is, with its path in the URL so an HTML page's relative links resolve."""
    return project_file(listed_file(id, source, path))


@router.get("/projects/{id}/views/file")
def view_file(id: int, path: str, source: str = "project"):
    full = listed_file(id, source, path)
    if full.stat().st_size > MAX_BYTES:
        return {"path": path, "source": source, "frontmatter": {}, "body": "", "raw": "", "unreadable": "File is too large to preview"}
    try:
        text = full.read_text()
    except UnicodeDecodeError:
        return {"path": path, "source": source, "frontmatter": {}, "body": "", "raw": "", "unreadable": "Binary file, no preview"}
    frontmatter, body = parse_frontmatter(text) if path.endswith(".md") else ({}, text)
    return {"path": path, "source": source, "frontmatter": frontmatter, "body": body, "raw": text}
