"""Makes the game's pictures and music much smaller, with no visible or audible loss in play.

Run it once, inside the game folder:
    pip install pillow imageio-ffmpeg
    python optimize.py

File names stay exactly the same, so nothing in the game has to change.
Your original files are copied to a folder next to the game called  originals_backup
(do NOT upload that folder). Running it again starts from those originals.
"""
import io, os, shutil, subprocess, sys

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


def original(name):
    """The untouched copy of a file, made the first time it is seen."""
    os.makedirs(BACKUP, exist_ok=True)
    kept = os.path.join(BACKUP, name)
    if not os.path.exists(kept):
        shutil.copy2(os.path.join(HERE, name), kept)
    return kept


def mb(path):
    return os.path.getsize(path) / 1048576


def picture(name, side):
    source = original(name)
    img = Image.open(source)
    img = img.convert("RGBA" if "A" in img.getbands() or "transparency" in img.info else "RGB")
    img.thumbnail((side, side), Image.LANCZOS)                   # only ever shrinks
    out = io.BytesIO()
    # WebP data under the same .png name: every browser reads the real type from the file itself
    img.save(out, "WEBP", quality=86, method=6)
    data = out.getvalue()
    target = os.path.join(HERE, name)
    if len(data) < os.path.getsize(source):
        with open(target, "wb") as f:
            f.write(data)
    return source, target


def music(name, ffmpeg):
    source = original(name)
    target = os.path.join(HERE, name)
    temp = target + ".tmp.mp3"
    subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", source, "-map", "a:0", "-map_metadata", "-1",
                    "-codec:a", "libmp3lame", "-b:a", "96k", temp], check=True)
    if os.path.getsize(temp) < os.path.getsize(source):
        os.replace(temp, target)
    else:
        os.remove(temp)
        shutil.copy2(source, target)
    return source, target


def main():
    before = after = 0.0

    def report(name, pair):
        nonlocal before, after
        a, b = mb(pair[0]), mb(pair[1])
        before += a
        after += b
        print(f"  {name:28s} {a:6.2f} MB  ->  {b:6.2f} MB")

    there = {f.lower(): f for f in os.listdir(HERE)}
    for name, side in PICTURES.items():
        if name in there:
            report(there[name], picture(there[name], side))

    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print("\nMusic skipped: run  pip install imageio-ffmpeg  and start this again.\n")
    else:
        for base in MUSIC:
            if base + ".mp3" in there:
                report(there[base + ".mp3"], music(there[base + ".mp3"], ffmpeg))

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
