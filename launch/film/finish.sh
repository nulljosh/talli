#!/bin/sh
# sh launch/film/finish.sh <header|search|trailer> <folder of frames> <out>: the video, a still, contact sheets and the numbers.
set -eu
FILM=$1 F=$2 OUT=$3; mkdir -p "$OUT"; V="$OUT/talli-$FILM.mp4"
YUV='scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'
# A whisper of noise keeps the big sky gradients from showing bands once they are 8-bit video. The App Store loops get it in
# colour too, which is what smooths the night sky; the trailer gets the light one, so it stays small enough for a web page.
case $FILM in trailer) LOOK="$YUV,noise=c0s=2:c0f=t" LEVEL='-level 4.1 -refs 4' CRF=19 RATE=10M EVERY=15 GRID=8 STILL=${STILL:-0940};; *) LOOK="format=gbrp,noise=alls=4:allf=t,$YUV,noise=c1s=3:c2s=3:c1f=t:c2f=t" LEVEL='' CRF=15 RATE=50M EVERY=10 GRID=5 STILL=${STILL:-0150};; esac
N=$(ls "$F" | grep -c '\.png$'); LAST=$(ls "$F" | sort | tail -1)
ffmpeg -y -loglevel error -framerate 30 -i "$F/%04d.png" -vf "$LOOK,setsar=1" \
  -c:v libx264 -profile:v high $LEVEL -preset slow -crf $CRF -maxrate $RATE -bufsize $RATE -g 30 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart -an "$V"
ffmpeg -y -loglevel error -i "$F/$STILL.png" -pix_fmt rgb24 "$OUT/talli-$FILM-still.png"
# Sheets are cut from the finished video, not from the frames, so they show what ships.
ffmpeg -y -loglevel error -i "$V" -vf "select='not(mod(n,$EVERY))',scale=380:-2,tile=${GRID}x$(( ((N + EVERY - 1) / EVERY + GRID - 1) / GRID )):padding=4" -frames:v 1 -update 1 "$OUT/$FILM-sheet.png"
ffmpeg -y -loglevel error -i "$F/$LAST" -i "$F/0000.png" -filter_complex "[0]scale=1200:-2[a];[1]scale=1200:-2[b];[a][b]hstack" -frames:v 1 -update 1 "$OUT/$FILM-seam.png"
{
  ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=codec_name,profile,level,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_read_frames,color_space,sample_aspect_ratio,bit_rate:format=duration,size -of default=nw=1 "$V"
  echo "audio_streams=$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$V" | wc -l | tr -d ' ')"
  echo "still=$(ffprobe -v error -show_entries stream=width,height,pix_fmt -of csv=p=0 "$OUT/talli-$FILM-still.png")"
  # The loop: last frame to first, next to an ordinary step inside the film. The trailer does not loop.
  [ "$FILM" = trailer ] || for pair in "$LAST 0000.png" "0000.png 0001.png" "0150.png 0151.png"; do set -- $pair; echo "ssim $1 -> $2 $(ffmpeg -hide_banner -i "$F/$1" -i "$F/$2" -lavfi ssim -f null - 2>&1 | grep -o 'All:[0-9.]*')"; done
} | tee "$OUT/$FILM-numbers.txt"
