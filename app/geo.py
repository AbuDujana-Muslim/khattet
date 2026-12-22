"""Small geo helpers: distances and route ordering (nearest neighbour + 2-opt)."""
from __future__ import annotations

import math
from typing import Sequence

Point = tuple[float, float]  # (lat, lng)

EARTH_R = 6_371_000.0


def haversine(a: Point, b: Point) -> float:
    """Great-circle distance in metres."""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d_la, d_lo = la2 - la1, lo2 - lo1
    h = math.sin(d_la / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(d_lo / 2) ** 2
    return 2 * EARTH_R * math.asin(min(1.0, math.sqrt(h)))


def path_length(points: Sequence[Point], order: Sequence[int]) -> float:
    return sum(haversine(points[order[i]], points[order[i + 1]]) for i in range(len(order) - 1))


def optimize_order(points: Sequence[Point], keep_first: bool = True) -> list[int]:
    """Return an order of indexes that visits every point with a short open path.

    The first point stays the start when ``keep_first`` is true (hotel / meeting point).
    """
    n = len(points)
    if n <= 2:
        return list(range(n))

    starts = [0] if keep_first else list(range(n))
    best: list[int] | None = None
    best_len = float("inf")
    for s in starts:
        order = [s]
        left = set(range(n)) - {s}
        while left:
            cur = order[-1]
            nxt = min(left, key=lambda j: haversine(points[cur], points[j]))
            order.append(nxt)
            left.remove(nxt)
        order = _two_opt(points, order, fixed_first=keep_first)
        ln = path_length(points, order)
        if ln < best_len:
            best, best_len = order, ln
    return best or list(range(n))


def _two_opt(points: Sequence[Point], order: list[int], fixed_first: bool) -> list[int]:
    n = len(order)
    lo = 1 if fixed_first else 0
    improved = True
    guard = 0
    while improved and guard < 60:
        improved = False
        guard += 1
        for i in range(lo, n - 1):
            for j in range(i + 1, n):
                cand = order[:i] + order[i : j + 1][::-1] + order[j + 1 :]
                if path_length(points, cand) + 1e-6 < path_length(points, order):
                    order = cand
                    improved = True
    return order


def estimate_minutes(distance_m: float, mode: str = "foot") -> int:
    """Rough travel time; walking adds a detour factor, driving assumes city speeds."""
    if mode == "driving":
        return round(distance_m * 1.35 / 1000 / 28 * 60)
    return round(distance_m * 1.3 / 1000 / 4.5 * 60)
