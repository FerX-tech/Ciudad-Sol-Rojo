# usage: python3 -I trailer/tools/frame_glitch_check.py trailer/frames   (flags one-frame pops, e.g. the road vanishing)
# flag short pops (1-3 frames): the run differs strongly from both neighbours while the neighbours agree with each other
import subprocess, numpy as np, os, sys, glob
root = os.path.abspath(sys.argv[1])
for d in sorted(glob.glob(os.path.join(root, 's*'))):
    fs = sorted(glob.glob(os.path.join(d, 'f*.png')))
    if len(fs) < 3: continue
    # image2 glob input at a fixed rate: exactly one decoded frame per PNG. (The old concat-list input gave every
    # PNG the same timestamp, so the output frame-rate logic silently dropped ~4 of every 5 frames.)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-framerate', '30', '-pattern_type', 'glob', '-i', os.path.join(glob.escape(d), 'f*.png'),
                          '-vf', 'scale=96:54', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    a = np.sqrt(np.frombuffer(raw, np.uint8).reshape(-1, 54, 96, 3).astype(np.float32)) * 16
    if len(a) != len(fs): print(os.path.basename(d), f'WARNING: decoded {len(a)} of {len(fs)} frames')
    # pops of 1..3 frames: the run differs strongly from the frames on both sides, which agree with each other
    # (s03 lost its road for 3 consecutive frames at --every 1, which the old 1-frame test missed)
    seen = set()
    for k in (1, 2, 3):
        for i in range(1, len(a) - k):
            if seen.intersection(range(i, i + k)): continue
            run = a[i:i+k].mean(axis=0)
            dp, dn, dpn = [np.abs(x - y).mean() for x, y in ((run, a[i-1]), (run, a[i+k]), (a[i-1], a[i+k]))]
            if min(dp, dn) > 12 and min(dp, dn) > 1.5 * dpn:
                seen.update(range(i, i + k))
                print(os.path.basename(d), ' '.join(os.path.basename(f) for f in fs[i:i+k]), f'prev {dp:.1f} next {dn:.1f} prev-next {dpn:.1f}')
