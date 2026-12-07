"""
Pack the Stylized Nature MegaKit (Quaternius, CC0) for Tiny Isle.

  python tools/isle/build_nature.py <unzipped kit folder> docs/isle

Reads the kit's glTF files and writes:
  nature.bin   meshes in the game's compact format (version 2: with UVs and a texture layer per vertex)
  nature.webp  every base-colour texture as one vertical strip of 512x512 layers (a WebGL2 texture array)

Vertex colours in the kit are grey masks (bark AO, grass root-to-tip gradients). They become a soft
darkening plus the wind-sway weight. Autumn variants of the common trees are baked here too: they swap
in the white leaf card and paint each leaf cluster a warm red, orange or gold.
"""
import json, struct, sys, os, math
import numpy as np
from PIL import Image, ImageFilter

KIT, OUT = sys.argv[1], sys.argv[2]
GLTF = os.path.join(KIT, 'glTF')
LAYER = 512

TREES = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5', 'Pine_1', 'Pine_2', 'Pine_5',
         'TwistedTree_1', 'DeadTree_1']
SMALL = ['Bush_Common', 'Bush_Common_Flowers', 'Fern_1', 'Plant_1', 'Plant_1_Big', 'Plant_7_Big', 'Clover_1', 'Clover_2',
         'Flower_3_Group', 'Flower_4_Group', 'Flower_3_Single', 'Flower_4_Single',
         'Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Grass_Wispy_Tall',
         'Mushroom_Common', 'Mushroom_Laetiporus', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3',
         'Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Round_3', 'Pebble_Round_4', 'Pebble_Square_1', 'Pebble_Square_2', 'Pebble_Square_3',
         'RockPath_Round_Small_1', 'RockPath_Round_Small_2', 'RockPath_Round_Small_3', 'RockPath_Square_Small_1']
AUTUMN = ['CommonTree_2', 'CommonTree_3', 'CommonTree_5', 'Bush_Common']
LEAFY = ('Leaves', 'Leaf_Pine', 'Grass', 'Flowers')  # material name prefixes that move in the wind

layers = []          # texture file names, in layer order
def layer_of(img):
    if img not in layers: layers.append(img)
    return layers.index(img)

def read_gltf(name):
    g = json.load(open(os.path.join(GLTF, name + '.gltf')))
    blob = open(os.path.join(GLTF, g['buffers'][0]['uri']), 'rb').read()
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        arr = np.frombuffer(blob, dtype=dt, count=a['count'] * n, offset=bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], n).astype(np.float64)
        if a.get('normalized'): arr /= {np.uint16: 65535.0, np.uint8: 255.0}[dt]
        return arr
    prims = []
    for p in g['meshes'][0]['primitives']:
        mat = g['materials'][p['material']]
        tex = mat['pbrMetallicRoughness']['baseColorTexture']['index']
        img = g['images'][g['textures'][tex]['source']]['uri']
        at = p['attributes']
        prims.append(dict(mat=mat['name'], img=os.path.splitext(img)[0], P=acc(at['POSITION']), N=acc(at['NORMAL']), UV=acc(at['TEXCOORD_0']),
                          C=acc(at['COLOR_0'])[:, 0] if 'COLOR_0' in at else np.ones(len(acc(at['POSITION']))), I=acc(p['indices']).astype(np.int64).ravel()))
    return prims

def h3(p):
    """cheap stable hash of a position, for per-cluster colour variation"""
    v = math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453
    return v - math.floor(v)

AUTUMN_COLS = [(0.93, 0.33, 0.16), (0.98, 0.55, 0.15), (0.99, 0.72, 0.2), (0.86, 0.2, 0.14)]
def build(name, autumn=False):
    prims = read_gltf(name)
    top = max(p['P'][:, 1].max() for p in prims)
    V, I = [], []
    for p in prims:
        img, leafy = p['img'], p['mat'].startswith(LEAFY)
        if name == 'Bush_Common' and img == 'Leaves_TwistedTree_C': img = 'Leaves_NormalTree_C'  # the kit's bush borrows the red twisted-tree leaves
        if autumn and img == 'Leaves_NormalTree_C': img = 'Leaves_NormalTree'
        L = layer_of(img); base = len(V)
        is_grass = p['mat'] == 'Grass' or name.startswith(('Fern', 'Plant', 'Clover', 'Flower'))
        for k in range(len(p['P'])):
            pos, nor, uv, m = p['P'][k], p['N'][k], p['UV'][k], p['C'][k]
            if is_grass:        # mask is a root-to-tip gradient: shade the root, sway the tip
                col = [0.55 + 0.45 * m] * 3; sway = m
            elif leafy:
                col = [1.0, 1.0, 1.0]; sway = min(1.0, max(0.0, pos[1] / max(top, 0.01)) * 1.2)
            else:               # bark, rock, mushroom: the mask is ambient occlusion
                col = [0.45 + 0.55 * m] * 3; sway = 0.0
            if autumn and img == 'Leaves_NormalTree':
                cell = (math.floor(pos[0] * 0.9), math.floor(pos[1] * 0.9), math.floor(pos[2] * 0.9))
                col = list(AUTUMN_COLS[int(h3(cell) * len(AUTUMN_COLS)) % len(AUTUMN_COLS)])
            V.append((pos, nor, col, sway, uv, L))
        I.extend(int(i) + base for i in p['I'])
    return V, I

