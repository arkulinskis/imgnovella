"""Starter scenes for Jam mode: four small openings that already work as a game (built-in art, two choices, two endings), so
the 48 hours go into the story. Every line is there to be rewritten; the notes say what the scene is for."""

CAST = {
    "mira": ("Mira", "#ff4f8b", ("neutral", "happy", "sad", "surprised", "angry", "shy")),
    "ren": ("Ren", "#8a93d6", ("neutral", "happy", "sad", "surprised", "angry", "shy")),
    "sol": ("Sol", "#ff9a3c", ("neutral", "happy", "sad", "surprised", "angry", "shy")),
    "hana": ("Hana", "#7a5aa8", ("neutral", "happy", "sad", "surprised", "angry", "shy")),
    "byte": ("Byte", "#3cc6c0", ("neutral", "happy", "sad", "surprised")),
}
# key: (name, what it is, who, background, second background, music, opening lines, the question, (choice, line, ending) twice)
STARTERS = {
    "rooftop": ("A promise on the roof", "Two people, one secret, sunset", "ren", "bg-rooftop-sunset", "bg-classroom", "romance",
                [("", "The door to the roof is never open. Today it is."), ("sad", "I hoped nobody would come up here."), ("neutral", "No. That isn't true. I hoped it would be you.")],
                "He is holding a letter behind his back.",
                (("Ask about the letter", "surprised", "It's for you. I wrote it a year ago.", "good", "The letter"), ("Talk about the sunset", "shy", "You always do that. Change the subject just in time.", "neutral", "Almost"))),
    "train": ("The last train", "A stranger, a wrong ticket, a small mystery", "hana", "bg-station-night", "bg-station-dawn", "mystery",
              [("", "The board says the last train left an hour ago. The platform is not empty."), ("neutral", "You have my ticket."), ("angry", "And I think I have yours.")],
              "The name printed on the ticket is not yours, but you know it.",
              (("Swap the tickets", "happy", "Then we are both going the right way.", "good", "The right way"), ("Keep it", "sad", "Then you will find out where I was going.", "secret", "Her stop"))),
    "festival": ("Lost at the festival", "Comedy: one lost thing, too many stalls", "sol", "bg-festival", "bg-shrine", "upbeat",
                 [("", "Lanterns, drums, and somewhere in the crowd the one thing you were told not to lose."), ("surprised", "You lost WHAT?"), ("happy", "Fine. I know a shortcut. It is a terrible shortcut.")],
                 "The drums get louder. There are two ways through the crowd.",
                 (("Take the terrible shortcut", "happy", "Told you. Terrible. But look what I found!", "good", "Found it"), ("Ask at every stall", "angry", "That was forty stalls. FORTY.", "bad", "Forty stalls"))),
    "ship": ("Nobody woke up", "Science fiction: a ship, a robot, one question", "byte", "bg-spaceship", "bg-bedroom", "tension",
             [("", "You were meant to sleep for ninety years. The clock on the wall says eleven."), ("neutral", "Good morning. Please do not look at the other beds."), ("sad", "I would like to explain first.")],
             "The robot stands between you and the door.",
             (("Let it explain", "happy", "Thank you. It is a long story. We have seventy-nine years.", "true", "Seventy-nine years"), ("Look at the beds", "surprised", "They are empty. They were always empty.", "secret", "Empty beds"))),
}


def menu():
    return [{"key": k, "name": v[0], "about": v[1], "img": "demo:" + v[3], "who": "demo:%s-neutral" % v[2]} for k, v in STARTERS.items()] + [
        {"key": "blank", "name": "An empty page", "about": "One scene, one background, nothing else", "img": "demo:bg-sakura-park", "who": ""}]


def build(key):
    if key not in STARTERS:
        from . import Stories
        return Stories.blank_story()
    name, _about, who, bg, bg2, music, lines, question, ways = STARTERS[key]
    nm, color, poses = CAST[who]
    steps = [{"t": "note", "text": "Starter scene. Rewrite every line, keep the shape: who, where, what goes wrong.", "k": "n1"}, {"t": "bg", "img": "demo:" + bg, "fx": "fade", "k": "b1"}, {"t": "music", "track": music, "k": "m1"}]
    for i, (pose, text) in enumerate(lines):
        if pose and not any(x["t"] == "show" for x in steps):
            steps.append({"t": "show", "char": who, "pose": pose, "pos": "center", "fx": "dissolve", "k": "h1"})
        steps.append(dict({"t": "say", "text": text, "k": "l%d" % i}, **({"who": who, "pose": pose} if pose else {})))
    steps.append({"t": "say", "text": question, "k": "q1"})
    scenes = [{"id": "s_start", "name": name, "x": 0, "y": 0, "steps": steps, "next": None, "ending": None,
               "choices": [{"id": "c_%d" % i, "text": w[0], "to": "s_%d" % i} for i, w in enumerate(ways)]}]
    for i, (_choice, pose, line, kind, end) in enumerate(ways):
        scenes.append({"id": "s_%d" % i, "name": end, "x": -140 + 280 * i, "y": 190, "choices": [], "next": None, "ending": {"kind": kind, "title": end, "text": ""},
                       "steps": [{"t": "note", "text": "Way %d. Let the choice cost something before it ends." % (i + 1), "k": "n%d" % i}, {"t": "bg", "img": "demo:" + (bg if i == 0 else bg2), "fx": "dissolve", "k": "b%d" % i},
                                 {"t": "show", "char": who, "pose": pose, "pos": "center", "fx": "dissolve", "k": "h%d" % i}, {"t": "say", "who": who, "pose": pose, "text": line, "k": "l%d" % i}]})
    return {"settings": {"textbox": "midnight" if key in ("train", "ship") else "sakura", "accent": color, "cps": 45, "depth": True}, "start": "s_start", "vars": [], "scenes": scenes,
            "chars": [{"id": who, "name": nm, "color": color, "poses": [{"name": p, "img": "demo:%s-%s" % (who, p)} for p in poses]}]}
