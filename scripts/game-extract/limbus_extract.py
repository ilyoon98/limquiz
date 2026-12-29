#!/usr/bin/env python3
"""Read-only helpers for pulling images and data out of a local Limbus Company install.

Needs UnityPy (scripts/game-extract/requirements.txt). Nothing here writes to the game
folder or its download cache; all output goes to .game-extract/ at the repo root, which is
git-ignored. Usage and the known asset locations are in README.md ("로컬 게임 파일 추출").

Kept as one file on purpose: it also runs with `python -I`, where sibling modules are not importable.
"""
import argparse
import collections
import glob
import json
import os
import re
import sys
import time
import warnings
from multiprocessing import Pool

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = os.path.join(REPO, ".game-extract")
GAME = os.environ.get("LIMBUS_DATA") or r"C:\Program Files (x86)\Steam\steamapps\common\Limbus Company\LimbusCompany_Data"
CACHE = os.environ.get("LIMBUS_CACHE") or os.path.join(os.path.expanduser("~"), "AppData", "LocalLow", "Unity", "ProjectMoon_LimbusCompany")
FALLBACK_VERSION = "6000.3.12f1"
SAME_PICTURE = 9.0  # fingerprint distance under which two images are the same picture (identical assets score about 0.1)
IMAGE_KINDS = ("Sprite", "Texture2D")


# ---------- shared helpers ----------

def unity_version(game):
    """Downloaded bundles carry no Unity version, so take it from the install."""
    try:
        with open(os.path.join(game, "globalgamemanagers"), "rb") as f:
            found = re.search(rb"\d{4}\.\d+\.\d+[abfp]\d+", f.read(4096))
        if found:
            return found.group(0).decode()
    except OSError:
        pass
    return FALLBACK_VERSION


def load(path, version):
    import UnityPy
    warnings.simplefilter("ignore")
    UnityPy.config.FALLBACK_UNITY_VERSION = version
    return UnityPy.load(path)


def bundles(cache):
    """(relative dir, file path, size) of every downloaded bundle, smallest first."""
    found = []
    for folder, _, files in os.walk(cache):
        if "__data" in files:
            path = os.path.join(folder, "__data")
            found.append((os.path.relpath(folder, cache).replace("\\", "/"), path, os.path.getsize(path)))
    return sorted(found, key=lambda item: item[2])


def builtin_files(game):
    return [os.path.join(game, name) for name in sorted(os.listdir(game))
            if name.endswith(".assets") or re.fullmatch(r"level\d+", name)]


def read_index(path):
    if not os.path.exists(path):
        sys.exit(f"No index at {path}. Run the `index` command first.")
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def read_json(path):
    with open(path, encoding="utf-8-sig") as f:
        return json.load(f)


def safe_join(root, relative, suffix=None):
    """Destination under root for an asset path; names come from game data, so never trust them as paths."""
    parts = [re.sub(r'[<>:"|?*\x00-\x1f]', "_", part).strip(". ") or "_"
             for part in relative.replace("\\", "/").split("/") if part not in ("", ".", "..")]
    path = os.path.join(root, *parts)
    if suffix is not None:
        path = os.path.splitext(path)[0] + suffix
    return path


def image_size(kind, data):
    if kind == "Sprite":
        return int(data.m_Rect.width), int(data.m_Rect.height)
    return int(data.m_Width), int(data.m_Height)


def fingerprint(image):
    """24x24 greyscale of the visible part, so padding, size and background differences do not matter."""
    from PIL import Image
    image = image.convert("RGBA")
    box = image.getchannel("A").point(lambda v: 255 if v > 16 else 0).getbbox()
    if not box:
        return None
    image = image.crop(box)
    grey = Image.new("RGBA", image.size, (128, 128, 128, 255))
    grey.alpha_composite(image)
    return grey.convert("L").resize((24, 24), Image.BILINEAR).tobytes()


