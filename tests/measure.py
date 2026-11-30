#!/usr/bin/env python3
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Mede, numa captura de tela, o centro e o diâmetro dos três botões.
#   tests/measure.py ESCALA ORIGEM_X ORIGEM_Y captura.png...
# A origem é o canto da janela, em px lógicos. Precisa do ImageMagick.
import subprocess
import sys

scale, ox, oy = map(float, sys.argv[1:4])
REACH = 260     # px lógicos analisados a partir do canto


def kind(r, g, b):
    if r > 190 and g < 175 and b < 175 and r - g > 70 and r - b > 70:
        return 'vermelho'
    if r > 200 and 140 < g and b < 130 and r - b > 100 and r >= g:
        return 'amarelo'
    if g > 150 and g - r > 45 and g - b > 60:
        return 'verde'
    return None


for path in sys.argv[4:]:
    x0, y0, n = round(ox * scale), round(oy * scale), round(REACH * scale)
    h = round(80 * scale)
    raw = subprocess.run(['magick', path, '-crop', f'{n}x{h}+{x0}+{y0}', '+repage', '-depth', '8', 'rgb:-'],
                         capture_output=True, check=True).stdout
    points = {}
    for i in range(0, len(raw) - 2, 3):
        k = kind(*raw[i:i + 3])
        if k:
            points.setdefault(k, set()).add((i // 3 % n, i // 3 // n))
    out = []
    for name in ('vermelho', 'amarelo', 'verde'):
        # O maior grupo conexo daquela cor (o app pode ter a mesma cor em outro lugar).
        rest, best = set(points.get(name, ())), []
        while rest:
            stack, part = [rest.pop()], []
            while stack:
                x, y = stack.pop()
                part.append((x, y))
                for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if q in rest:
                        rest.remove(q)
                        stack.append(q)
            if len(part) > len(best):
                best = part
        if best:
            xs, ys = [p[0] for p in best], [p[1] for p in best]
            out.append(((min(xs) + max(xs) + 1) / 2, (min(ys) + max(ys) + 1) / 2,
                        max(xs) - min(xs) + 1, max(ys) - min(ys) + 1))
    name = path.split('/')[-1]
    if len(out) < 3:
        print(f'{name}: só {len(out)} botões achados')
        continue
    (ax, ay, aw, ah), (bx, by, *_), (cx, cy, *_) = out
    d = ay == by == cy
    print(f'{name:28} x {ax:.1f} {bx:.1f} {cx:.1f}  y {ay:.1f} {by:.1f} {cy:.1f}  passos {bx - ax:.1f} {cx - bx:.1f}  '
          f'cor {aw}x{ah}  {"ALINHADOS" if d and bx - ax == cx - bx else "DIFERENÇA"}')
