"""In-app assistant for Syrian place search and shorter daily routes."""
from __future__ import annotations

import re
from typing import Any

from .geo import estimate_minutes, optimize_order, path_length


def detect_intent(message: str) -> str:
    route_context = r"مسار|الطريق|طريق|محطات|محطة|route|stops|day|اليوم"
    route_action = r"ترتيب|رتّ?ب|أقصر|اقصر|اختصر|shortest|shorter|order|optimi[sz]e|reorder"
    if (
        re.search(rf"(?:{route_context}).{{0,35}}(?:{route_action})", message, re.I)
        or re.search(rf"(?:{route_action}).{{0,35}}(?:{route_context})", message, re.I)
    ):
        return "route"
    return "out_of_scope"


def _pts(day: dict) -> list[dict]:
    return [
        p for p in day.get("places", [])
        if isinstance(p.get("lat"), (int, float)) and isinstance(p.get("lng"), (int, float))
    ]


def _find_day(trip: dict, message: str) -> dict | None:
    days = trip.get("days") or []
    if not days:
        return None
    match = re.search(r"(?:اليوم|يوم|day)\s*(\d+)", message, re.I)
    if match:
        index = int(match.group(1)) - 1
        if 0 <= index < len(days):
            return days[index]
    return next((day for day in days if day.get("id") == trip.get("activeDayId")), days[0])


def _route_reply(trip: dict, message: str, ar: bool) -> dict:
    day = _find_day(trip, message)
    if not day:
        reply = "افتح رحلة واختر يوماً لإعادة ترتيب محطاته." if ar else "Open a trip and select a day to reorder its stops."
        return {"reply": reply, "actions": []}

    places = day.get("places", [])
    located = _pts(day)
    if len(located) < 3:
        label = day.get("label") or ""
        reply = (
            f"يحتاج {label} إلى 3 أماكن محددة الموقع على الأقل لترتيب المسار."
            if ar else f"{label} needs at least 3 located places to optimize the route."
        )
        return {"reply": reply, "actions": []}

    points = [(place["lat"], place["lng"]) for place in located]
    order = optimize_order(points, keep_first=True)
    before = path_length(points, list(range(len(points))))
    after = path_length(points, order)
    ordered = [located[index] for index in order]
    unlocated = [place for place in places if place not in located]
    new_ids = [place["id"] for place in ordered + unlocated]
    old_ids = [place["id"] for place in places]
    saving = 0 if before == 0 else round((1 - after / before) * 100)
    minutes = estimate_minutes(after, trip.get("transport") or "foot")
    names = " ← ".join(place["name"] for place in ordered)
    label = day.get("label") or ""

    if ar:
        reply = (
            f"**أفضل ترتيب لـ {label}** (نقطة البداية ثابتة: {ordered[0]['name']}):\n{names}\n\n"
            f"المسافة التقريبية: {after / 1000:.1f} كم بدل {before / 1000:.1f} كم"
            + (f" (توفير {saving}%)" if saving > 0 else " (ترتيبك الحالي ممتاز أصلاً)")
            + f"، والتنقل نحو {minutes} دقيقة."
        )
        if unlocated:
            reply += f"\nملاحظة: {len(unlocated)} مكان بلا موقع وُضع في النهاية."
        reply += "\nاضغط «تطبيق الترتيب» لتحديث الجدول والمسار."
        action_label = "تطبيق الترتيب"
    else:
        reply = (
            f"**Best order for {label}** (start fixed: {ordered[0]['name']}):\n{names}\n\n"
            f"About {after / 1000:.1f} km instead of {before / 1000:.1f} km"
            + (f" ({saving}% shorter)" if saving > 0 else " (your current order is already good)")
            + f", about {minutes} minutes of travel."
        )
        if unlocated:
            reply += f"\nNote: {len(unlocated)} place(s) without a location were put last."
        reply += "\nTap “Apply order” to update the schedule and route."
        action_label = "Apply order"

    action = {"type": "reorder", "dayId": day["id"], "order": new_ids, "label": action_label}
    return {"reply": reply, "actions": [action] if new_ids != old_ids else []}


def _scope_reply(ar: bool) -> dict:
    reply = (
        "أستطيع المساعدة فقط في اقتراح الأماكن والبحث عنها في سوريا، أو ترتيب محطات اليوم لمسار أقصر."
        if ar else
        "I can only help find or recommend places in Syria, or reorder a day's stops for a shorter route."
    )
    return {"reply": reply, "actions": []}


def rule_engine(message: str, lang: str, trip: dict | None) -> dict:
    if detect_intent(message) != "route":
        return _scope_reply(lang != "en")
    if not trip:
        return _route_reply({}, message, lang != "en")
    return _route_reply(trip, message, lang != "en")


async def answer(message: str, lang: str, trip: dict | None, history: list[dict]) -> dict[str, Any]:
    del history
    return {**rule_engine(message, lang, trip), "engine": "builtin"}
