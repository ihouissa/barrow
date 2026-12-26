"""Measure a Whisper model on this computer: how many words are wrong, and how long it takes.

  python3 measure.py <server url> <language server url> <folder with sets> > result.json

It asks the same two servers in the same way as the API (apps/api/src/services/speech.ts).

A set is a folder of 16 kHz mono .wav files, each with a .txt of what was really said. An empty .txt means nobody spoke.
"""
import json, re, sys, time, unicodedata, urllib.request, uuid, wave
from pathlib import Path


def words(text: str) -> list[str]:
    text = unicodedata.normalize('NFKC', text.lower())
    text = ''.join(c for c in text if not unicodedata.combining(c) and c != 'ـ')           # Arabic vowel marks and stretch
    text = re.sub('[إأآ]', 'ا', text).replace('ى', 'ي').replace('ة', 'ه')                   # spellings that people mix
    return re.sub(r"[^\w\s]", ' ', text.replace("'", '')).split()


def distance(a: list[str], b: list[str]) -> int:
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def ask(url: str, wav: bytes, **more: str) -> dict:
    b = uuid.uuid4().hex
    parts = b''.join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in {'response_format': 'verbose_json', 'language': 'auto', 'temperature': '0.0', **more}.items())
    body = parts + f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + wav + f'\r\n--{b}--\r\n'.encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(url + '/inference', body, {'Content-Type': f'multipart/form-data; boundary={b}'}), timeout=300))


HINT = {'english': 'Site note. The slab is ready, and we need two more props.'}  # the same as in speech.ts
url, names, out = sys.argv[1], sys.argv[2], {}
for folder in sorted(p for p in Path(sys.argv[3]).iterdir() if p.is_dir()):
    wrong = total = 0; took = audio = 0.0; rows = []
    for f in sorted(folder.glob('*.wav')):
        with wave.open(str(f)) as w: seconds = w.getnframes() / w.getframerate()
        said = f.with_suffix('.txt').read_text().strip(); t = time.time()
        wav = f.read_bytes(); which = ask(names, wav, detect_language='true')
        sure = which.get('detected_language') and which.get('detected_language_probability', 0) > 0.6
        language = which['detected_language'] if sure else 'auto'
        r = ask(url, wav, language=language, **({'prompt': HINT[language]} if language in HINT else {})); dt = time.time() - t
        heard = r.get('text', '').strip(); a, b = words(said), words(heard)
        wrong += distance(a, b); total += len(a); took += dt; audio += seconds
        rows.append({'file': f.name, 'seconds': round(seconds, 1), 'took': round(dt, 1), 'language': which.get('detected_language'), 'sure': round(which.get('detected_language_probability', 0), 2), 'said': said, 'heard': heard,
                     'segments': [[round(s.get('no_speech_prob', 0), 2), round(s.get('avg_logprob', 0), 2)] for s in r.get('segments', [])]})
    out[folder.name] = {'clips': len(rows), 'word_errors_percent': round(100 * wrong / total, 1) if total else None, 'invented_words': None if total else wrong, 'seconds_audio': round(audio), 'seconds_taken': round(took), 'rows': rows}
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
