#!/bin/bash
# Апскейл исходников арта нейросетью Real-ESRGAN (realesrgan-x4plus, ×4) — для картинок, у которых исходник мельче итогового размера
# или пришёл пережатой копией. Тяжёлый прогон (видеокарта, ≈1,5 ГБ памяти): запускать ночью через очередь
#   python3 -I ~/work/_queue/heavyq.py run --label "..." --session <имя> -- bash tools/art/upscale-sr.sh <id> [<id> ...]
# Берёт оригинал из art-inbox/.orig/<id>.* (если есть), иначе art-inbox/<id>.*; результат — .art-scratch/sr/out/<id>.png (×4).
# В art-inbox ничего не кладёт: результат сначала сравнивается с исходником глазами, потом подкладывается вручную.
# Программа: ~/work/_tools/realesrgan-20220424/app (github.com/xinntao/Real-ESRGAN, v0.2.5.0, скачана 13.11.2026 с согласия пользователя).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
APP="${ESRGAN_DIR:-$HOME/work/_tools/realesrgan-20220424/app}"
PY=/Library/Frameworks/Python.framework/Versions/3.14/bin/python3
IN="$ROOT/.art-scratch/sr/in"; OUT="$ROOT/.art-scratch/sr/out"
mkdir -p "$IN" "$OUT"
for id in "$@"; do
    src=""
    for d in "$ROOT/art-inbox/.orig" "$ROOT/art-inbox"; do
        for e in png jpg jpeg webp; do [ -z "$src" ] && [ -f "$d/$id.$e" ] && src="$d/$id.$e"; done
    done
    [ -n "$src" ] || { echo "$id: исходника нет"; continue; }
    # формат определяем по содержимому (в art-inbox бывает JPEG под .png) — переводим в настоящий PNG без потерь
    "$PY" -I -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2])" "$src" "$IN/$id.png"
    t0=$(date +%s)
    "$APP/realesrgan-ncnn-vulkan" -i "$IN/$id.png" -o "$OUT/$id.png" -n realesrgan-x4plus -m "$APP/models" -t 192 >/dev/null 2>"$OUT/$id.log" || { echo "$id: ошибка, см. $OUT/$id.log"; continue; }
    echo "$id: $(basename "$src") → out/$id.png за $(( $(date +%s) - t0 )) с"
done
