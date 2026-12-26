"""Headlines in English and Slovenian: templates picked by the data. Two sentences, the second in the accent colour.

Rules: a template is only offered when its numbers exist and the comparison holds.
Amounts are rounded like on the cards. Comparisons are rounded down, so no claim is too big. Nothing here
comments on low numbers, weight or missed days, and missing data gives None.

Both languages share the rules, so they always make the same claim. The Slovenian lines are
written for Slovenian, not translated, and avoid forms that would guess the reader's gender.
"""
from __future__ import annotations

import calendar
import zlib
from math import floor

from .stats import TRIGLAV_M, title_of

COAST_KM = 46.6  # length of the Slovenian coast
MARATHON_KM = 42.195
EVEREST_M = 8849
FOOTBALL_MATCH_H = 1.5
FILM_H = 2
LANGUAGES = ("en", "sl")

Line = tuple[str, str]


def pick(variants: list[Line], seed: str) -> Line:
    """The same data always gives the same variant, so the text doesn't change on reload."""
    return variants[zlib.crc32(seed.encode()) % len(variants)]


def _done(en: list[Line], sl: list[Line], rule: str, seed: str, lang: str) -> dict:
    white, accent = pick(sl if lang == "sl" else en, seed)
    return {"white": white, "accent": accent, "rule": rule}


def _s(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else many or one + 's'}"


def _hm(seconds: float) -> str:
    minutes = round(seconds / 60)
    h, m = divmod(minutes, 60)
    return f"{h} h {m:02d}" if h else f"{m} min"


def _times(n: int) -> str:
    return {1: "once", 2: "twice"}.get(n, f"{n} times")


# ------------------------------------------------------------------ Slovenian

def form(n: int, one: str, two: str, few: str, many: str) -> str:
    """Slovenian counts one, two, three-four and the rest, by the last two digits: 101 dan, 102 dneva."""
    return {1: one, 2: two, 3: few, 4: few}.get(n % 100, many)


def _n(n: int, *forms: str) -> str:
    return f"{_num(n)} {form(n, *forms)}"


