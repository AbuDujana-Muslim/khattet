"""Khattet (خطط) — FastAPI backend.

Serves the PWA from ./static and exposes a small API:
  GET  /api/health
  GET  /api/config
  GET  /api/geocode?q=...        place search (Nominatim proxy, cached + throttled)
  GET  /api/route?coords=...     road/foot route + turn steps (OSRM proxy)
  POST /api/assistant            trip assistant (LLM if configured, rules otherwise)
No accounts, no database: trips live on the device.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import re
import time
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import assistant

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

TILE_URL = os.getenv("TILE_URL", "https://tile.openstreetmap.org/{z}/{x}/{y}.png")
TILE_ATTRIBUTION = os.getenv("TILE_ATTRIBUTION", "© OpenStreetMap contributors")
MAX_OFFLINE_TILES = int(os.getenv("MAX_OFFLINE_TILES", "2000"))

# Local vector basemap (PMTiles). Extract it once with the `pmtiles` CLI and drop it in ./data/.
PMTILES_PATH = Path(os.getenv("PMTILES_PATH", BASE_DIR / "data" / "syria.pmtiles"))
PMTILES_ROUTE = "/data/syria.pmtiles"
PMTILES_BOUNDS = [35.6, 32.2, 42.5, 37.4]  # west, south, east, north
PMTILES_MAXZOOM = 15
NOMINATIM_URL = os.getenv("NOMINATIM_URL", "https://nominatim.openstreetmap.org").rstrip("/")
OSRM_DRIVING_URL = os.getenv("OSRM_DRIVING_URL", "https://router.project-osrm.org").rstrip("/")
OSRM_FOOT_URL = os.getenv("OSRM_FOOT_URL", "https://routing.openstreetmap.de/routed-foot").rstrip("/")
CONTACT = os.getenv("CONTACT_EMAIL", "")
USER_AGENT = f"Khattet/1.0 (trip planner PWA{'; ' + CONTACT if CONTACT else ''})"

PMTILES_URL = os.getenv("PMTILES_URL", "").strip()
log = logging.getLogger("khattet")


async def _download_pmtiles() -> None:
    """Fetch syria.pmtiles from PMTILES_URL (GitHub Releases / R2 ...) when it is not on disk yet."""
    tmp = PMTILES_PATH.with_suffix(".part")
    try:
        PMTILES_PATH.parent.mkdir(parents=True, exist_ok=True)
        log.warning("downloading %s ...", PMTILES_URL)
        async with httpx.AsyncClient(follow_redirects=True, timeout=httpx.Timeout(30, read=120)) as c:
            async with c.stream("GET", PMTILES_URL) as r:
                r.raise_for_status()
                with tmp.open("wb") as f:
                    async for chunk in r.aiter_bytes(1 << 20):
                        f.write(chunk)
        tmp.replace(PMTILES_PATH)
        log.warning("syria.pmtiles ready (%d bytes)", PMTILES_PATH.stat().st_size)
    except Exception as e:  # the app keeps working with the raster fallback
        log.error("pmtiles download failed: %s", e)
        with contextlib.suppress(OSError):
            tmp.unlink()


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    task = None
    if PMTILES_URL and not PMTILES_PATH.exists():
        task = asyncio.create_task(_download_pmtiles())   # in the background: the server answers health checks meanwhile
    yield
    if task and not task.done():
        task.cancel()


app = FastAPI(title="Khattet", version="2.0.0", lifespan=lifespan, docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")


class SelectiveGZip:
    """GZip for the app, but never for /data/: Range requests need exact bytes of the file."""

    def __init__(self, app):
        self.app = app
        self.gzip = GZipMiddleware(app, minimum_size=1024)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/data/"):
            await self.app(scope, receive, send)
        else:
            await self.gzip(scope, receive, send)


app.add_middleware(SelectiveGZip)


# ------------------------------------------------------------------ utils
class RateLimiter:
    def __init__(self, limit: int, window: float):
        self.limit, self.window = limit, window
        self.hits: dict[str, list[float]] = {}

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        q = [t for t in self.hits.get(key, []) if now - t < self.window]
        if len(q) >= self.limit:
            self.hits[key] = q
            return False
        q.append(now)
        self.hits[key] = q
        if len(self.hits) > 5000:
            self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}
        return True


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")


class TTLCache:
    def __init__(self, ttl: float, max_items: int = 500):
        self.ttl, self.max = ttl, max_items
        self.data: dict[str, tuple[float, Any]] = {}

    def get(self, key: str):
        hit = self.data.get(key)
        if hit and time.monotonic() - hit[0] < self.ttl:
            return hit[1]
        self.data.pop(key, None)
        return None

    def set(self, key: str, value: Any):
        if len(self.data) >= self.max:
            self.data.pop(next(iter(self.data)))
        self.data[key] = (time.monotonic(), value)


geo_limit = RateLimiter(30, 60)
route_limit = RateLimiter(40, 60)
ai_limit = RateLimiter(20, 60)
geo_cache = TTLCache(3600)
route_cache = TTLCache(900)

_nominatim_lock = asyncio.Lock()
_nominatim_last = 0.0


async def _http_get(url: str, params: dict | None = None, timeout: float = 15) -> httpx.Response:
    async with httpx.AsyncClient(timeout=timeout, headers={"User-Agent": USER_AGENT}) as c:
        return await c.get(url, params=params)


# ------------------------------------------------------------------ API
@app.get("/api/health")
async def health():
    return {"ok": True, "app": "khattet"}


def _pmtiles_info() -> dict[str, Any]:
    try:
        st = PMTILES_PATH.stat()
    except OSError:
        return {"available": False}
    return {
        "available": True,
        "url": PMTILES_ROUTE,
        "size": st.st_size,
        "version": f"{st.st_size}-{int(st.st_mtime)}",  # changes when the file is replaced
        "bounds": PMTILES_BOUNDS,
        "maxzoom": PMTILES_MAXZOOM,
        "attribution": "Protomaps © OpenStreetMap",
    }


@app.get("/api/config")
async def config():
    return {
        "tile_url": TILE_URL,
        "tile_attribution": TILE_ATTRIBUTION,
        "max_offline_tiles": MAX_OFFLINE_TILES,
        "ai_engine": "llm" if assistant.llm_enabled() else "builtin",
        "pmtiles": _pmtiles_info(),
    }


def _parse_range(header: str, size: int) -> tuple[int, int] | None:
    """Single `bytes=a-b` / `a-` / `-n` range → inclusive (start, end). None = ignore header.
    Raises ValueError when the range cannot be satisfied (→ 416)."""
    m = re.fullmatch(r"\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*", header or "")
    if not m or (m.group(1) == "" and m.group(2) == ""):
        return None  # malformed or multi-range: serve the whole file
    if m.group(1) == "":  # suffix: last n bytes
        n = int(m.group(2))
        if n == 0:
            raise ValueError
        return max(0, size - n), size - 1
    start = int(m.group(1))
    end = int(m.group(2)) if m.group(2) else size - 1
    if start >= size or end < start:
        raise ValueError
    return start, min(end, size - 1)


def _iter_file(path: Path, start: int, end: int, chunk: int = 1 << 20):
    with open(path, "rb") as f:
        f.seek(start)
        left = end - start + 1
        while left > 0:
            data = f.read(min(chunk, left))
            if not data:
                break
            left -= len(data)
            yield data


@app.api_route(PMTILES_ROUTE, methods=["GET", "HEAD"])
async def pmtiles_file(request: Request):
    try:
        st = PMTILES_PATH.stat()
    except OSError:
        raise HTTPException(404, "syria.pmtiles not found")
    size = st.st_size
    etag = f'"{size}-{int(st.st_mtime)}"'
    headers = {
        "Accept-Ranges": "bytes",
        "ETag": etag,
        "Cache-Control": "public, max-age=3600",
        "Content-Type": "application/octet-stream",
    }
    try:
        rng = _parse_range(request.headers.get("range", ""), size)
    except ValueError:
        return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{size}"})
    # If-Range: a stale validator means "send everything"
    if rng and request.headers.get("if-range") not in (None, etag):
        rng = None

    if rng:
        start, end = rng
        status = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    else:
        start, end, status = 0, size - 1, 200
    headers["Content-Length"] = str(end - start + 1)

    if request.method == "HEAD":
        return Response(status_code=status, headers=headers)
    return StreamingResponse(_iter_file(PMTILES_PATH, start, end), status_code=status, headers=headers)


@app.get("/api/geocode")
async def geocode(
    request: Request,
    q: str = Query(..., min_length=2, max_length=120),
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    lang: str = Query("ar", pattern="^(ar|en)$"),
    limit: int = Query(6, ge=1, le=10),
):
    global _nominatim_last
    if not geo_limit.allow(client_ip(request)):
        raise HTTPException(429, "too many requests")
    key = f"{q.strip().lower()}|{lang}|{limit}|{round(lat or 0, 1)}|{round(lon or 0, 1)}"
    cached = geo_cache.get(key)
    if cached is not None:
        return cached

    params: dict[str, Any] = {"format": "jsonv2", "q": q, "limit": limit, "accept-language": lang, "addressdetails": 0}
    if lat is not None and lon is not None:
        d = 1.0  # soft bias: ~110 km box around the user/map centre, results outside still allowed
        params["viewbox"] = f"{lon - d},{lat + d},{lon + d},{lat - d}"
    # Nominatim usage policy: max 1 request/second
    async with _nominatim_lock:
        wait = 1.05 - (time.monotonic() - _nominatim_last)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            r = await _http_get(f"{NOMINATIM_URL}/search", params)
            r.raise_for_status()
            rows = r.json()
        except Exception:
            raise HTTPException(502, "geocoder unavailable")
        finally:
            _nominatim_last = time.monotonic()

    out = [
        {
            "name": (row.get("name") or row.get("display_name", "").split(",")[0]).strip(),
            "display": row.get("display_name", ""),
            "lat": float(row["lat"]),
            "lng": float(row["lon"]),
            "type": row.get("type", ""),
        }
        for row in rows
        if "lat" in row and "lon" in row
    ]
    geo_cache.set(key, out)
    return out


COORDS_RE = re.compile(r"^-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?(;-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?){1,24}$")


def _sample(points: list[list[float]], cap: int = 700) -> list[list[float]]:
    if len(points) <= cap:
        return points
    step = len(points) / cap
    out = [points[int(i * step)] for i in range(cap)]
    out.append(points[-1])
    return out


@app.get("/api/route")
async def route(
    request: Request,
    coords: str = Query(..., description="lng,lat;lng,lat;..."),
    mode: str = Query("foot", pattern="^(foot|driving)$"),
    steps: bool = False,
):
    if not COORDS_RE.match(coords):
        raise HTTPException(400, "bad coords")
    if not route_limit.allow(client_ip(request)):
        raise HTTPException(429, "too many requests")
    key = f"{mode}|{int(steps)}|{coords}"
    cached = route_cache.get(key)
    if cached is not None:
        return cached

    base = OSRM_FOOT_URL if mode == "foot" else OSRM_DRIVING_URL
    profile = "foot" if mode == "foot" else "driving"
    url = f"{base}/route/v1/{profile}/{coords}"
    params = {"overview": "full", "geometries": "geojson", "steps": "true" if steps else "false"}
    try:
        r = await _http_get(url, params, timeout=20)
        r.raise_for_status()
        data = r.json()
    except Exception:
        raise HTTPException(502, "router unavailable")
    if data.get("code") != "Ok" or not data.get("routes"):
        raise HTTPException(404, "no route")

    rt = data["routes"][0]
    out: dict[str, Any] = {
        "distance": round(rt["distance"]),
        "duration": round(rt["duration"]),
        "geometry": _sample([[round(lat, 5), round(lng, 5)] for lng, lat in rt["geometry"]["coordinates"]]),
        "legs": [{"distance": round(l["distance"]), "duration": round(l["duration"])} for l in rt.get("legs", [])],
    }
    if steps:
        flat = []
        for leg in rt.get("legs", []):
            for s in leg.get("steps", []):
                m = s.get("maneuver", {})
                loc = m.get("location", [0, 0])
                flat.append(
                    {
                        "type": m.get("type", ""),
                        "modifier": m.get("modifier", ""),
                        "name": s.get("name", ""),
                        "distance": round(s.get("distance", 0)),
                        "duration": round(s.get("duration", 0)),
                        "lat": round(loc[1], 6),
                        "lng": round(loc[0], 6),
                        "exit": m.get("exit"),
                    }
                )
        out["steps"] = flat
    route_cache.set(key, out)
    return out


class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    lang: str = Field("ar", pattern="^(ar|en)$")
    trip: dict[str, Any] | None = None
    history: list[dict[str, Any]] = Field(default_factory=list, max_length=20)


@app.post("/api/assistant")
async def assistant_endpoint(body: AssistantRequest, request: Request):
    if not ai_limit.allow(client_ip(request)):
        raise HTTPException(429, "too many requests")
    return await assistant.answer(body.message, body.lang, body.trip, body.history)


# ------------------------------------------------------------------ static PWA
@app.middleware("http")
async def cache_headers(request: Request, call_next):
    resp = await call_next(request)
    p = request.url.path
    if p in ("/sw.js", "/manifest.webmanifest", "/", "/index.html") or p.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-cache"
    elif p.startswith(("/vendor/", "/icons/")):
        resp.headers["Cache-Control"] = "public, max-age=604800"
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    return resp


app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
