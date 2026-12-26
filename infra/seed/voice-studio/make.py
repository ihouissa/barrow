"""Makes the sample voice notes in ../voice. The voices are artificial: nobody is recorded or copied.

English: Kokoro-82M (Apache 2.0) with its built-in voices. Arabic: eSpeak NG. The site noise is made here from random numbers.
  pip install kokoro-onnx soundfile        needs espeak-ng and ffmpeg
  python3 make.py kokoro-v1.0.onnx voices-v1.0.bin
"""
import subprocess, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

OUT = Path(__file__).parent.parent / 'voice'
SAY = {
    'pump': ('am_michael', 1.0, "Pump in the basement is off again. The water is about thirty millimetres at the north wall. I put the spare pump in, and it is running now. Somebody needs to check it before we go home."),
    'delivery': ('bf_emma', 1.0, "The windows for level two came this morning. Twenty four units, all on the racks in the yard. Two frames have scratches on the outside. I told the driver, and he wrote it on the docket."),
    'noise': ('am_adam', 1.08, "Level three, east side. We need ten more props before the pour. The ones on the rack are bent, do not use them."),
    'rail': ('bm_george', 1.0, "The bottom rail on the west stair is loose. Two bolts are missing on level one. I put tape across it."),
    'rail-fixed': ('am_michael', 1.0, "Two new bolts in the west stair rail, tight, and I checked the others on the way up. Tape is off."),
}
# With the vowel marks: without them eSpeak has to guess and mumbles.
ARABIC = 'الدَّرابِزينُ في الطَّابِقِ الثَّاني غَيْرُ ثابِت. يَجِبُ إِصْلاحُهُ اليَوْمَ قَبْلَ صَبِّ الخَرَسانَة.'


def site_noise(n: int, rate: int) -> np.ndarray:
    r = np.random.default_rng(5); t = np.arange(n) / rate
    x = 0.5 * np.sin(2 * np.pi * 47 * t) + 0.3 * np.sin(2 * np.pi * 94 * t) + np.convolve(r.normal(size=n), np.ones(24) / 24, 'same')  # generator
    for at in range(rate // 3, n - rate // 5, int(rate * 0.7)):                                                                       # hammer
        k = r.normal(size=rate // 8) * np.exp(-np.arange(rate // 8) / (rate / 90)); x[at:at + len(k)] += 5 * k
    return x / np.sqrt((x ** 2).mean())


def save(name: str, a: np.ndarray, rate: int):
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, a / max(1, np.abs(a).max() * 1.05), rate)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f.name, '-ac', '1', '-ar', '24000', '-b:a', '64k', '-map_metadata', '-1', '-fflags', '+bitexact', '-write_xing', '0', '-id3v2_version', '0', str(OUT / f'{name}.mp3')], check=True)


kokoro = Kokoro(sys.argv[1], sys.argv[2])
for name, (voice, speed, text) in SAY.items():
    a, rate = kokoro.create(text, voice=voice, speed=speed, lang='en-us' if voice[0] == 'a' else 'en-gb')
    if name == 'noise': a = a + site_noise(len(a), rate) * np.sqrt((a ** 2).mean()) / 10 ** (9 / 20)
    save(name, a, rate)
with tempfile.NamedTemporaryFile(suffix='.wav') as f:
    subprocess.run(['espeak-ng', '-v', 'ar', '-s', '125', '-p', '35', '-w', f.name, ARABIC], check=True)
    save('arabic', *sf.read(f.name))