def distance(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def nearest(print_, references):
    return min(((distance(print_, ref), name) for name, ref in references), key=lambda pair: pair[0])


def load_references(pattern):
    from PIL import Image
    files = sorted(glob.glob(pattern if os.path.isabs(pattern) else os.path.join(REPO, pattern)))
    references = [(os.path.basename(path), fingerprint(Image.open(path))) for path in files]
    references = [(name, print_) for name, print_ in references if print_ is not None]
    if not references:
        sys.exit(f"No reference images match {pattern}")
    return references


# ---------- index: what is in the download cache ----------

def _index_one(task):
    relative, path, size, version = task
    record = {"dir": relative, "size": size}
    try:
        env = load(path, version)
        record["containers"] = list(env.container.keys())
        record["sprites"] = [o.peek_name() for o in env.objects if o.type.name == "Sprite"]
        record["textures"] = [o.peek_name() for o in env.objects if o.type.name == "Texture2D"]
    except Exception as error:  # one unreadable bundle must not stop the run
        record["error"] = repr(error)[:200]
    return record


def cmd_index(args):
    version = unity_version(args.game)
    tasks = [(relative, path, size, version) for relative, path, size in bundles(args.cache)]
    if not tasks:
        sys.exit(f"No bundles under {args.cache}. Start the game once so it downloads its data.")
    os.makedirs(os.path.dirname(args.index), exist_ok=True)
    started, totals = time.time(), collections.Counter()
    temporary = args.index + ".tmp"
    with Pool(args.workers, maxtasksperchild=40) as pool, open(temporary, "w", encoding="utf-8") as out:
        for done, record in enumerate(pool.imap_unordered(_index_one, tasks, chunksize=4), 1):
            out.write(json.dumps(record, ensure_ascii=False) + "\n")
            totals["errors"] += "error" in record
            for key in ("containers", "sprites", "textures"):
                totals[key] += len(record.get(key, []))
            if done % 200 == 0:
                print(f"{done}/{len(tasks)}  {time.time() - started:.0f}s", flush=True)
    os.replace(temporary, args.index)
    print(f"Unity {version} · {len(tasks)} bundles · {totals['containers']} asset paths · {totals['sprites']} sprites · "
          f"{totals['textures']} textures · {totals['errors']} unreadable · {time.time() - started:.0f}s")
    print(f"Wrote {args.index}")


# ---------- find: search the index ----------

def _cut(total, limit):
    return f" (showing the first {limit} of {total} lines; raise --limit)" if total > limit else ""


def cmd_find(args):
    pattern = re.compile(args.pattern, re.I)
    rows = read_index(args.index)
    if args.names:
        hits = collections.defaultdict(set)
        for row in rows:
            for key, kind in (("sprites", "sprite"), ("textures", "texture")):
                for name in row.get(key, []):
                    if pattern.search(name):
                        hits[(name, kind)].add(row["dir"])
        for (name, kind), where in sorted(hits.items())[:args.limit]:
            print(f"{kind:8} {name}   [{len(where)} bundle(s): {sorted(where)[0]}]")
        print(f"{len(hits)} object names match" + _cut(len(hits), args.limit))
        return
    paths = [(path, row["dir"]) for row in rows for path in row.get("containers", []) if pattern.search(path)]
    shown = len(paths)
    if args.list:
        for path, where in sorted(paths)[:args.limit]:
            print(f"{path}   [{where}]")
    else:
        folders = collections.defaultdict(list)
        for path, where in paths:
            folders[path.rsplit("/", 1)[0]].append((path, where))
        for folder, items in sorted(folders.items())[:args.limit]:
            print(f"{len(items):5}  {folder}   e.g. {items[0][0].rsplit('/', 1)[-1]}   [{len({w for _, w in items})} bundle(s)]")
        shown = len(folders)
    print(f"{len(paths)} asset paths match" + _cut(shown, args.limit))


# ---------- export: assets from the download cache, by asset path ----------

def cmd_export(args):
    pattern = re.compile(args.pattern, re.I)
    version = unity_version(args.game)
    root = os.path.join(args.out, "export")
    wanted = {"sprite": ("Sprite",), "texture": ("Texture2D",), "text": ("TextAsset",),
              "all": IMAGE_KINDS + ("TextAsset",)}[args.kind]
    counts, errors = collections.Counter(), []
    for row in read_index(args.index):
        if not any(pattern.search(path) for path in row.get("containers", [])):
            continue
        env = load(os.path.join(args.cache, row["dir"], "__data"), version)
        for path, obj in env.container.items():
            kind = obj.type.name
            if kind not in wanted or not pattern.search(path):
                continue
            relative = path[len("Assets/Resources_moved/"):] if path.startswith("Assets/Resources_moved/") else path
            try:
                data = obj.read()
                if kind == "TextAsset":
                    destination = safe_join(root, relative)
                    os.makedirs(os.path.dirname(destination), exist_ok=True)
                    text = data.m_Script
                    with open(destination, "wb") as f:
                        f.write(text.encode("utf-8", "surrogateescape") if isinstance(text, str) else bytes(text))
                else:
                    # A sprite can come out trimmed to its drawn area; the texture keeps the full canvas.
                    destination = safe_join(root, relative, ".png" if kind == "Sprite" else ".tex.png")
                    os.makedirs(os.path.dirname(destination), exist_ok=True)
                    data.image.save(destination)
                counts[(os.path.dirname(os.path.relpath(destination, root)).replace("\\", "/"), kind)] += 1
            except Exception as error:
                errors.append(f"{path}: {error!r}"[:200])
    for (folder, kind), count in sorted(counts.items()):
        print(f"{count:5}  {kind:10} {folder}")
    print(f"Exported {sum(counts.values())} file(s) to {root}" + (f" · {len(errors)} failed" if errors else ""))
    for line in errors[:10]:
        print("  failed:", line)


# ---------- export-file: sprites/textures of one built-in asset file, by object name ----------

def cmd_export_file(args):
    path = args.file if os.path.exists(args.file) else os.path.join(args.game, args.file)
    if not os.path.exists(path):
        sys.exit(f"No such file: {args.file} (also looked in {args.game})")
    pattern = re.compile(args.pattern, re.I) if args.pattern else None
    wanted = {"sprite": ("Sprite",), "texture": ("Texture2D",), "all": IMAGE_KINDS}[args.kind]
    root = os.path.join(args.out, "builtin", os.path.basename(path))
    count, written = 0, set()
    for obj in load(path, unity_version(args.game)).objects:
        kind = obj.type.name
        if kind not in wanted:
            continue
        name = obj.peek_name()
        if pattern and not pattern.search(name):
            continue
        data = obj.read()
        width, height = image_size(kind, data)
        count += 1
        if args.list:
            print(f"{kind:10} {width}x{height}  {name}")
            continue
        extension = ".png" if kind == "Sprite" else ".tex.png"
        destination = safe_join(root, name + extension)
        if destination in written:  # several objects of one file can share a name
            destination = safe_join(root, f"{name}~{obj.path_id}{extension}")
        os.makedirs(os.path.dirname(destination), exist_ok=True)
        data.image.save(destination)
        written.add(destination)
    print(f"{count} object(s) match" if args.list else f"Exported {count} file(s) to {root}")


# ---------- match: are these candidate images already in the repo? ----------

def cmd_match(args):
    from PIL import Image
    references = load_references(args.ref)
    target = args.candidates
    if os.path.isdir(target):
        files = sorted(path for extension in ("png", "webp", "jpg") for path in
                       glob.glob(os.path.join(target, "**", "*." + extension), recursive=True))
    else:
        files = sorted(glob.glob(target, recursive=True))
    if not files:
        sys.exit(f"No candidate images at {target}")
    new = 0
    for path in files:
        print_ = fingerprint(Image.open(path))
        if print_ is None:
            print(f"blank         {os.path.relpath(path)}")
            continue
        score, name = nearest(print_, references)
        new += score >= SAME_PICTURE
        print(f"{'same' if score < SAME_PICTURE else 'NEW '}  {score:6.2f}  {os.path.relpath(path)}   nearest: {name}")
    print(f"{len(files)} candidate(s) vs {len(references)} reference(s): {new} new. "
          f"Under {SAME_PICTURE:g} is the same picture; still look at borderline ones.")


# ---------- locate: where in the game do images we already have come from? ----------

_LOCATE = {}


def _locate_setup(version, references, smallest, largest):
    _LOCATE.update(version=version, references=references, smallest=smallest, largest=largest)
    warnings.simplefilter("ignore")


def _locate_one(task):
    label, path = task
    hits, compared = [], 0
    try:
        for obj in load(path, _LOCATE["version"]).objects:
            kind = obj.type.name
            if kind not in IMAGE_KINDS:
                continue
            try:
                data = obj.read()
                width, height = image_size(kind, data)
                if not (_LOCATE["smallest"] <= max(width, height) <= _LOCATE["largest"]) or min(width, height) < _LOCATE["smallest"] * 0.6:
                    continue
                print_ = fingerprint(data.image)
                if print_ is None:
                    continue
                compared += 1
                score, name = nearest(print_, _LOCATE["references"])
                if score < SAME_PICTURE:
                    hits.append({"source": label, "type": kind, "name": data.m_Name, "size": f"{width}x{height}",
                                 "matches": name, "distance": round(score, 2)})
            except Exception:
                continue  # textures stored in another bundle cannot be read on their own
    except Exception as error:
        hits.append({"source": label, "error": repr(error)[:120]})
    return compared, hits


def cmd_locate(args):
    references = load_references(args.ref)
    tasks = []
    if args.where in ("builtin", "both"):
        tasks += [(os.path.basename(path), path) for path in builtin_files(args.game)]
    if args.where in ("cache", "both"):
        tasks += [(relative, path) for relative, path, _ in bundles(args.cache)]
    print(f"{len(references)} reference image(s) · {len(tasks)} file(s) to scan · size {args.min}-{args.max}px", flush=True)
    started, compared, hits = time.time(), 0, []
    setup = (unity_version(args.game), references, args.min, args.max)
    with Pool(args.workers, initializer=_locate_setup, initargs=setup, maxtasksperchild=30) as pool:
        for done, (count, found) in enumerate(pool.imap_unordered(_locate_one, tasks, chunksize=2), 1):
            compared += count
            hits += found
            if done % 200 == 0:
                print(f"{done}/{len(tasks)}  {time.time() - started:.0f}s", flush=True)
    os.makedirs(args.out, exist_ok=True)
    report = os.path.join(args.out, "locate.jsonl")
    with open(report, "w", encoding="utf-8") as f:
        for hit in hits:
            f.write(json.dumps(hit, ensure_ascii=False) + "\n")
    by_source = collections.defaultdict(list)
    for hit in hits:
        if "error" not in hit:
            by_source[hit["source"]].append(hit)
    for source, found in sorted(by_source.items(), key=lambda item: -len(item[1])):
        matched = {hit["matches"] for hit in found}
        print(f"{len(found):4} match(es), {len(matched)} of the references  {source}   e.g. {found[0]['type']} {found[0]['name']}")
    print(f"Compared {compared} image(s) in {time.time() - started:.0f}s. Details: {report}")


# ---------- boss-nodes: story dungeon boss nodes, their enemies and icons ----------

def _enemy_names(folder):
    names = {}
    if folder:
        for path in sorted(glob.glob(os.path.join(folder, "Enemies*.json")) + glob.glob(os.path.join(folder, "AbnormalityGuides*.json"))):
            for row in read_json(path).get("dataList", []):
                if row.get("name"):
                    names.setdefault(int(row["id"]), row["name"])
    return names


def _node_icons(game, only):
    """Sprite names DN-<node id> → built-in file that holds them."""
    files = [only if os.path.exists(only) else os.path.join(game, only)] if only else \
        [path for path in builtin_files(game) if os.path.basename(path).startswith("sharedassets")]
    version, icons = unity_version(game), {}
    for path in files:
        for obj in load(path, version).objects:
            if obj.type.name == "Sprite":
                found = re.fullmatch(r"DN-(\d+)", obj.peek_name())
                if found:
                    icons[int(found.group(1))] = os.path.basename(path)
    return icons


def cmd_boss_nodes(args):
    maps = sorted(glob.glob(os.path.join(args.static, "dungeonMap", "*.json")))
    if not maps:
        sys.exit(f"No dungeon maps under {args.static}. First run:\n"
                 '  limbus_extract.py export "StaticData/static-data/(dungeonMap|battle-ab|battle-dungeon)/" --kind text')
    korean, english = _enemy_names(args.loc_ko), _enemy_names(args.loc_en)
    icons = _node_icons(args.game, args.icons)
    battles = {}
    for folder in ("battle-ab", "battle-dungeon"):
        for path in sorted(glob.glob(os.path.join(args.static, folder, "*.json"))):
            data = read_json(path)
            battles[os.path.basename(path)[:-5]] = {int(row["id"]): row for row in data.get("list") or data.get("dataList") or []}

    def describe(unit, count):
        label = str(unit)
        if unit in korean or unit in english:
            label += f" {korean.get(unit, '?')}" + (f" [{english[unit]}]" if unit in english else "")
        return label + (f" x{count}" if count > 1 else "")

    for path in maps:
        nodes = []

        def visit(value):
            if isinstance(value, list):
                for item in value:
                    visit(item)
            elif isinstance(value, dict):
                if re.search("boss", str(value.get("encounter", "")), re.I):
                    nodes.append(value)
                for item in value.values():
                    if isinstance(item, (list, dict)):
                        visit(item)

        visit(read_json(path))
        stem = os.path.basename(path)[:-5]
        suffix = stem[len("dungeonMap"):]
        print(f"{os.path.basename(path)}: {len(nodes)} boss node(s)")
        # Battle ids repeat across files, so prefer the files of the same dungeon.
        same_dungeon = [name for name in battles if suffix and name.endswith(suffix)] or list(battles)
        for node in nodes:
            node_id, encounter = int(node["id"]), int(node.get("encounterId", 0))
            icon = icons.get(node_id)
            print(f"  node {node_id}  icon: {'DN-%d in %s' % (node_id, icon) if icon else 'no DN-%d sprite' % node_id}  battle {encounter}")
            holders = [name for name in same_dungeon if encounter in battles[name]] or \
                [name for name in battles if encounter in battles[name]]
            for name in holders:
                battle = battles[name][encounter]
                for number, wave in enumerate(battle.get("waveList", []), 1):
                    units = collections.Counter()
                    for unit in wave.get("unitList", []):
                        units[int(unit["unitID"])] += int(unit.get("unitCount", 1))
                    print(f"      [{name}] wave {number}: " + " ; ".join(describe(unit, count) for unit, count in units.items()))
    if not korean:
        print("Enemy names: pass --loc-ko (and --loc-en) with a folder of the Limbus-Localization-Files branch.")


# ---------- command line ----------

def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--game", default=GAME, help="LimbusCompany_Data folder of the install (or set LIMBUS_DATA)")
    common.add_argument("--cache", default=CACHE, help="download cache folder (or set LIMBUS_CACHE)")
    common.add_argument("--out", default=OUT, help="output folder (default: .game-extract at the repo root)")
    common.add_argument("--index", help="index file (default: <out>/index.jsonl)")
    common.add_argument("--workers", type=int, default=max(1, min(8, (os.cpu_count() or 2) - 2)))
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("index", parents=[common], help="list every asset path, sprite and texture name in the download cache")

    find = commands.add_parser("find", parents=[common], help="search the index (asset paths by default)")
    find.add_argument("pattern", help="regular expression, case-insensitive")
    find.add_argument("--names", action="store_true", help="search sprite/texture object names instead of asset paths")
    find.add_argument("--list", action="store_true", help="print every matching path instead of a per-folder summary")
    find.add_argument("--limit", type=int, default=200)

    export = commands.add_parser("export", parents=[common], help="export cached assets whose asset path matches")
    export.add_argument("pattern", help="regular expression on the asset path, case-insensitive")
    export.add_argument("--kind", choices=("all", "sprite", "texture", "text"), default="all")

    export_file = commands.add_parser("export-file", parents=[common], help="export sprites/textures of one built-in file by object name")
    export_file.add_argument("file", help="file name inside the game data folder, e.g. sharedassets5.assets, or a path")
    export_file.add_argument("pattern", nargs="?", help="regular expression on the object name (default: everything)")
    export_file.add_argument("--kind", choices=("all", "sprite", "texture"), default="all")
    export_file.add_argument("--list", action="store_true", help="only list names and sizes")

    match = commands.add_parser("match", parents=[common], help="check candidate images against images already in the repo")
    match.add_argument("candidates", help="folder (searched recursively) or glob of candidate images")
    match.add_argument("--ref", default="images/visual-quiz/*.webp", help="glob of existing images, relative to the repo root")

    locate = commands.add_parser("locate", parents=[common], help="find which game files hold images the repo already has")
    locate.add_argument("--ref", required=True, help="glob of existing images, relative to the repo root")
    locate.add_argument("--where", choices=("builtin", "cache", "both"), default="builtin")
    locate.add_argument("--min", type=int, default=120, help="smallest longer side to compare, in pixels")
    locate.add_argument("--max", type=int, default=600, help="largest longer side to compare, in pixels")

    boss = commands.add_parser("boss-nodes", parents=[common], help="story dungeon boss nodes with their enemies and DN-<id> icons")
    boss.add_argument("--static", help="exported static-data folder (default: <out>/export/StaticData/static-data)")
    boss.add_argument("--loc-ko", help="folder of the Korean branch of Limbus-Localization-Files, for enemy names")
    boss.add_argument("--loc-en", help="folder of the English branch, for enemy names")
    boss.add_argument("--icons", help="built-in file to look in for DN-<id> sprites (default: every sharedassets*.assets)")

    args = parser.parse_args()
    if args.command != "find":
        try:
            import PIL  # noqa: F401
            import UnityPy  # noqa: F401
        except ModuleNotFoundError as error:
            sys.exit(f"{error.name} is not installed for this Python. Set up the tool's own environment first: see "
                     'README.md, "로컬 게임 파일 추출".')
    args.index = args.index or os.path.join(args.out, "index.jsonl")
    if args.command == "boss-nodes":
        args.static = args.static or os.path.join(args.out, "export", "StaticData", "static-data")
    {"index": cmd_index, "find": cmd_find, "export": cmd_export, "export-file": cmd_export_file,
     "match": cmd_match, "locate": cmd_locate, "boss-nodes": cmd_boss_nodes}[args.command](args)


if __name__ == "__main__":
    main()
