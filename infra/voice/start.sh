#!/bin/bash
# Gets the models once, checks them, then starts two servers:
#   8080  writes down the words (the accurate model, slow)
#   8081  only says which language it is (the smallest model, under a second)
# Asking the accurate model for the language as well would double the time, because it would have to listen twice.
set -euo pipefail
WHISPER=https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1
VAD=https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b

# get <address> <file> <sha256>: a file already in /models is used when its checksum is right, so you can also copy it there by hand.
get() {
  if [ -f "/models/$2" ] && echo "$3  /models/$2" | sha256sum -c --quiet 2>/dev/null; then return; fi
  echo "Getting $2 ..."
  curl -fL --retry 5 --retry-delay 5 -C - -sS "$1/$2" -o "/models/$2.part" || { rm -f "/models/$2.part"; echo "Could not get $2. Is there internet? Trying again soon."; sleep 20; exit 1; }
  echo "$3  /models/$2.part" | sha256sum -c --quiet || { rm -f "/models/$2.part"; echo "$2 arrived damaged"; exit 1; }
  mv "/models/$2.part" "/models/$2"
}

case "${VOICE_MODEL:-accurate}" in
  accurate) FILE=ggml-large-v3-turbo-q8_0.bin SUM=317eb69c11673c9de1e1f0d459b253999804ec71ac4c23c17ecf5fbe24e259a1 ;;
  fast)     FILE=ggml-small-q8_0.bin          SUM=49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f ;;
  *) echo "VOICE_MODEL must be accurate or fast"; exit 1 ;;
esac
get "$WHISPER" "$FILE" "$SUM"
get "$WHISPER" ggml-base-q8_0.bin c577b9a86e7e048a0b7eada054f4dd79a56bbfa911fbdacf900ac5b567cbb7d9
get "$VAD" ggml-silero-v6.2.0.bin 2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987

T="${VOICE_THREADS:-4}"
cd /opt/voice
# --vad cuts out everything without a voice first: Whisper invents sentences when it has to listen to silence or a saw.
# -nlp: without it the server listens to everything a second time, only to report how likely each language is.
./whisper-server -m "/models/$FILE" --host 0.0.0.0 --port 8080 -t "$T" -l auto -sns -nlp --vad -vm /models/ggml-silero-v6.2.0.bin &
./whisper-server -m /models/ggml-base-q8_0.bin --host 0.0.0.0 --port 8081 -t "$T" -l auto --vad -vm /models/ggml-silero-v6.2.0.bin &
wait -n   # when one of them stops, stop, and let Docker start us again
exit 1
