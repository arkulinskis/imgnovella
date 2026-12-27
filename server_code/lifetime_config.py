"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Written by tools/lifetime_rollout.py from APP_MAKER/money/lifetime/plan.json; edit freely afterwards.
"""
APP_NAME = "ImgNovella Pro"
FREE = [
    "Every editor tool: story map, choices, 10 mini-games, test readers, the 3D story",
    "Publish to Discover or by link, embed anywhere, and sell your exported game",
    "5 novels with 40 pictures each, pictures up to 400 x 600",
    "Proofreading, credits, reading options, episodes, covers, screenshots and store text",
    "One translation per novel, and the trailer to watch",
    "A beta link on one novel at a time, up to 60 notes",
]
PAID = [
    "Pictures up to 1200 x 1800, sharp on big screens",
    "100 novels with 300 pictures each",
    "60 sound files per novel, up to 4 MB each",
    "Beta links on all your novels at once, up to 2,000 notes each",
    "Up to 12 translations per novel, and the trailer as a video file",
    "Exported games without the ImgNovella credit",
]
PRICE = 29
CAPS = {}
FREE_CAPS = {}
