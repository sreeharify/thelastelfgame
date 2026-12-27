"""Makes the game's pictures and music much smaller, with no visible or audible loss in play.

Run it once, inside the game folder:
    pip install pillow imageio-ffmpeg
    python optimize.py

File names stay exactly the same, so nothing in the game has to change.
It only ever works on the file that is in the game folder right now, so a new song or
picture you drop in is the one that gets optimized. Files that are already small are left alone.
Before a file is changed, it is copied to a folder next to the game called  originals_backup
(do NOT upload that folder). Older backups there are never overwritten.
"""
import filecmp, io, os, re, shutil, subprocess, sys

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is missing. Run:  pip install pillow imageio-ffmpeg")

HERE = os.path.dirname(os.path.abspath(__file__))
BACKUP = os.path.join(os.path.dirname(HERE), "originals_backup")

COVERS = "switzerland saudiarabia usa russia japan brazil kenya india mongolia australia".split()
PICTURES = {"title.png": 1920}                                   # name -> longest side in pixels
PICTURES.update({f"{i}.png": 1600 for i in range(1, 15)})
PICTURES.update({f"{c}.png": 640 for c in COVERS})
MUSIC = ["titlemenutrack", "basemusic", "tensetrack", "wintrack", "losetrack", "siren", "siptea"]


def find_ffmpeg():
    if shutil.which("ffmpeg"):
        return shutil.which("ffmpeg")
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return None


def keep_copy(name):
    """Copies the file as it is now into the backup folder, without overwriting any earlier copy."""
    os.makedirs(BACKUP, exist_ok=True)
    source = os.path.join(HERE, name)
    stem, ext = os.path.splitext(name)
    n = 1
    while True:
        kept = os.path.join(BACKUP, name if n == 1 else f"{stem}_{n}{ext}")
        if not os.path.exists(kept):
            shutil.copy2(source, kept)
            return
        if filecmp.cmp(source, kept, shallow=False):
            return
        n += 1


def size_mb(path):
    return os.path.getsize(path) / 1048576


def picture(name, side):
    target = os.path.join(HERE, name)
    with open(target, "rb") as f:
        raw = f.read()
    img = Image.open(io.BytesIO(raw))
    if img.format == "WEBP" and max(img.size) <= side:
        return                                                    # already done
    img = img.convert("RGBA" if "A" in img.getbands() or "transparency" in img.info else "RGB")
    img.thumbnail((side, side), Image.LANCZOS)                    # only ever shrinks
    out = io.BytesIO()
    # WebP data under the same .png name: every browser reads the real type from the file itself
    img.save(out, "WEBP", quality=86, method=6)
    data = out.getvalue()
    if len(data) < len(raw):
        keep_copy(name)
        with open(target, "wb") as f:
            f.write(data)


def bitrate(path, ffmpeg):
    info = subprocess.run([ffmpeg, "-hide_banner", "-i", path], capture_output=True, text=True, errors="ignore").stderr
    found = re.search(r"bitrate: (\d+) kb/s", info)
    return int(found.group(1)) if found else 999


def music(name, ffmpeg):
    target = os.path.join(HERE, name)
    if bitrate(target, ffmpeg) <= 112:
        return                                                    # already small: never encode twice
    temp = target + ".tmp.mp3"
    subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", target, "-map", "a:0", "-map_metadata", "-1",
                    "-codec:a", "libmp3lame", "-b:a", "96k", temp], check=True)
    if os.path.getsize(temp) < os.path.getsize(target):
        keep_copy(name)
        os.replace(temp, target)
    else:
        os.remove(temp)


def main():
    before = after = 0.0

    def run(name, work, *args):
        nonlocal before, after
        path = os.path.join(HERE, name)
        a = size_mb(path)
        work(name, *args)
        b = size_mb(path)
        before += a
        after += b
        note = "  (left as it is)" if a == b else ""
        print(f"  {name:28s} {a:6.2f} MB  ->  {b:6.2f} MB{note}")

    there = {f.lower(): f for f in os.listdir(HERE)}
    for name, side in PICTURES.items():
        if name in there:
            run(there[name], picture, side)

    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print("\nMusic skipped: run  pip install imageio-ffmpeg  and start this again.\n")
    else:
        for base in MUSIC:
            if base + ".mp3" in there:
                run(there[base + ".mp3"], music, ffmpeg)

    print(f"\nTOTAL  {before:.1f} MB  ->  {after:.1f} MB")

    used = set(PICTURES) | {m + ".mp3" for m in MUSIC}
    spare = [f for low, f in sorted(there.items())
             if (low.endswith(".png") or low.endswith(".mp3")) and low not in used and not low.startswith("sfx_")]
    if spare:
        print("\nThe game never loads these, so you do not need to upload them:")
        for f in spare:
            print("  " + f)


if __name__ == "__main__":
    main()
