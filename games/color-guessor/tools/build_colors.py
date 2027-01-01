"""Build colors.js from an unpacked `color-name-lists` npm package.

    npm pack color-name-lists && tar xzf color-name-lists-*.tgz
    python3 -I tools/build_colors.py path/to/package path/to/nbs

The nbs folder holds M.htm, H.htm and TC.htm from https://people.csail.mit.edu/jaffer/Color/Dictionaries
(names from NBS Circular 553, a U.S. government publication, with the hex of each ISCC-NBS color block).
"""
import colorsys, html, json, pathlib, re, sys

pkg, nbs = map(pathlib.Path, sys.argv[1:3])
lists = json.loads((pkg / "dist/colorlists.json").read_text())
lists = lists.get("lists", lists)
werner = json.loads((pkg / "lib/colors/werner.json").read_text())

MIN_VALUE = 0.42  # below this the whole wheel is too dark to read
# Ridgway fills gaps with "Pale X", "Dusky Dull X"... Keep the base names, which are the memorable ones.
GRADED = re.compile(r"^(pale|pallid|light|deep|dark|dusky|dull|grayish|blackish|bluish|greenish|purplish|"
                    r"yellowish|reddish|brownish|pinkish|violaceous|slaty|clear|neutral)\b|\d|^(black|white)$", re.I)
XKCD_SKIP = re.compile(r"shit|poo|puke|vomit|snot|booger|piss|barf|diarrhea|bile|sick|"
                       r"^(light|dark|pale|deep|very|dull|medium|bright|dirty|dusty|faded|off|washed|ugly|nasty|really|"
                       r"lighter|darker|lightish|darkish|vivid|strong|almost|black|white)\b", re.I)

# xkcd answers that only join two basic colors ("Purpley blue", "Green/yellow") are dull to guess.
BASIC = r"(red|orange|yellow|green|blue|purple|violet|pink|brown|tan|gr[ae]y|teal)"
XKCD_COMPOUND = re.compile(rf"/|ish\b|^{BASIC}(y|ey|dy|gy)?\s*{BASIC}$|\b(purpl|blu|green|redd|pink|brown|yellow|orang)e?y\b|^(liliac|toupe|terracota|burnt siena|ocre|creme|kelley green)$", re.I)

# Old plates fade. Drop a color when its scan no longer matches the color word in its own name.
# Hue ranges in HSV degrees (start, end, minimum saturation), wrapping at 360.
HUES = {"red": (335, 25, .45), "orange": (8, 48, .3), "yellow": (34, 78, .2), "green": (58, 190, .06),
        "blue": (175, 265, .12), "purple": (235, 350, .08), "violet": (225, 335, .08), "pink": (290, 30, .1),
        "brown": (345, 52, .1), "lilac": (235, 345, .05), "lavender": (215, 320, .03)}