def _num(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _krat(n: int) -> str:
    return {1: "enkrat", 2: "dvakrat", 3: "trikrat"}.get(n, f"{n}-krat")


UR = ("ura", "uri", "ure", "ur")
DNI = ("dan", "dneva", "dnevi", "dni")
AKTIVNIH_DNI = ("aktiven dan", "aktivna dneva", "aktivni dnevi", "aktivnih dni")
AKTIVNOSTI = ("aktivnost", "aktivnosti", "aktivnosti", "aktivnosti")
OBISKOV = ("obisk", "obiska", "obiski", "obiskov")
KROGOV = ("krog", "kroga", "krogi", "krogov")
MESECI = ("januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december")
TITLES_SL = {"cycling": "Kolesarjenje", "walking": "Hoja in pohodništvo", "skiing": "Alpsko smučanje", "running": "Tek", "tennis": "Tenis",
             "disc_golf": "Disk golf", "golf": "Golf", "strength": "Fitnes", "swimming": "Plavanje", "open_water_swimming": "Plavanje na prostem",
             "stand_up_paddleboarding": "Supanje", "yoga": "Joga", "rowing": "Veslanje", "bouldering": "Balvansko plezanje"}


def title_sl(group: str) -> str:
    base = group.rsplit("_v", 1)[0] if group.rsplit("_v", 1)[-1].isdigit() else group
    return TITLES_SL.get(base) or title_of(group)


# --------------------------------------------------------------- sport chapters

def cycling(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    km = round((s["distance_m"] or 0) / 1000)
    gain, peak = s["gain_m"] or 0, s["biggest_month"]
    share = peak["value"] / s["distance_m"] if peak and s["distance_m"] and s.get("metric", "distance_m") == "distance_m" else 0
    seed = f"cycling{s['count']}{km}"
    if gain >= 3 * TRIGLAV_M:
        n = floor(gain / TRIGLAV_M)
        return _done([("Up was a theme.", f"That's {n} times up Triglav from sea level."),
                      ("Gravity filed a complaint.", f"You climbed Triglav {n} times over, from sea level."),
                      ("The hills know your name.", f"{n} Triglavs from sea level, with a saddle.")],
                     [("Šlo je predvsem navzgor.", f"To je {_krat(n)} na Triglav, z morske gladine."),
                      ("Gravitacija je vložila pritožbo.", f"Višine je za {_n(n, 'Triglav', 'Triglava', 'Triglave', 'Triglavov')}, merjeno od morja."),
                      ("Klanci te poznajo po imenu.", f"{_krat(n).capitalize()} na Triglav z morske gladine, in to na sedežu.")], "climbing", seed, lang)
    if share >= 0.3 and s["active_months"] >= 4:
        m, pct = peak["month"], floor(share * 100)
        name, mesec = calendar.month_name[m], MESECI[m - 1].capitalize()
        return _done([(f"{name} did the heavy lifting.", f"{pct}% of the year's kilometres in one month."),
                      (f"{name} got carried away.", f"It took {pct}% of the year's kilometres.")],
                     [(f"{mesec} je potegnil levji delež.", f"V enem mesecu {pct} % vseh kilometrov."),
                      (f"{mesec} se ni znal ustaviti.", f"Pobral je {pct} % vseh kilometrov v letu.")], "one big month", seed, lang)
    if km >= 3 * COAST_KM:
        n = floor((s["distance_m"] or 0) / 1000 / COAST_KM)
        return _done([(f"{km:,} km on two wheels.", f"That's the Slovenian coast, {n} times over."),
                      ("The bike got out a lot.", f"{km:,} km, or {n} Slovenian coasts end to end.")],
                     [(f"{_num(km)} km na dveh kolesih.", f"To je {_krat(n)} cela slovenska obala."),
                      ("Kolo ni imelo časa za prah.", f"{_num(km)} km ali {_krat(n)} po vsej slovenski obali.")], "distance", seed, lang)
    return _time(s, seed, lang, "ride", "in the saddle", ("vožnja", "vožnji", "vožnje", "voženj"), "v sedlu")


def _time(s: dict, seed: str, lang: str, one: str, where: str, enota: tuple, kje: str) -> dict:
    exact, count = (s["duration_s"] or 0) / 3600, s["count"]
    hours = round(exact)
    if exact >= 3:
        n = floor(exact / FOOTBALL_MATCH_H)
        tekem = _n(n, "nogometna tekma", "nogometni tekmi", "nogometne tekme", "nogometnih tekem")
        return _done([(f"{_s(count, one)} in the book.", f"{hours} hours, or {n} football matches without the referee."),
                      (f"{hours} hours {where}.", f"That's {n} football matches, with better views.")],
                     [(f"{_n(count, *enota)} v žepu.", f"{_n(hours, *UR)} ali {tekem} brez sodnika."),
                      (f"{_n(hours, *UR)} {kje}.", f"Toliko kot {tekem}, le razgled je boljši.")], "time", seed, lang)
    return _done([("It happened.", f"{_s(count, one)}, all of them yours."),
                  ("On the record.", f"{_s(count, one)}, written down for good.")],
                 [("Zgodilo se je.", f"{_n(count, *enota)}, s tvojim podpisom."),
                  ("Je zapisano.", f"{_n(count, *enota)}, za vedno v zgodovini.")], "plain", seed, lang)


def running(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    exact = (s["distance_m"] or 0) / 1000
    km, seed = round(exact), f"running{s['count']}{floor(exact)}"
    if exact >= 2 * MARATHON_KM:
        n = floor(exact / MARATHON_KM)
        maratonov = _n(n, "maraton", "maratona", "maratoni", "maratonov")
        return _done([("Your shoes have opinions.", f"{n} marathons' worth of them."),
                      ("One foot, then the other.", f"Repeat for {km:,} km, or {n} marathons."),
                      (f"{km:,} km on foot, in a hurry.", f"That's {n} marathons, minus the medals.")],
                     [("Tvoji copati imajo svoje mnenje.", f"Po {_n(n, 'maratonu', 'maratonih', 'maratonih', 'maratonih')} ga tudi povejo."),
                      ("Ena noga, potem druga.", f"In tako {_num(km)} km ali {maratonov}."),
                      (f"{_num(km)} km peš, ampak na hitro.", f"Toliko kot {maratonov}, samo brez medalj.")], "marathons", seed, lang)
    return _time(s, seed, lang, "run", "of running", ("tek", "teka", "teki", "tekov"), "teka")


def walking(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    exact = (s["distance_m"] or 0) / 1000
    km, seed = round(exact), f"walking{s['count']}{floor(exact)}"
    if exact >= COAST_KM:
        n = floor(exact / COAST_KM)
        return _done([("The scenic route, on purpose.", f"{km:,} km, or the Slovenian coast {_times(n)}."),
                      ("Slow travel, taken seriously.", f"You walked the length of the Slovenian coast {_times(n)}.")],
                     [("Po daljši poti, in to nalašč.", f"{_num(km)} km ali {_krat(n)} po vsej slovenski obali."),
                      ("Počasno potovanje, vzeto resno.", f"Slovenska obala od začetka do konca, {_krat(n)}.")], "distance", seed, lang)
    return _time(s, seed, lang, "outing", "on foot", ("izlet", "izleta", "izleti", "izletov"), "peš")


def skiing(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    down, seed, days = s["loss_m"] or 0, f"skiing{s['count']}{s['loss_m']}", s["active_days"]
    if down >= 2 * EVEREST_M:
        n = floor(down / EVEREST_M)
        return _done([("Down was the plan.", f"{n} Everests of descent, summit to sea."),
                      ("Gravity did its share.", f"You skied down {n} Everests. The lifts did the other part.")],
                     [("Načrt je bil: dol.", f"{_n(n, 'Everest', 'Everesta', 'Everesti', 'Everestov')} spusta, od vrha do morja."),
                      ("Gravitacija je opravila svoje.", f"Spusta je za {_n(n, 'Everest', 'Everesta', 'Evereste', 'Everestov')}. Ostalo so naredile žičnice.")],
                     "everests", seed, lang)
    if down >= TRIGLAV_M:
        n = floor(down / TRIGLAV_M)
        return _done([("Down was the plan.", f"Triglav to sea level, {_times(n)}."),
                      ("Gravity did its share.", f"You skied the height of Triglav {_times(n)}.")],
                     [("Načrt je bil: dol.", f"S Triglava do morja, {_krat(n)}."),
                      ("Gravitacija je opravila svoje.", f"Za celo višino Triglava, {_krat(n)}.")], "triglavs", seed, lang)
    return _done([("Snow was found.", f"{_s(days, 'day')} of it."), ("The skis got out.", f"{_s(days, 'day')} on the slopes.")],
                 [("Sneg se je našel.", f"Dovolj za {_n(days, 'dan', 'dneva', 'dni', 'dni')}."),
                  ("Smuči so prišle na zrak.", f"{_n(days, *DNI)} na smučišču.")], "days", seed, lang)


def tennis(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    exact, seed = (s["duration_s"] or 0) / 3600, f"tennis{s['count']}"
    hours = round(exact)
    if exact >= 4:
        n = floor(exact / FILM_H)
        filmov = _n(n, "film", "filma", "filmi", "filmov")
        return _done([("Net gains.", f"{hours} hours on court, or {n} films with more running."),
                      ("The ball kept coming back.", f"For {hours} hours. That's {n} films, all of them action.")],
                     [("Igra, niz, navada.", f"{_n(hours, *UR)} na igrišču ali {filmov}, samo z več teka."),
                      ("Žogica se je vedno vrnila.", f"{_n(hours, *UR)} tenisa. Toliko kot {filmov}, in to akcijskih.")], "time", seed, lang)
    return _time(s, seed, lang, "session", "on court", ("termin", "termina", "termini", "terminov"), "na igrišču")


def disc_golf(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    hours, seed, krogov = round((s["duration_s"] or 0) / 3600), f"disc{s['count']}", _n(s["count"], *KROGOV)
    en: list[Line] = [("A walk, with throwing.", f"{_s(s['count'], 'round')} of disc golf.")]
    sl: list[Line] = [("Sprehod, samo z metanjem.", f"{krogov} disk golfa.")]
    if hours:
        en.insert(0, ("The trees were warned.", f"{_s(s['count'], 'round')} of disc golf in {_s(hours, 'hour')}."))
        sl.insert(0, ("Drevesa so bila opozorjena.", f"{krogov} disk golfa v {_n(hours, 'uri', 'urah', 'urah', 'urah')}."))
    return _done(en, sl, "rounds", seed, lang)


def strength(s: dict, lang: str = "en") -> dict | None:
    if not s.get("count"):
        return None
    obiskov = _n(s["count"], *OBISKOV)
    return _done([("Heavy things were moved.", f"{_s(s['count'], 'gym session')}, and everything was put back."),
                  ("The floor held.", f"{_s(s['count'], 'gym session')} of picking things up.")],
                 [("Težke stvari so se premikale.", f"{obiskov} fitnesa in vse je spet na svojem mestu."),
                  ("Tla so zdržala.", f"{obiskov} fitnesa. Vsakič se je kaj dvignilo.")], "sessions", f"gym{s['count']}", lang)


def sport(group: str, s: dict, lang: str = "en") -> dict | None:
    own = {"cycling": cycling, "running": running, "walking": walking, "skiing": skiing, "tennis": tennis,
           "disc_golf": disc_golf, "strength": strength}.get(group)
    if own:
        return own(s, lang)
    if not s.get("count"):
        return None
    time = _hm(s["duration_s"] or 0)
    return _done([(f"{title_of(group)}, {_times(s['count'])}.", f"{time} well spent."),
                  (f"{title_of(group)} made the cut.", f"{_s(s['count'], 'session')}, {time}.")],
                 [(f"{title_sl(group)}, {_krat(s['count'])}.", f"{time} dobro porabljenega časa."),
                  (f"{title_sl(group)}: tudi to šteje.", f"{_n(s['count'], 'trening', 'treninga', 'treningi', 'treningov')}, {time}.")], "generic", group, lang)


# ----------------------------------------------------------------- whole year

def opening(t: dict, year: int, lang: str = "en") -> dict | None:
    n = t["count"]
    if not n:
        return None
    return _done([(f"This was your {year}.", f"{_s(n, 'activity', 'activities')}, start to finish."),
                  (f"{year}, best enjoyed sitting down.", "You've moved enough."),
                  ("Previously, on your year.", f"{_s(n, 'episode')}, no filler.")],
                 [(f"To je bilo tvoje leto {year}.", f"{_n(n, *AKTIVNOSTI)} od začetka do konca."),
                  (f"Leto {year}, najbolje sede.", "Gibanja je bilo že dovolj."),
                  ("V prejšnjih delih tvojega leta ...", f"{_n(n, 'epizoda', 'epizodi', 'epizode', 'epizod')}, brez mašil.")], "opening", f"open{n}", lang)


def totals(t: dict, lang: str = "en") -> dict | None:
    if not t["count"]:
        return None
    exact = (t["duration_s"] or 0) / 3600
    hours = round(exact)
    if exact >= 72:
        n = floor(exact / 24)
        return _done([("You kept moving.", f"{hours} hours, or {n} days and nights in a row."),
                      ("Sitting still was optional.", f"{hours} hours of motion. That's {n} full days.")],
                     [("Mirovanje ni prišlo v poštev.", f"{_n(hours, *UR)} gibanja ali {_n(n, *DNI)} in noči brez postanka."),
                      ("Sedenje je bilo neobvezno.", f"{_n(hours, *UR)} gibanja. Toliko kot {_n(n, 'cel dan', 'cela dneva', 'celi dnevi', 'celih dni')}.")],
                     "days", f"tot{hours}", lang)
    return _done([("It adds up.", f"{_s(t['count'], 'activity', 'activities')} on {_s(t['active_days'], 'day')}.")],
                 [("Se kar nabere.", f"{_n(t['count'], *AKTIVNOSTI)} v {_n(t['active_days'], 'dnevu', 'dneh', 'dneh', 'dneh')}.")], "plain", "t", lang)


def overview(t: dict, top: dict | None, lang: str = "en") -> dict | None:
    if not t["count"] or not top:
        return None
    share = floor(100 * (top["duration_s"] or 0) / t["duration_s"]) if t["duration_s"] else 0
    return _done([(f"{_s(t['active_days'], 'active day')}.", f"{top['title']} took {share}% of the time.")],
                 [(f"{_n(t['active_days'], *AKTIVNIH_DNI)}.", f"{title_sl(top['id'])} pobere {share} % časa.")], "overview", "o", lang)


def also(rows: list[dict], lang: str = "en") -> dict | None:
    if not rows:
        return None
    n = len(rows)
    return _done([("There was more.", f"{_s(n, 'other sport')} made a guest appearance."),
                  ("And now, the supporting cast.", f"{_s(n, 'sport')} in smaller roles.")],
                 [("Pa še nekaj je bilo.", f"{_n(n, 'drug šport', 'druga športa', 'drugi športi', 'drugih športov')} v gostujoči vlogi."),
                  ("In zdaj stranske vloge.", f"{_n(n, 'šport', 'športa', 'športi', 'športov')} z manj minutami.")], "also", f"also{n}", lang)


def records(r: dict, lang: str = "en") -> dict | None:
    if not r["longest_day"]:
        return None
    long, streak = _hm(r["longest_day"]["value"]), r["longest_streak"]["days"]
    en = [("Some days got out of hand.", f"The longest had {long} of movement."),
          ("The highlights reel.", f"Your longest day: {long} on the move.")]
    sl = [("Nekateri dnevi so ušli z vajeti.", f"Najdaljši je imel {long} gibanja."),
          ("Izbor najboljših trenutkov.", f"Najdaljši dan: {long} v gibanju.")]
    if streak >= 4:
        en.append((f"{streak} days without a break.", f"And one day with {long} of movement."))
        sl.append((f"{_n(streak, *DNI)} brez premora.", f"In en dan, ki je imel {long} gibanja."))
    return _done(en, sl, "records", f"rec{r['longest_day']['value']}{streak}", lang)


def routes(n: int, lang: str = "en") -> dict | None:
    if not n:
        return None
    return _done([("Every line is somewhere you went.", f"{_s(n, 'route')}, in order of appearance."),
                  ("Proof you left the house.", f"{_s(n, 'route')} of it.")],
                 [("Vsaka črta je tvoja pot.", f"{_n(n, 'pot', 'poti', 'poti', 'poti')} po vrstnem redu."),
                  ("Dokazi, da kavč ni zmagal.", f"Na zemljevidu jih je {_num(n)}.")], "routes", f"r{n}", lang)


def body(b: dict | None, lang: str = "en") -> dict | None:
    if not b:
        return None
    by = {m["id"]: m for m in b["metrics"]}
    if "sleep" in by:
        mean = _hm(by["sleep"]["mean"] * 3600)
        return _done([("Your body kept notes.", f"It slept {mean} a night on average."),
                      ("The night shift was busy.", f"{mean} of sleep on an average night.")],
                     [("Telo si je vse zapisalo.", f"V povprečju {mean} spanja na noč."),
                      ("Nočna izmena je delala.", f"{mean} spanja v povprečni noči.")], "sleep", mean, lang)
    if "rhr" in by:
        n = round(by["rhr"]["mean"])
        return _done([("Your heart kept count.", f"{n} beats a minute at rest, on average.")],
                     [("Srce je štelo.", f"V mirovanju povprečno {_n(n, 'udarec', 'udarca', 'udarci', 'udarcev')} na minuto.")], "rhr", "h", lang)
    first = b["metrics"][0]
    return _done([("Your body kept notes.", f"{first['label']} on {_s(first['days'], 'day')}.")],
                 [("Telo si je vse zapisalo.", f"Meritev je za {_n(first['days'], 'dan', 'dneva', 'dni', 'dni')}.")], "other", "b", lang)


REGION = {"quads": "Legs", "hamstrings": "Legs", "glutes": "Legs", "calves": "Legs", "chest": "Chest and arms", "triceps": "Chest and arms",
          "shoulders": "Shoulders", "traps": "Back", "back": "Back", "biceps": "Back and arms", "lower_back": "Back", "abs": "The core",
          "obliques": "The core", "forearms": "Grip"}
REGION_SL = {"Legs": ("Noge so imele glavno besedo.", "noge"), "Chest and arms": ("Prsi in roke so imele glavno besedo.", "prsi in roke"),
             "Shoulders": ("Ramena so imela glavno besedo.", "ramena"), "Back": ("Hrbet je imel glavno besedo.", "hrbet"),
             "Back and arms": ("Hrbet in roke so imeli glavno besedo.", "hrbet in roke"), "The core": ("Trebuh je imel glavno besedo.", "trebuh"),
             "Grip": ("Podlakti sta imeli glavno besedo.", "podlakti")}
ZA_MISICO = {"quads": "sprednji del stegen", "hamstrings": "zadnji del stegen", "glutes": "zadnjico", "calves": "meča", "chest": "prsi",
             "triceps": "triceps", "shoulders": "ramena", "traps": "trapez", "back": "hrbet", "biceps": "biceps", "lower_back": "spodnji del hrbta",
             "abs": "trebuh", "obliques": "stranske trebušne mišice", "forearms": "podlakti"}


def muscles(m: dict | None, lang: str = "en") -> dict | None:
    if not m:
        return None
    top, n = next(iter(m["by_muscle"].items()))
    region, name, serij = REGION[top], top.replace("_", " "), _n(n, "težka serija", "težki seriji", "težke serije", "težkih serij")
    beseda, kdo = REGION_SL[region]
    return _done([(f"{region} did the talking.", f"{_s(n, 'hard set')} for {name}."), (f"{region} got the memo.", f"{_s(n, 'hard set')} landed on {name}.")],
                 [(beseda, f"{serij} za {ZA_MISICO[top]}."), (f"Glavni naslovnik: {kdo}.", f"{serij} za {ZA_MISICO[top]}.")], "muscles", f"{top}{n}", lang)


def months(rows: list[dict], lang: str = "en") -> dict | None:
    best = max(rows, key=lambda r: r["duration_s"] or 0)
    if not best["duration_s"]:
        return None
    name, mesec, time = calendar.month_name[best["month"]], MESECI[best["month"] - 1].capitalize(), _hm(best["duration_s"])
    return _done([(f"{name} had the most to say.", f"{time} on the move."), (f"{name} went all in.", f"{time}, more than any other month.")],
                 [(f"{mesec} je imel največ povedati.", f"{time} v gibanju."), (f"{mesec} je šel na polno.", f"{time}, več kot kateri koli drug mesec.")],
                 "months", name, lang)


PERSONA_LINES = {
    "goat": "If there is a flat way, you haven't noticed it.", "weekend": "Monday to Friday is just the approach.",
    "early": "The sun has filed a noise complaint.", "late": "Your day starts when the office ends.",
    "specialist": "Why try everything when you've found the thing?", "hauler": "Short sessions are for warming up.",
    "metronome": "Week after week, set your watch by it.", "free": "The plan is that there is no plan.",
}
PERSONA_SL = {
    "goat": ("Gorski kozorog", "Če obstaja ravna pot, je ostala neopažena."),
    "weekend": ("Vikend na pobegu", "Od ponedeljka do petka je samo dostop do izhodišča."),
    "early": ("Zgodnja ptica", "Sonce je prijavilo kaljenje miru."),
    "late": ("Večerna izmena", "Tvoj dan se začne, ko se služba konča."),
    "specialist": ("Ena velika ljubezen", "Zakaj bi iskali naprej, če je prava stvar že tu?"),
    "hauler": ("Dolga proga", "Kratki treningi so za ogrevanje."),
    "metronome": ("Metronom", "Teden za tednom. Po tebi se lahko nastavi ura."),
    "free": ("Svobodna duša", "Načrt je, da načrta ni."),
}


def persona(p: dict | None, lang: str = "en") -> dict | None:
    if not p:
        return None
    if lang == "sl":
        name, line = PERSONA_SL[p["id"]]
        return {"white": f"Tvoj tip: {name}.", "accent": line, "rule": p["id"]}
    return {"white": f"You are {p['name']}.", "accent": PERSONA_LINES[p["id"]], "rule": p["id"]}


def replay(t: dict, lang: str = "en") -> dict | None:
    return _done([("Watch it build.", "One day at a time, from the very first one.")],
                 [("Poglej, kako raste.", "Dan za dnem, od čisto prvega.")], "replay", "r", lang) if t["count"] else None


def closing(t: dict, year: int, lang: str = "en") -> dict | None:
    if not t["count"]:
        return None
    return _done([(f"That's {year}, all wrapped.", f"{_s(t['active_days'], 'active day')} and one you."),
                  ("Roll the credits.", f"Starring you, in {_s(t['count'], 'activity', 'activities')}.")],
                 [(f"Leto {year}, lepo zavito.", f"{_n(t['active_days'], *AKTIVNIH_DNI)} in ena zvezda: ti."),
                  ("Odjavna špica, prosim.", f"V glavni vlogi ti, v {_n(t['count'], 'aktivnosti', 'aktivnostih', 'aktivnostih', 'aktivnostih')}.")],
                 "closing", f"c{t['count']}", lang)
