"""生成发布版的程序合成配乐；仅使用标准库，不读取采样或外部模型。"""
from pathlib import Path
import base64
import io
import math
import random
import struct
import wave

ROOT = Path(__file__).resolve().parent
RATE = 22050
STEP = 0.5
STEPS = 32
SEED = 91801 if ROOT.name == 'hecheng-maomao' else 91802
rng = random.Random(SEED)
scale = [60, 62, 64, 67, 69, 72, 74, 76]
notes = [scale[rng.randrange(len(scale))] for _ in range(STEPS)]
roots = [48, 45, 41, 43]
samples = []
for i in range(int(RATE * STEP * STEPS)):
    t = i / RATE
    step = min(int(t / STEP), STEPS - 1)
    local = t - step * STEP
    frequency = 440 * 2 ** ((notes[step] - 69) / 12)
    envelope = min(local / 0.015, 1) * math.exp(-local * 8)
    envelope *= min((STEP - local) / 0.025, 1)
    melody = (math.sin(math.tau * frequency * local) + 0.18 * math.sin(math.tau * frequency * 2 * local)) * envelope * 0.23
    bass_t = t % 2
    bass_f = 440 * 2 ** ((roots[(step // 4) % 4] - 69) / 12)
    bass_env = min(bass_t / 0.02, 1) * min((2 - bass_t) / 0.1, 1) * math.exp(-bass_t * 1.6)
    bass = math.sin(math.tau * bass_f * bass_t) * bass_env * 0.10
    value = (melody + bass) * min(t / 0.02, 1) * min((16 - t) / 0.04, 1)
    samples.append(struct.pack('<h', int(max(-1, min(1, value)) * 32767)))
output = io.BytesIO()
with wave.open(output, 'wb') as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(RATE)
    audio.writeframes(b''.join(samples))
encoded = base64.b64encode(output.getvalue()).decode('ascii')
(ROOT / 'bgm-data.js').write_text('// 发布版程序合成配乐；来源见 generate_bgm.py，不含外部采样。\nwindow.BGM_DATA = {track: "' + encoded + '"};\n', encoding='utf-8')
print('已生成 16 秒、22050 Hz、单声道 PCM 配乐。')
