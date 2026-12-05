#!/usr/bin/env python3
"""Builds the Triage Agent demo video from storyboard.json.

  python3 build.py            # full video; footage scenes without a file are skipped
  python3 build.py --cards    # only render the cards (quick preview)
  python3 build.py --silent   # voiceless cut, paced for reading: triage-agent-demo-voiceless.mp4

Needs: Google Chrome (cards and captions), macOS `say` (voiceover), ffmpeg with libx264.
Output: triage-agent-demo.mp4 (with voiceover) and triage-agent-demo-silent.mp4, 1920x1080, 30 fps.
"""
import json
import pathlib
import shutil
import subprocess
import sys
import urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
BUILD = HERE / "build"
FOOTAGE = HERE / "footage"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W, H, FPS = 1920, 1080, 30
PAD = 0.6  # seconds of breathing room after each voiceover line
MAX_SPEED = 3.0  # fastest fast-forward for footage
SILENT = "--silent" in sys.argv  # voiceless cut: captions with a second line carry the story
CARD_SECONDS = {"title": 3.5, "problem": 5.5, "byok": 4.5, "outro": 4.5}


def run(*cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    return float(out)


def shoot(fragment, out, transparent=False):
    url = (HERE / "cards.html").as_uri() + "#" + urllib.parse.quote(fragment)
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--window-size={W},{H}",
           "--virtual-time-budget=4000", f"--screenshot={out}", url]
    if transparent:
        cmd.insert(3, "--default-background-color=00000000")
    run(*cmd)


VOICESTUDIO = pathlib.Path.home() / ".local/bin/voicestudio"


def voice(text, out, cfg):
    """Voiceover for one line: VoiceStudio (local app) if configured and running, else macOS `say`."""
    raw = out.with_suffix(".raw.wav")
    vs = cfg.get("voicestudio")
    if vs and VOICESTUDIO.exists():
        cmd = [str(VOICESTUDIO), "speak", "--voice", vs["voice"], "-o", str(raw), "--overwrite"]
        if vs.get("speed"):
            cmd += ["--speed", str(vs["speed"])]
        run(*cmd, text)
    else:
        raw = out.with_suffix(".aiff")
        run("say", "-v", cfg["voice"], "-r", str(cfg["rate"]), "-o", str(raw), text)
    run("ffmpeg", "-y", "-i", str(raw), "-ar", "48000", "-ac", "2", str(out))
    raw.unlink()
    return duration(out)


def scene_video(scene, cfg):
    sid = scene["id"]
    wav = BUILD / f"{sid}.wav"
    if SILENT:
        # No voice: hold each scene long enough to read its caption, and cards for a fixed beat.
        words = len((scene.get("caption", "") + " " + scene.get("sub", "")).split())
        talk = CARD_SECONDS.get(scene.get("card"), 4.0) if scene["kind"] == "card" else max(4.5, 1.5 + words * 0.32)
        run("ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{talk}", str(wav))
    else:
        talk = voice(scene["say"], wav, cfg) + PAD
    out = BUILD / f"{sid}.mp4"
    enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "160k"]

    if scene["kind"] == "card":
        png = BUILD / f"{sid}.png"
        shoot(scene["card"], png)
        length = max(talk, 3.0)
        run("ffmpeg", "-y", "-loop", "1", "-t", f"{length}", "-i", str(png), "-i", str(wav),
            "-filter_complex", f"[0:v]fade=in:0:12,fade=out:st={length - 0.4}:d=0.4[v];[1:a]apad[a]",
            "-map", "[v]", "-map", "[a]", "-t", f"{length}", *enc, str(out))
        return out

    clip = FOOTAGE / scene["file"]
    if not clip.exists():
        print(f"  skip {sid}: no footage at {clip.relative_to(HERE)}")
        return None
    cap = BUILD / f"{sid}-caption.png"
    shoot("caption=" + scene["caption"] + ("|top" if scene.get("captionTop") else "|") + ("|" + scene["sub"] if SILENT and scene.get("sub") else ""),
          cap, transparent=True)
    raw_len = duration(clip)
    # Recordings include page loads, so fast-forward each clip (up to MAX_SPEED) to fit its line.
    speed = min(MAX_SPEED, max(1.0, raw_len / (talk + 0.8)))
    clip_len = raw_len / speed
    length = max(talk, clip_len)
    # Footage is sped up, scaled into 1920x1080, held on its last frame if the voiceover runs
    # longer, and the caption sits on top.
    vf = (f"[0:v]setpts=PTS/{speed},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x3E0F1B,"
          f"fps={FPS},tpad=stop_mode=clone:stop_duration={max(0, length - clip_len) + 0.1}[b];"
          f"[b][1:v]overlay=0:0,fade=in:0:8,fade=out:st={length - 0.3}:d=0.3[v];[2:a]apad[a]")
    run("ffmpeg", "-y", "-i", str(clip), "-i", str(cap), "-i", str(wav), "-filter_complex", vf,
        "-map", "[v]", "-map", "[a]", "-t", f"{length}", *enc, str(out))
    return out


def main():
    cfg = json.loads((HERE / "storyboard.json").read_text())
    BUILD.mkdir(exist_ok=True)
    if "--cards" in sys.argv:
        for s in cfg["scenes"]:
            if s["kind"] == "card":
                shoot(s["card"], BUILD / f"{s['id']}.png")
        print(f"Cards in {BUILD}")
        return

    parts = []
    for s in cfg["scenes"]:
        print(f"scene {s['id']}")
        p = scene_video(s, cfg)
        if p:
            parts.append(p)
    missing = [s["id"] for s in cfg["scenes"] if s["kind"] == "footage" and not s.get("optional")
               and not (FOOTAGE / s["file"]).exists()]

    lst = BUILD / "list.txt"
    lst.write_text("".join(f"file '{p}'\n" for p in parts))
    if SILENT:
        final = HERE / "triage-agent-demo-voiceless.mp4"
        run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-an", "-c:v", "copy", "-movflags", "+faststart", str(final))
    else:
        final = HERE / "triage-agent-demo.mp4"
        run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart", str(final))
    print(f"Built {final.name}: {duration(final):.1f}s from {len(parts)} scenes")
    if missing:
        print(f"Missing footage (record it with record.sh): {', '.join(missing)}")


if __name__ == "__main__":
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is required")
    main()
