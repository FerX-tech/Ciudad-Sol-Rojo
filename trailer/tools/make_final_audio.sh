#!/bin/bash
# SOL ROJO trailer — final soundtrack (polish pass). Never touches the score render (audio/make_music.mjs).
# audio/trailer_mix.wav  ->  audio/trailer_mix_final.wav
#   * cold-open sting: the first 1.2 s of the drop (43.2-44.4, bar 19: kick, bass, hit) laid at 0.0 under the
#     flash-forward (shots.json coldOpenFlash), -1 dB, 0.2 s fade-out so it cuts to the dawn ambience at 1.2
#   * end card lift: +5 dB from 84.0 (0.6 s ramp) — the end card sat ~10 LU under the drop (-21 vs -11.3 LUFS)
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)/audio"
ffmpeg -hide_banner -loglevel error -y -i "$D/trailer_mix.wav" -filter_complex \
 "[0:a]asplit=2[m][s];\
  [m]volume='if(lt(t,84),1,if(lt(t,84.6),1+0.778*(t-84)/0.6,1.778))':eval=frame[mm];\
  [s]atrim=43.2:44.4,asetpts=PTS-STARTPTS,afade=t=out:st=1.0:d=0.2,volume=-1dB[st];\
  [mm][st]amix=inputs=2:duration=first:normalize=0[out]" \
 -map "[out]" -c:a pcm_s24le -ar 48000 "$D/trailer_mix_final.wav"
echo "wrote $D/trailer_mix_final.wav"
