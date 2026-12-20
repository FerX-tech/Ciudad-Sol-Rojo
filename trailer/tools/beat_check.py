# usage: python3 -I trailer/tools/beat_check.py trailer/audio/trailer_mix.wav trailer/shots.json
# onset check: for each shot boundary find the strongest transient within +-90 ms in the mix
import json, subprocess, numpy as np, sys
wav = sys.argv[1]; shots = json.load(open(sys.argv[2]))
raw = subprocess.run(['ffmpeg','-v','error','-i',wav,'-ac','1','-ar','8000','-f','f32le','-'],capture_output=True).stdout
x = np.frombuffer(raw, dtype=np.float32)
hop = 40  # 5 ms
env = np.sqrt(np.convolve(x*x, np.ones(hop)/hop, 'same'))[::hop]
loge = np.log10(env + 1e-5)
flux = np.maximum(0, np.diff(loge, prepend=loge[0]))
fl = np.convolve(flux, np.ones(3), 'same')
bounds = sorted(set([s['start'] for s in shots['shots']] + [s['end'] for s in shots['shots']]))
bad = 0
for t in bounds:
    i = int(t / 0.005); w = 18
    seg = fl[max(0, i - w): i + w]
    if len(seg) == 0: continue
    k = int(np.argmax(seg)); off = (k - min(i, w)) * 5
    strength = seg[k]
    flag = '' if abs(off) <= 30 or strength < 0.15 else '  <-- check'
    if flag: bad += 1
    print(f'{t:6.2f}s  strongest onset {off:+4d} ms  strength {strength:.2f}{flag}')
print('boundaries', len(bounds), 'flagged', bad)