models = []
for n in TREES + SMALL:
    models.append((n, *build(n)))
for n in AUTUMN:
    models.append((n + '_Autumn', *build(n, autumn=True)))

# ── meshes ──
out = bytearray(b'ISL2'); out += struct.pack('<I', len(models))
def pad4():
    while len(out) % 4: out.append(0)
total_v = 0
for name, V, I in models:
    P = np.array([v[0] for v in V]); mn, mx = P.min(0), P.max(0); sc = np.maximum(mx - mn, 1e-6) / 65535.0
    nb = name.encode(); out.append(len(nb)); out += nb; pad4()
    out += struct.pack('<3f3f3fII', 0, 0, 0, *mn, *sc, len(V), len(I))
    q = np.round((P - mn) / sc).astype(np.int64) - 32768
    out += q.astype('<i2').tobytes(); pad4()
    for v in V:
        n = v[1]; out += struct.pack('<4b', *[int(max(-127, min(127, round(c * 127)))) for c in n], v[5] + 1)
    for v in V:
        out += struct.pack('<4B', *[int(max(0, min(255, round(c * 255)))) for c in (*v[2], v[3])])
    big = len(V) >= 65536
    out += struct.pack('<B3x', 4 if big else 2)
    out += np.array(I, dtype='<u4' if big else '<u2').tobytes(); pad4()
    uv = np.round(np.array([v[4] for v in V]) * 1024).clip(-32767, 32767).astype('<i2')
    out += uv.tobytes(); pad4()
    total_v += len(V)
    print(f'  {name}: {len(V)} verts, {len(I) // 3} tris')
open(os.path.join(OUT, 'nature.bin'), 'wb').write(out)
print(f'nature.bin: {len(out) / 1024:.0f} KB, {len(models)} models, {total_v} verts')

# ── textures: one strip, colours bled into the transparent parts so mipmaps don't fringe ──
def box(x, r):
    """separable box blur with edge clamping"""
    for ax in (0, 1):
        pad = np.pad(x, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode='edge')
        c = np.cumsum(pad, axis=ax, dtype=np.float64)
        x = ((np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)).astype(np.float32)
    return x
def bleed(im):
    a = np.asarray(im.getchannel('A'), dtype=np.float32) / 255.0
    rgb = np.asarray(im.convert('RGB'), dtype=np.float32)
    acc, w = rgb * a[..., None], a.copy()
    fill = np.zeros_like(rgb); have = np.zeros_like(a)
    for r in (2, 6, 16, 48):
        b = lambda x: box(box(x, r), r)
        ww = b(w); cc = np.stack([b(acc[..., i]) for i in range(3)], -1)
        ok = (ww > 1e-4) & (have == 0)
        fill[ok] = cc[ok] / ww[ok][:, None]; have[ok] = 1
    out_rgb = np.where(a[..., None] > 0.5, rgb, fill)
    return Image.fromarray(np.dstack([out_rgb.clip(0, 255), a * 255]).astype(np.uint8), 'RGBA')
strip = Image.new('RGBA', (LAYER, LAYER * len(layers)))
for k, name in enumerate(layers):
    im = Image.open(os.path.join(KIT, 'Textures', name + '.png')).convert('RGBA').resize((LAYER, LAYER), Image.LANCZOS)
    if im.getchannel('A').getextrema()[0] < 255: im = bleed(im)
    strip.paste(im, (0, k * LAYER))
strip.save(os.path.join(OUT, 'nature.webp'), 'WEBP', quality=86, method=6)
print(f'nature.webp: {os.path.getsize(os.path.join(OUT, "nature.webp")) / 1024:.0f} KB, layers: {layers}')