def usable(name, hex_):
    r, g, b = (int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    if v < MIN_VALUE or re.search("flesh", name, re.I):
        return False
    words = [w for w in re.findall(r"[a-z]+", name.lower()) if w in HUES]
    if not words:
        return True
    lo, hi, smin = HUES[words[-1]]
    h *= 360
    ok = (lo <= h <= hi if lo < hi else h >= lo or h <= hi) and s >= smin
    if not ok:
        print("faded:", name, hex_)
    return ok

def clean(s):
    return re.sub(r"\s+", " ", s or "").strip().rstrip(".")

out = {"werner": [], "ridgway": [], "xkcd": []}
for c in werner:
    if c["group"] in ("Whites", "Blacks") or not usable(c["name"], c["hex"]):
        continue
    out["werner"].append([clean(c["name"]), c["hex"], clean(c["animal"]), clean(c["vegetable"]), clean(c["mineral"])])
for key, skip in (("ridgway", GRADED), ("xkcd", XKCD_SKIP)):
    for c in lists[key]:
        if not skip.search(c["name"]) and not (key == "xkcd" and XKCD_COMPOUND.search(c["name"])) and usable(c["name"], c["hex"]):
            name = clean(c["name"])
            out[key].append([name[0].upper() + name[1:] if key == "xkcd" else name, c["hex"]])

# Explore mode shows what people really say, so it gets xkcd's whole list (rarest first), minus the crude names.
CRUDE = re.compile(r"shit|poo|puke|vomit|snot|booger|piss|barf|diarrhea", re.I)
out["xkcdAll"] = [[clean(c["name"])[0].upper() + clean(c["name"])[1:], c["hex"]] for c in lists["xkcd"] if not CRUDE.search(c["name"])]

def title(s):
    return re.sub(r"(^|[\s(-])([a-zà-ÿ])", lambda m: m[1] + m[2].upper(), s)

SKIP = re.compile(r"\b(nigg\w*|negro|squaw|gyps\w*|gips\w*|eskimo|mongol\w*|moorish|hottentot|coolie|redskin|skin|nude|suntan|"
                  r"citation needed|sweet brown|secret)\b", re.I)
# The old dictionaries also name colors after peoples. Leave those out, but keep places and pigments.
PEOPLE = re.compile(r"^(indian|apache|algonquin|cherokee|mohawk|seminole|hopi|huron|navaho|navajo.*|pueblo|zuni.*|chinook|toltec|maya|arab|"
                    r"arabian.*|algerian|malay|anamite|somalis|creole|manchu|egyptian|mexican|oriental|moroccan|circassian|caucasia|kobe|"
                    r"fakir|geisha|sheik|samurai|sunni|chin-chin.*|wigwam|hussar|cossack|virgin|bastard.*|redwood redwood.*)$", re.I)

# NBS sets: a name is one color block, or a few that we average if they sit close together.
def block_mean(hexes):
    rgb = [[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in hexes]
    if any(sum((a - b) ** 2 for a, b in zip(x, y)) ** .5 > 75 for x in rgb for y in rgb):
        return None
    return "#%02x%02x%02x" % tuple(round(sum(c) / len(c)) for c in zip(*rgb))

for key, file in (("maerz", "M.htm"), ("garden", "H.htm"), ("fabric", "TC.htm")):
    out[key] = []
    for row in (nbs / file).read_text(errors="replace").split("<tr>")[1:]:
        m = re.search(r"nowrap>([^<]+)", row)
        hexes = re.findall(r"background-color:(#[0-9A-Fa-f]{6})", row)
        if not m or not 1 <= len(hexes) <= 3:
            continue
        name = re.split(r",| Or ", title(clean(re.sub(r"\[.*?\]|\(.*?\)|[\[\]]", "", html.unescape(m[1])))))[0]
        hex_ = block_mean(hexes)
        if hex_ and name and not GRADED.search(name) and not SKIP.search(name) and not PEOPLE.search(name) and usable(name, hex_):
            out[key].append([name, hex_])

out["japan"] = []
JAPAN_FIX = {"The of undried plaster": "Undried plaster", "Cochineal red/rouge": "Cochineal red", "Dyestalk red plant)": "Dyestalk red",
             "Overdyed/refreshed red-brown": "Overdyed red-brown", "Cape jasmine or gardenia": "Gardenia", "Rich gardenia": "Deep gardenia"}
for c in json.loads((pkg / "lib/colors/japanese-traditional.json").read_text()):
    name = clean(re.sub(r"\(.*?\)+|\[.*?\]|\"", "", c["english translation"]))
    name = clean(re.sub(r"[\s-]*\bcolou?r(ed)?\b", "", name, flags=re.I))
    name = JAPAN_FIX.get(name, name)
    if name.lower() in ("half", "one kin dye", "long spring", "thin", "opposite flower", "meat", "", "fake purple", "disappearing purple"):
        continue
    if usable(name, c["hex"]) and not SKIP.search(name):
        out["japan"].append([name[0].upper() + name[1:], c["hex"], f'{c["name"]} {c["romanized"]}'])

WEB_SKIP = re.compile(r"^(light|dark|medium|pale|deep)\b|^(black|white)$", re.I)
out["web"] = [[re.sub(r"(?<=[a-z])(?=[A-Z])", " ", c["name"]), c["hex"]] for c in lists["windows"] if not WEB_SKIP.search(c["name"]) and not PEOPLE.search(c["name"]) and usable(c["name"], c["hex"])]

# Skip shades of other entries, and team, school and company colors.
WIKI_SKIP = re.compile(r"^(light|dark|medium|pale|deep|vivid|middle|maximum|bright|rich|warm|cool|strong|ultra)\b|^(black|white)$|"
                       r"\b(tiffany|barbie|pullman|ua|up|usafa|msu|ksu|ou|go green|android|minion|vantg|weezy|university|state|duke|"
                       r"princeton|syracuse|upsdell|tufts|star command|volt|#7|dodger|technobotanica|willpower|popstar)\b", re.I)
out["wiki"] = [[c["name"], c["hex"]] for c in lists["wikipedia"]
               if not WIKI_SKIP.search(c["name"]) and not PEOPLE.search(c["name"]) and not SKIP.search(c["name"]) and usable(c["name"], c["hex"])]

for key, rows in out.items():  # One entry per name.
    out[key] = list({r[0].lower(): r for r in reversed(rows)}.values())[::-1]

body = ",\n".join(f"{json.dumps(k)}: [\n" + ",\n".join(json.dumps(x, ensure_ascii=False) for x in v) + "\n]" for k, v in out.items())
dest = pathlib.Path(__file__).resolve().parent.parent / "colors.js"
dest.write_text("// Generated by tools/build_colors.py. Rows: name, hex. Werner adds animal, vegetable, mineral; japan adds the Japanese name.\nexport const COLORS = {\n" + body + "\n};\n")
print({k: len(v) for k, v in out.items()})
