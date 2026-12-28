from pathlib import Path

from fastapi.responses import FileResponse

# Files come from branches and plugins, so an HTML page among them is untrusted, and it is served from the same address
# as an API that hands out shells. `sandbox` gives it an origin of its own, and with no connections or forms
# its scripts can't call that API (cross-origin POSTs and websockets would otherwise get through).
SANDBOX = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'"


def project_file(path: Path) -> FileResponse:
    """A file as it is on disk, safe to open as a page."""
    # Files change under agents: without no-cache, browsers cache by Last-Modified and keep showing stale content.
    return FileResponse(path, headers={"Cache-Control": "no-cache", "Content-Security-Policy": SANDBOX})
