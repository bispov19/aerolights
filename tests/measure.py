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
            # A borda tem uma cor diferente em cada botão; contar pixels "daquela
            # cor" deslocaria o centro. O que vale é a forma: tudo o que difere
            # do fundo em volta, com o peso da cobertura.
            xs, ys = [q[0] for q in best], [q[1] for q in best]
            cx, cy, r = (min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2, (max(xs) - min(xs)) // 2 + 4

            def pixel(x, y):
                o = (y * n + x) * 3
                return raw[o:o + 3]
            bg = pixel(cx, cy - r)
            weight = {}
            for y in range(max(0, cy - r), min(h, cy + r + 1)):
                for x in range(max(0, cx - r), min(n, cx + r + 1)):
                    diff = max(abs(u - v) for u, v in zip(pixel(x, y), bg))
                    if diff > 25:
                        weight[x, y] = min(1, diff / 110)
            total = sum(weight.values())
            out.append((sum((x + .5) * w for (x, _), w in weight.items()) / total,
                        sum((y + .5) * w for (_, y), w in weight.items()) / total,
                        (4 * total / 3.14159) ** .5))
    name = path.split('/')[-1]
    if len(out) < 3:
        print(f'{name}: só {len(out)} botões achados')
        continue
    (ax, ay, ad), (bx, by, bd), (cx, cy, cd) = out
    ok = max(ay, by, cy) - min(ay, by, cy) < 0.25 and abs((bx - ax) - (cx - bx)) < 0.25
    print(f'{name:28} x {ax:.2f} {bx:.2f} {cx:.2f}  y {ay:.2f} {by:.2f} {cy:.2f}  passos {bx - ax:.2f} {cx - bx:.2f}  '
          f'D {ad:.1f} {bd:.1f} {cd:.1f}  {"ALINHADOS" if ok else "DIFERENÇA"}')
