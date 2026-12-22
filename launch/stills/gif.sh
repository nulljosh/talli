#!/bin/sh
# launch/stills/gif.sh <frames from make.mjs only=readme> : writes docs/ios.gif and docs/mac.gif, 1.6 seconds a screen with a short fade.
set -e
for n in ios mac; do
  ffmpeg -v error -y $(for i in 1 2 3 4 5 1; do echo "-loop 1 -t 2 -i $1/$n-$i.png"; done) -filter_complex "[0][1]xfade=duration=0.4:offset=1.6[a];[a][2]xfade=duration=0.4:offset=3.2[b];[b][3]xfade=duration=0.4:offset=4.8[c];[c][4]xfade=duration=0.4:offset=6.4[d];[d][5]xfade=duration=0.4:offset=8,trim=duration=8.4,fps=12,split[x][y];[x]palettegen=stats_mode=full[p];[y][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" "docs/$n.gif"
done
