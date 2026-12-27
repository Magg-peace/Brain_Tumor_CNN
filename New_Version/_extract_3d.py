from pathlib import Path
text = Path("static/imaging/reference.js").read_text(encoding="utf-8")

def around(needle, before=100, after=500, n=3):
    idx = 0
    found = 0
    print(f"\n######## {needle} ########")
    while found < n:
        i = text.find(needle, idx)
        if i < 0:
            print("total", found)
            break
        print(f"\n--- @{i} ---")
        print(text[max(0,i-before):i+after].replace("\n","\\n"))
        idx = i + len(needle)
        found += 1

around("vT=", before=60, after=180, n=8)
around("function Tm(", before=40, after=700, n=2)
around("var wm", before=20, after=200, n=4)
