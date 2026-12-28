from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import PlainTextResponse
from starlette.websockets import WebSocketClose


class SameOriginOnly:
    """Refuse websockets and changes requested by another site's page.

    Browsers let any page open a websocket or send a simple POST to localhost, which here means typing into a terminal or
    archiving a worktree. They always say where such a request came from; no Origin means it isn't from a browser page
    (e.g. the agent hooks' curl). Reads pass: browsers already keep their responses from other sites.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        websocket = scope["type"] == "websocket"
        if websocket or (scope["type"] == "http" and scope["method"] not in ("GET", "HEAD", "OPTIONS")):
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            # A sandboxed page's origin is "null", which has no host and so never matches.
            if origin is not None and urlsplit(origin).netloc.lower() != headers.get("host", "").lower():
                refuse = WebSocketClose(1008) if websocket else PlainTextResponse("request from another site", 403)
                return await refuse(scope, receive, send)
        await self.app(scope, receive, send)
