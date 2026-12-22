"""Trip assistant.

Two engines behind one function:
  * an OpenAI-compatible chat API (OpenRouter by default) when LLM_API_KEY is set,
    using a small/free model;
  * a built-in rule engine (route ordering, budget split, schedule, tips) that always
    works, also as automatic fallback when the model call fails.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

from .geo import estimate_minutes, haversine, optimize_order, path_length

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/")
LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("OPENROUTER_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "meta-llama/llama-3.2-3b-instruct:free")


def llm_enabled() -> bool:
    return bool(LLM_API_KEY)


# ----------------------------------------------------------------- helpers
def _pts(day: dict) -> list[dict]:
    return [p for p in day.get("places", []) if isinstance(p.get("lat"), (int, float)) and isinstance(p.get("lng"), (int, float))]


def _find_day(trip: dict, message: str) -> dict | None:
    days = trip.get("days") or []
    if not days:
        return None
    m = re.search(r"(?:اليوم|يوم|day)\s*(\d+)", message, re.I)
    if m:
        i = int(m.group(1)) - 1
        if 0 <= i < len(days):
            return days[i]
    for d in days:
        if d.get("id") == trip.get("activeDayId"):
            return d
    return days[0]


def _fmt_km(m: float) -> str:
    return f"{m / 1000:.1f}"


def _hhmm(total_min: int) -> str:
    total_min = max(0, total_min)
    return f"{total_min // 60 % 24:02d}:{total_min % 60:02d}"


# ----------------------------------------------------------------- intents
INTENTS = [
    ("route", r"ترتيب|رتّ?ب|مسار|اقتر?ح.*(ترتيب|مسار)|أفضل ترتيب|اختصر|route|order|optimi[sz]e|shortest|sequence"),
    ("budget", r"ميزاني|تكلف|تكاليف|مصروف|مصاريف|ادخار|budget|cost|money|spend|expens"),
    ("time", r"وقت|جدول|مدة|ساعة|ساعات|متى|time|schedule|duration|hours|timeline"),
    ("tips", r"نصيح|نصائح|جهز|تجهيز|احتاج|أحتاج|ماذا آخذ|ماذا اخذ|tips?|advice|pack|gear|prepare|bring|safety|أمان|سلامة"),
]


def detect_intent(message: str) -> str:
    for name, rx in INTENTS:
        if re.search(rx, message, re.I):
            return name
    return "help"


# ----------------------------------------------------------------- rule engine
def _route_reply(trip: dict, message: str, ar: bool) -> dict:
    day = _find_day(trip, message)
    if not day:
        return {"reply": "ابدأ بإنشاء رحلة وإضافة أماكنها أولاً." if ar else "Create a trip and add places first.", "actions": []}
    dlabel = day.get("label") or ""
    places = day.get("places", [])
    located = _pts(day)
    if len(located) < 3:
        msg = (
            f"في {dlabel} أماكن محددة على الخريطة أقل من 3، فلا يوجد ما يمكن ترتيبه. حدّد مواقع الأماكن أولاً."
            if ar
            else f"{dlabel} has fewer than 3 located places, so there is nothing to reorder yet."
        )
        return {"reply": msg, "actions": []}
    pts = [(p["lat"], p["lng"]) for p in located]
    order = optimize_order(pts, keep_first=True)
    before = path_length(pts, list(range(len(pts))))
    after = path_length(pts, order)
    new_located = [located[i] for i in order]
    # places without coordinates stay at the end
    unlocated = [p for p in places if p not in located]
    new_ids = [p["id"] for p in new_located] + [p["id"] for p in unlocated]
    saving = 0 if before == 0 else round((1 - after / before) * 100)
    mode = trip.get("transport") or "foot"
    mins = estimate_minutes(after, mode)
    names = " ← ".join(p["name"] for p in new_located) if not ar else " ← ".join(p["name"] for p in new_located)
    if ar:
        reply = (
            f"**أفضل ترتيب لـ {dlabel}** (نقطة البداية ثابتة: {new_located[0]['name']}):\n{names}\n\n"
            f"المسافة التقريبية: {_fmt_km(after)} كم بدل {_fmt_km(before)} كم"
            + (f" (توفير {saving}%)" if saving > 0 else " (ترتيبك الحالي ممتاز أصلاً)")
            + f"، والتنقل نحو {mins} دقيقة."
        )
        if unlocated:
            reply += f"\nملاحظة: {len(unlocated)} مكان بلا موقع وُضع في النهاية."
        reply += "\nاضغط «تطبيق الترتيب» ليتحدّث الجدول والمسار على الخريطة."
    else:
        reply = (
            f"**Best order for {dlabel}** (start fixed: {new_located[0]['name']}):\n{names}\n\n"
            f"About {_fmt_km(after)} km instead of {_fmt_km(before)} km"
            + (f" ({saving}% shorter)" if saving > 0 else " (your order was already good)")
            + f", roughly {mins} min of travel."
        )
        if unlocated:
            reply += f"\nNote: {len(unlocated)} place(s) without a location were put last."
        reply += "\nTap “Apply order” to update the schedule and the map route."
    action = {"type": "reorder", "dayId": day["id"], "order": new_ids, "label": "تطبيق الترتيب" if ar else "Apply order"}
    return {"reply": reply, "actions": [action] if new_ids != [p["id"] for p in places] else []}


def _budget_reply(trip: dict, ar: bool) -> dict:
    budget = float(trip.get("budget") or 0)
    people = max(1, int(trip.get("people") or 1))
    cur = trip.get("currency") or ""
    days = trip.get("days") or []
    n_days = max(1, len(days))
    planned = sum(float(p.get("cost") or 0) for d in days for p in d.get("places", []))
    wild = trip.get("template") == "wild"
    if budget <= 0:
        return {
            "reply": "لم تحدد ميزانية بعد. عدّل الرحلة وأضف الميزانية لأقترح لك توزيعاً." if ar else "No budget set yet. Edit the trip and add one so I can suggest a split.",
            "actions": [],
        }
    split = (
        [("الطعام والمؤن", "Food & supplies", 0.30), ("النقل والوقود", "Transport & fuel", 0.30), ("المعدات", "Gear", 0.20), ("احتياطي", "Reserve", 0.20)]
        if wild
        else [("الطعام", "Food", 0.35), ("النقل", "Transport", 0.25), ("الأنشطة والدخول", "Activities & tickets", 0.25), ("احتياطي", "Reserve", 0.15)]
    )
    lines = [f"- {a if ar else e}: {budget * w:,.0f} {cur}" for a, e, w in split]
    per_day = budget / n_days
    per_person = budget / people
    remaining = budget - planned
    if ar:
        reply = (
            f"**ملخص الميزانية**\nالإجمالي {budget:,.0f} {cur} — أي {per_day:,.0f} {cur} لليوم و{per_person:,.0f} {cur} للفرد.\n"
            f"المخطط له في الأماكن: {planned:,.0f} {cur}، المتبقي: {remaining:,.0f} {cur}.\n\nتوزيع مقترح:\n" + "\n".join(lines)
        )
        if remaining < 0:
            reply += f"\n\nتنبيه: التكاليف المسجلة تتجاوز الميزانية بمقدار {-remaining:,.0f} {cur}."
    else:
        reply = (
            f"**Budget summary**\nTotal {budget:,.0f} {cur} — {per_day:,.0f} {cur}/day and {per_person:,.0f} {cur}/person.\n"
            f"Planned at places: {planned:,.0f} {cur}, left: {remaining:,.0f} {cur}.\n\nSuggested split:\n" + "\n".join(lines)
        )
        if remaining < 0:
            reply += f"\n\nHeads-up: recorded costs exceed the budget by {-remaining:,.0f} {cur}."
    return {"reply": reply, "actions": []}


def _time_reply(trip: dict, message: str, ar: bool) -> dict:
    day = _find_day(trip, message)
    if not day or not day.get("places"):
        return {"reply": "أضف أماكن لليوم أولاً لأقترح جدولاً زمنياً." if ar else "Add places to the day first so I can propose a schedule.", "actions": []}
    wild = trip.get("template") == "wild"
    mode = trip.get("transport") or "foot"
    visit = 90 if wild else 60
    t = 8 * 60 if wild else 9 * 60
    rows: list[str] = []
    times: dict[str, str] = {}
    prev = None
    for p in day["places"]:
        if prev and isinstance(p.get("lat"), (int, float)) and isinstance(prev.get("lat"), (int, float)):
            t += estimate_minutes(haversine((prev["lat"], prev["lng"]), (p["lat"], p["lng"])), mode)
        times[p["id"]] = _hhmm(t)
        rows.append(f"{_hhmm(t)} — {p['name']}")
        t += visit
        prev = p
    end = _hhmm(t)
    sunset_note = (
        "\nفي رحلات الخلاء يُفضَّل الانتهاء قبل المغيب بساعة على الأقل." if ar else "\nFor outdoor trips aim to finish at least an hour before sunset."
    ) if wild else ""
    if ar:
        reply = f"**جدول مقترح لـ {day.get('label', '')}** (مع {visit} دقيقة لكل مكان تقريباً):\n" + "\n".join(rows) + f"\nالانتهاء نحو {end}.{sunset_note}\nاضغط «تطبيق الأوقات» لتسجيلها في الجدول."
    else:
        reply = f"**Suggested schedule for {day.get('label', '')}** (about {visit} min per place):\n" + "\n".join(rows) + f"\nFinish around {end}.{sunset_note}\nTap “Apply times” to save them."
    return {"reply": reply, "actions": [{"type": "times", "dayId": day["id"], "times": times, "label": "تطبيق الأوقات" if ar else "Apply times"}]}


def _tips_reply(trip: dict, ar: bool) -> dict:
    wild = trip.get("template") == "wild"
    people = int(trip.get("people") or 1)
    n_days = max(1, len(trip.get("days") or []))
    overnight = bool(trip.get("overnight"))
    diff = trip.get("difficulty") or "medium"
    if wild:
        water = round(2.5 * people * n_days, 1)
        if ar:
            tips = [
                f"الماء: احسب 2.5 لتر للفرد يومياً، أي نحو {water} لتر لمجموعتك طوال الرحلة.",
                "أخبر شخصاً خارج المجموعة بمسارك وموعد عودتك، وحمّل الخريطة للعمل دون إنترنت قبل الانطلاق.",
                "ارتدِ طبقات من الملابس وحذاءً مجرباً مسبقاً، وأحضر واقي مطر خفيفاً.",
                "حقيبة إسعاف أولية، ومصباح رأس مع بطارية احتياطية، وشاحن متنقل.",
                "ابقوا معاً ولا تفترقوا، واجعلوا وتيرة المسير على أبطأ فرد.",
                "لا تترك أثراً: احمل نفاياتك معك ولا تشعل ناراً إلا في الأماكن المسموحة.",
            ]
            if overnight:
                tips.append("للمبيت: خيمة مناسبة للطقس، كيس نوم، موقد صغير، ونقطة تخييم قريبة من الماء لكن بعيدة عن مجرى السيل.")
            if diff == "hard":
                tips.append("المسار صعب: ابدأوا فجراً وحدّدوا وقتاً للعودة مهما كان الموقع الذي وصلتم إليه.")
            reply = "**نصائح لرحلة الخلاء**\n" + "\n".join(f"- {t}" for t in tips)
        else:
            tips = [
                f"Water: plan 2.5 L per person per day, about {water} L for your group.",
                "Tell someone outside the group your route and return time, and download the offline map before you leave.",
                "Dress in layers, wear broken-in shoes and pack a light rain shell.",
                "First-aid kit, headlamp with spare batteries and a power bank.",
                "Stay together and let the slowest person set the pace.",
                "Leave no trace: carry out your trash and only light fires where allowed.",
            ]
            if overnight:
                tips.append("Overnight: weather-appropriate tent, sleeping bags, small stove, camp near water but away from flash-flood paths.")
            if diff == "hard":
                tips.append("Hard route: start at dawn and set a hard turn-around time.")
            reply = "**Tips for the outdoor trip**\n" + "\n".join(f"- {t}" for t in tips)
    else:
        if ar:
            tips = [
                "ابدأوا بالأماكن الأبعد أو الأكثر ازدحاماً صباحاً، واتركوا الأقرب للمساء.",
                "رتّبوا المسار بحيث لا تعودون على أنفسكم — يمكنني اقتراح الترتيب الأقصر بسؤالي «رتّب المسار».",
                "اتركوا ساعة مرنة في وسط اليوم للراحة والطعام.",
                "حمّلوا خريطة المدينة للعمل دون إنترنت، وأحضروا مبلغاً نقدياً صغيراً.",
                "حدّدوا نقطة التقاء ثابتة في حال افترق أحدكم عن المجموعة.",
            ]
            reply = "**نصائح لرحلة المدينة**\n" + "\n".join(f"- {t}" for t in tips)
        else:
            tips = [
                "Visit the farthest or busiest places in the morning and keep the closest for the evening.",
                "Order stops so you never backtrack — ask me to “optimise the route”.",
                "Keep a flexible hour mid-day for rest and food.",
                "Download the city map for offline use and carry a little cash.",
                "Agree on a fixed meeting point in case someone gets separated.",
            ]
            reply = "**Tips for the city trip**\n" + "\n".join(f"- {t}" for t in tips)
    return {"reply": reply, "actions": []}


def _help_reply(ar: bool) -> dict:
    if ar:
        reply = (
            "أنا مساعد «خطط». يمكنني مساعدتك في:\n"
            "- اقتراح أفضل ترتيب للمسار («رتّب مسار اليوم 1»)\n"
            "- توزيع الميزانية وتتبّعها\n"
            "- اقتراح جدول زمني لليوم\n"
            "- نصائح وتجهيزات حسب نوع الرحلة\n\nاسألني بما تحتاجه."
        )
    else:
        reply = (
            "I'm the Khattet assistant. I can help with:\n"
            "- the best stop order (“optimise day 1”)\n- budget split and tracking\n- a day schedule\n- tips and packing for your trip type\n\nAsk away."
        )
    return {"reply": reply, "actions": []}


def rule_engine(message: str, lang: str, trip: dict | None) -> dict:
    ar = lang != "en"
    intent = detect_intent(message)
    if not trip or not trip.get("days"):
        if intent == "tips":
            return _tips_reply({"template": "city", "days": []}, ar)
        no_trip = "افتح رحلة أولاً من «رحلاتي» لأعطيك اقتراحات مبنية على أماكنها." if ar else "Open a trip from “My trips” first so I can base suggestions on its places."
        return {"reply": no_trip, "actions": []}
    if intent == "route":
        return _route_reply(trip, message, ar)
    if intent == "budget":
        return _budget_reply(trip, ar)
    if intent == "time":
        return _time_reply(trip, message, ar)
    if intent == "tips":
        return _tips_reply(trip, ar)
    return _help_reply(ar)


# ----------------------------------------------------------------- LLM engine
SYSTEM_AR = (
    "أنت «مساعد خطط»، مساعد تخطيط رحلات للمدن والخلاء لمجموعات الأصدقاء. "
    "أجب بالعربية بإيجاز وعملية (أقل من 180 كلمة)، مستعيناً ببيانات الرحلة المرفقة فقط ولا تخترع أماكن غير موجودة. "
    "اقترح ترتيب المسار والوقت والميزانية والسلامة عند الحاجة."
)
SYSTEM_EN = (
    "You are the Khattet assistant, a trip-planning helper for friend groups doing city or outdoor trips. "
    "Answer briefly and practically (under 180 words) using only the attached trip data; do not invent places."
)


def _compact_trip(trip: dict) -> str:
    slim = {
        k: trip.get(k)
        for k in ("name", "template", "budget", "currency", "people", "transport", "difficulty", "overnight")
    }
    slim["days"] = [
        {"label": d.get("label"), "places": [{"name": p.get("name"), "cost": p.get("cost"), "time": p.get("time"), "located": isinstance(p.get("lat"), (int, float))} for p in d.get("places", [])]}
        for d in (trip.get("days") or [])
    ]
    return json.dumps(slim, ensure_ascii=False)[:3500]


async def ask_llm(message: str, lang: str, trip: dict | None, history: list[dict], hint: str | None) -> str | None:
    if not llm_enabled():
        return None
    system = SYSTEM_EN if lang == "en" else SYSTEM_AR
    if trip:
        system += "\n\nTrip data (JSON): " + _compact_trip(trip)
    if hint:
        system += "\n\nComputed by the app (trust it): " + hint
    msgs: list[dict[str, str]] = [{"role": "system", "content": system}]
    for m in history[-6:]:
        if m.get("role") in ("user", "assistant") and isinstance(m.get("text"), str):
            msgs.append({"role": m["role"], "content": m["text"][:800]})
    msgs.append({"role": "user", "content": message})
    try:
        async with httpx.AsyncClient(timeout=25) as c:
            r = await c.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {LLM_API_KEY}", "X-Title": "Khattet"},
                json={"model": LLM_MODEL, "messages": msgs, "max_tokens": 450, "temperature": 0.5},
            )
        r.raise_for_status()
        text = r.json()["choices"][0]["message"]["content"]
        return text.strip() if isinstance(text, str) and text.strip() else None
    except Exception:
        return None


async def answer(message: str, lang: str, trip: dict | None, history: list[dict]) -> dict[str, Any]:
    base = rule_engine(message, lang, trip)
    intent = detect_intent(message)
    # Structured actions (reorder / schedule) always come from the rule engine;
    # the model adds free-form advice on top for general questions.
    if llm_enabled() and intent in ("help", "tips", "budget", "time", "route"):
        hint = base["reply"] if intent in ("route", "time", "budget") else None
        text = await ask_llm(message, lang, trip, history, hint)
        if text:
            return {"reply": text, "actions": base["actions"], "engine": "llm"}
    return {**base, "engine": "builtin"}
