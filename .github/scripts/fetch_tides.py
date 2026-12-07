"""Download LINZ standard-port tide tables (CSV) for the ports in tides/ports.json
and write tides/index.json for the app. Runs in GitHub Actions at each deploy."""
import datetime, json, pathlib, re, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2] / "tides"
BASE = "https://static.charts.linz.govt.nz/tide-tables/maj-ports/csv/"
ports = json.loads((ROOT / "ports.json").read_text())
year = datetime.date.today().year
index = []
for p in ports:
    files = {}
    for y in range(year - 2, year + 3):
        url = BASE + urllib.parse.quote(f"{p['name']} {y}.csv")
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                body = r.read().decode("utf-8-sig", "replace")
        except Exception as e:
            print(f"skip {p['name']} {y}: {e}")
            continue
        rows = [l for l in body.splitlines() if re.match(r"\s*\d{1,2}\s*,", l)]
        if len(rows) < 300:
            print(f"skip {p['name']} {y}: only {len(rows)} day rows")
            continue
        name = f"{p['slug']}-{y}.csv"
        (ROOT / name).write_text(body)
        files[str(y)] = name
        print(f"ok {p['name']} {y}: {len(rows)} days")
    index.append({**p, "files": files})
(ROOT / "index.json").write_text(json.dumps(index, indent=1))
print("ports with tables:", sum(1 for p in index if p["files"]))
