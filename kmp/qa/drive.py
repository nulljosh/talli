#!/usr/bin/env python3
"""Uses the real app the way a person would, on an Android emulator or a Linux desktop, and checks what the server heard.

    python3 qa/drive.py android <debug.apk> <pictures>
    python3 qa/drive.py linux <path to Talli> <pictures>
"""
import atexit, json, os, re, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

KIND, APP, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
failed = []


def run(*cmd, **kw):
    return subprocess.run(cmd, capture_output=True, timeout=60, **kw).stdout


def server(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(f"http://localhost:8787{path}", data=data)))


def heard(route):
    return [r["body"] for r in server("/_log") if r["route"] == route]


class Android:
    ID = "com.nulljosh.talli.android"

    def __init__(self):
        run("adb", "install", "-r", APP)

    def start(self, day):
        run("adb", "shell", "am", "force-stop", self.ID)
        run("adb", "shell", "am", "start", "-W", "-n", f"{self.ID}/com.nulljosh.talli.MainActivity", "--es", "server", "http://10.0.2.2:8787", "--es", "day", day)

    def words(self):
        run("adb", "shell", "uiautomator", "dump", "/sdcard/ui.xml")
        try:
            tree = ET.fromstring(run("adb", "shell", "cat", "/sdcard/ui.xml"))
        except ET.ParseError:
            return []
        out = []
        for n in tree.iter("node"):
            box = [int(v) for v in re.findall(r"\d+", n.get("bounds", ""))]
            for text in (n.get("text"), n.get("content-desc")):
                if text:
                    out.append((text, (box[0] + box[2]) // 2, (box[1] + box[3]) // 2))
        return out

    def tap(self, x, y): run("adb", "shell", "input", "tap", str(x), str(y))
    def type(self, text): run("adb", "shell", "input", "text", text)
    def clear(self): run("adb", "shell", "input", "keyevent", "KEYCODE_MOVE_END", *["KEYCODE_DEL"] * 20)
    def hide_keys(self): run("adb", "shell", "input", "keyevent", "111")
    def enter(self): run("adb", "shell", "input", "keyevent", "66")
    def back(self): run("adb", "shell", "input", "keyevent", "4")
    def picture(self, name): open(f"{OUT}/{name}.png", "wb").write(run("adb", "exec-out", "screencap", "-p"))


class Linux:
    app = None

    def start(self, day):
        if self.app:
            self.app.terminate()
            self.app.wait(20)
        env = {**os.environ, "TALLI_TEST_SERVER": "http://localhost:8787", "TALLI_TEST_DAY": day}
        self.app = subprocess.Popen([APP], env=env)
        atexit.register(self.app.kill)  # a crash here must not leave the app holding the job open

    def words(self):
        """Reads the window with OCR: every line, and every run of words in it."""
        self.picture("now")
        # Two passes for dark text on the cards, then one for the sign-in fields and one for white text on the sky,
        # which compare each spot with what is around it instead of using one cut-off.
        rows, lines = {}, []
        for page, size, look, layout in (("cards", 150, ["-threshold", "75%"], "11"), ("rows", 150, ["-threshold", "75%", "-negate"], "6"),
                                         ("fields", 250, ["-negate", "-lat", "40x40+12%", "-negate"], "11"), ("sky", 250, ["-lat", "40x40+12%", "-negate"], "6")):
            run("convert", f"{OUT}/now.png", "-alpha", "off", "-colorspace", "Gray", "-resize", f"{size}%", *look, f"/tmp/{page}.png")
            lines += [f"{page}\t{size / 100}\t{l}" for l in run("tesseract", f"/tmp/{page}.png", "-", "--psm", layout, "tsv").decode().splitlines()[1:]]
        for line in lines:
            c = line.split("\t")
            page, size = c.pop(0), float(c.pop(0))
            if len(c) == 12 and c[11].strip():
                rows.setdefault((page, size, *c[2:5]), []).append((c[11], int(c[6]), int(c[7]), int(c[8]), int(c[9])))
        out = []
        for (_, size, *_), ws in rows.items():
            x0, x1 = ws[0][1], ws[-1][1] + ws[-1][3]
            out.append((" ".join(w[0] for w in ws), int((x0 + x1) / 2 / size), int((ws[0][2] + ws[0][4] / 2) / size)))
        return out

    def tap(self, x, y): run("xdotool", "mousemove", str(x), str(y), "sleep", "0.1", "click", "1")
    def type(self, text): run("xdotool", "type", "--delay", "40", text)
    def clear(self): run("xdotool", "key", "ctrl+a", "BackSpace")
    def hide_keys(self): pass
    def enter(self): run("xdotool", "key", "Return")
    def back(self): run("xdotool", "key", "Escape")
    def picture(self, name): run("import", "-window", "root", f"{OUT}/{name}.png")


ui = Android() if KIND == "android" else Linux()


def plain(text):
    """I, l, 1 and | look the same to the reader, and it doubles or drops spaces."""
    return re.sub("i+", "i", re.sub("[l1|!]", "i", re.sub(r"\s", "", text.lower())))


def find(text, wait=20):
    end = time.time() + wait
    while time.time() < end:
        # an exact match first: "Password" is the field, "password" is in the small print
        for w in sorted(ui.words(), key=lambda w: w[0].strip() != text):
            if text.lower() in w[0].lower() or (KIND == "linux" and plain(text) in plain(w[0])):
                return w
        time.sleep(0.5)
    return None


def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name, flush=True)
    if not ok:
        failed.append(name)
        if len(failed) > 6:
            sys.exit("Too much is wrong to go on.")  # each miss waits, so a broken app would take half an hour
        print("     on screen:", " / ".join(w[0] for w in ui.words())[:600], flush=True)
        ui.picture("fail-" + re.sub(r"\W+", "-", name.lower()))


def shows(name, text, wait=20):
    check(name, find(text, wait) is not None)


def tap(text):
    hit = find(text)
    if hit:
        ui.tap(hit[1], hit[2])
        time.sleep(1)
    else:
        check(f"there is a '{text}' to press", False)


def sign_in(password):
    ui.clear()
    ui.type(password)
    ui.hide_keys()
    time.sleep(0.5)
    if KIND == "linux":  # the Enter key, as people do on a desktop
        return run("xdotool", "key", "Return")
    hits = [w for w in ui.words() if plain(w[0]) == plain("Sign in")]
    if hits:
        ui.tap(hits[-1][1], hits[-1][2])
    check("the sign-in button is there", bool(hits))


server("/_reset")
ui.start("2026-12-22")
shows("a new person sees the sign-in page", "See your next", 60)
ui.picture("1-sign-in")

tap("BCeID username")
ui.type("sample.person")
for _ in range(2):  # a slow emulator can lose the last letters: look, and type it again
    if KIND == "linux" or find("sample.person", 5):
        break
    ui.clear()
    ui.type("sample.person")
ui.hide_keys()
tap("Password")
sign_in("wrong")
shows("a wrong password says so", "password is wrong")
time.sleep(3)
check("a wrong password is sent once and never again", len(heard("POST /api/login")) == 1)

field = [w for w in ui.words() if w[0].strip() == "Password" or re.fullmatch(r"[•●*.eo]{4,}", w[0].strip())]
if field:
    ui.tap(field[0][1], field[0][2])
sign_in("right")
shows("signing in shows the payment", "1,750")
shows("Home counts down to the day", "Tomorrow")
shows("Home names the day", "December 23")
ui.picture("2-home")

shows("Home asks which assistance you are on", "PWD status?")
tap("on PWD")
check("the answer reaches the server", heard("POST /api/pwd-profile") == [{"status": "approved"}])
time.sleep(1)
check("it is asked only once", not find("PWD status?", 1))
ui.picture("2-home-answered")

tap("Paid yet")
time.sleep(1)
check("ticking off the cheque reaches the server", heard("POST /api/paid-status") == [{"paid": True, "month": "2026-12"}])
ui.picture("3-home-paid")

tap("Paydays")
shows("Paydays lists what is coming", "January 20")
ui.picture("4-paydays")
ui.back()
shows("going back returns to Home", "Next payment")
tap("Details")
shows("Details adds up the year", "21,000")
ui.picture("5-details")

tap("Status")
shows("Status lists the benefits", "Active benefits")
ui.picture("6-status")
tap("Estimate your federal tax")
tap("Pay before deductions")
ui.type("30000")
ui.enter()  # the keypad covers the button on a phone, and the reader cannot see white on blue on Linux
shows("the tax estimate shows", "1,687")
check("only what was typed is sent", heard("POST /api/taxes/estimate") == [{"pay": "30000", "other": "", "cpp": "", "ei": ""}])
ui.picture("6-tax")
tap("Messages")
shows("Messages shows what BC sent", "December payment has been")
tap("December payment has been")
time.sleep(1)
check("reading a message reaches the server", {"readIds": ["a"]} in heard("POST /api/read-messages"))
ui.picture("7-messages")
tap("Settings")
shows("Settings opens", "Sign out")
ui.picture("8-settings")

ui.start("2026-12-22")
shows("a restart keeps you signed in", "1,750", 60)
check("a restart does not sign in again", len(heard("POST /api/login")) == 2)
time.sleep(1)
shows("the cheque stays ticked off", "Paid", 5)

tap("Settings")
tap("Income assistance")
time.sleep(1)
check("Settings can change the answer", heard("POST /api/pwd-profile")[-1:] == [{"status": "income"}])
tap("Home")
shows("income assistance shows its own amount", "1,060")
shows("and its own name", "Income assistance")
ui.start("2027-01-03")
shows("the monthly report shows when it is due", "report is due", 60)
ui.picture("9-report")
tap("filed it")
time.sleep(1)
check("marking the report filed reaches the server", heard("POST /api/report-status") == [{"month": "2027-01", "filed": True}])

if KIND == "android":
    run("adb", "shell", "cmd", "uimode", "night", "yes")
    ui.start("2026-12-22")
    shows("dark mode opens", "1,060", 60)
    ui.picture("10-home-dark")
    run("adb", "shell", "settings", "put", "system", "font_scale", "2.0")
    ui.start("2026-12-22")
    shows("the largest text still shows the payment", "1,060", 60)
    ui.picture("11-home-large-text")
    run("adb", "shell", "settings", "put", "system", "font_scale", "1.0")
    ui.start("2026-12-22")

tap("Settings")
tap("Sign out")
shows("signing out goes back to the start", "See your next")
ui.picture("12-signed-out")
ui.start("2026-12-22")
shows("it stays signed out", "See your next", 60)

if ui.__class__ is Linux:
    ui.app.terminate()
print(f"\n{len(failed)} failed" if failed else "\nAll good")
sys.exit(bool(failed))
