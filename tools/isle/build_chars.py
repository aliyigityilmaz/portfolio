"""
Pack the animated characters and the level pieces for Tiny Isle.

  python tools/isle/build_chars.py <Ultimate Platformer Pack folder> <KayKit Platformer Pack gltf folder> docs/isle

Sources (both CC0):
  Ultimate Platformer Pack by Quaternius  (character, enemies, crates, hazards, ? blocks, pipes)
  KayKit Platformer Pack by Kay Lousberg  (floating platforms, springs, buttons, hoops, flags, gates)

Writes:
  chars.bin  skinned meshes with baked animations (format 'ISK1', see write_skinned)
  level.bin  static pieces in the game's model format ('ISL2', untextured: colours are baked per vertex)

The hero is the pack's hooded character restyled as the student: violet hoodie, jeans, white sneakers,
a dark fringe, round glasses and a backpack, all weighted to the skeleton so they follow every animation.
"""
import json, struct, sys, os, math, base64
import numpy as np
from PIL import Image

QP, KK, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = 24

def load(path):
    g = json.load(open(path))
    u = g['buffers'][0]['uri']
    blob = base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else open(os.path.join(os.path.dirname(path), u), 'rb').read()
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8, 5122: np.int16, 5120: np.int8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        off, size = bv.get('byteOffset', 0) + a.get('byteOffset', 0), np.dtype(dt).itemsize
        st = bv.get('byteStride') or n * size
        raw = np.frombuffer(blob, dtype=np.uint8, count=st * (a['count'] - 1) + n * size, offset=off)
        arr = np.lib.stride_tricks.as_strided(raw, (a['count'], n * size), (st, 1)).copy().view(dt).reshape(a['count'], n).astype(np.float64)
        if a.get('normalized'): arr /= {np.uint16: 65535.0, np.uint8: 255.0, np.int16: 32767.0, np.int8: 127.0}[dt]
        return arr
    return g, acc

def srgb(c): return [min(1.0, max(0.0, x)) ** (1 / 2.2) for x in c[:3]]
def hexc(h): return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]

# ── quaternion / matrix helpers ──
def q2m(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def trs(t, r, s):
    m = np.eye(4); m[:3, :3] = q2m(r) * np.array(s)[None, :]; m[:3, 3] = t; return m
def node_local(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4, 4).T
    return trs(n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1]))
def slerp(a, b, t):
    d = float(np.dot(a, b))
    if d < 0: b, d = -b, -d
    if d > 0.9995: r = a + (b - a) * t
    else:
        th = math.acos(d); r = (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)
    return r / np.linalg.norm(r)

def parents_of(g):
    par = {}
    for i, n in enumerate(g['nodes']):
        for c in n.get('children', []): par[c] = i
    return par

def globals_at(g, par, locals_):
    G = {}
    def get(i):
        if i in G: return G[i]
        m = locals_[i] if i not in par else get(par[i]) @ locals_[i]
        G[i] = m; return m
    for i in range(len(g['nodes'])): get(i)
    return G

def sample_anim(g, acc, anim, t):
    """local matrices of every node at time t"""
    T = {i: list(n.get('translation', [0, 0, 0])) for i, n in enumerate(g['nodes'])}
    Rq = {i: np.array(n.get('rotation', [0, 0, 0, 1]), dtype=float) for i, n in enumerate(g['nodes'])}
    S = {i: list(n.get('scale', [1, 1, 1])) for i, n in enumerate(g['nodes'])}
    for ch in anim['channels']:
        smp = anim['samplers'][ch['sampler']]; tt = acc(smp['input'])[:, 0]; vv = acc(smp['output'])
        k = int(np.searchsorted(tt, t, side='right')) - 1
        if k < 0: v = vv[0]
        elif k >= len(tt) - 1: v = vv[-1]
        else:
            f = (t - tt[k]) / max(tt[k + 1] - tt[k], 1e-6)
            v = slerp(vv[k], vv[k + 1], f) if ch['target']['path'] == 'rotation' else vv[k] * (1 - f) + vv[k + 1] * f
        nd, path = ch['target']['node'], ch['target']['path']
        if path == 'translation': T[nd] = list(v)
        elif path == 'rotation': Rq[nd] = np.array(v)
        elif path == 'scale': S[nd] = list(v)
    return {i: trs(T[i], Rq[i], S[i]) for i in T}

# ── geometry helpers for the glasses and the backpack ──
def tube_ring(center, radius, tube, nrm_axis=2, seg=20, sides=6):
    P, N, I = [], [], []
    for i in range(seg):
        a = i / seg * 2 * math.pi; ca, sa = math.cos(a), math.sin(a)
        for j in range(sides):
            b = j / sides * 2 * math.pi; cb, sb = math.cos(b), math.sin(b)
            d = np.array([ca * cb, sa * cb, sb]); c = np.array([ca, sa, 0.0])
            P.append(np.array(center) + c * radius + d * tube); N.append(d)
    for i in range(seg):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            c, d = ((i + 1) % seg) * sides + j, ((i + 1) % seg) * sides + (j + 1) % sides
            I += [a, c, b, b, c, d]
    return P, N, I

def rod(p0, p1, r, sides=6):
    p0, p1 = np.array(p0, float), np.array(p1, float); ax = p1 - p0; ax /= np.linalg.norm(ax)
    u = np.cross(ax, [0, 1, 0] if abs(ax[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(ax, u)
    P, N, I = [], [], []
    for e, p in enumerate((p0, p1)):
        for j in range(sides):
            b = j / sides * 2 * math.pi; d = u * math.cos(b) + v * math.sin(b)
            P.append(p + d * r); N.append(d)
    for j in range(sides):
        a, b = j, (j + 1) % sides; I += [a, sides + a, b, b, sides + a, sides + b]
    return P, N, I

def blob_box(center, half, e=0.25, seg=14):
    """rounded box (superellipsoid)"""
    P, N, I = [], [], []
    sg = lambda x, p: math.copysign(abs(x) ** p, x)
    for i in range(seg + 1):
        th = -math.pi / 2 + math.pi * i / seg
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            x = sg(math.cos(th), e) * sg(math.cos(ph), e); y = sg(math.sin(th), e); z = sg(math.cos(th), e) * sg(math.sin(ph), e)
            nx = sg(math.cos(th), 2 - e) * sg(math.cos(ph), 2 - e); ny = sg(math.sin(th), 2 - e); nz = sg(math.cos(th), 2 - e) * sg(math.sin(ph), 2 - e)
            n = np.array([nx / half[0], ny / half[1], nz / half[2]]); n /= np.linalg.norm(n) + 1e-9
            P.append(np.array(center) + np.array([x, y, z]) * half); N.append(n)
    for i in range(seg):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg; c, d = a + seg, b + seg
            I += [a, b, c, b, d, c]
    return P, N, I

# ── skinned characters ──
def build_skinned(path, scale, anims, recolor=None, drop_meshes=(), extras=None):
    g, acc = load(path)
    par = parents_of(g); skin = g['skins'][0]; joints = skin['joints']
    ibm = acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    P, N, C, J, W, I = [], [], [], [], [], []
    for ni, n in enumerate(g['nodes']):
        if 'mesh' not in n: continue
        mesh = g['meshes'][n['mesh']]
        if n.get('name') in drop_meshes: continue
        for pr in mesh['primitives']:
            mat = g['materials'][pr['material']]; col = srgb(mat['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1]))
            at = pr['attributes']; pp = acc(at['POSITION']); nn = acc(at['NORMAL'])
            jj = acc(at['JOINTS_0']) if 'JOINTS_0' in at else None; ww = acc(at['WEIGHTS_0']) if 'WEIGHTS_0' in at else None
            base = len(P)
            for k in range(len(pp)):
                c = recolor(mat['name'], pp[k], n.get('name')) if recolor else None
                P.append(pp[k]); N.append(nn[k]); C.append(c or col)
                J.append(jj[k] if jj is not None else [0, 0, 0, 0]); W.append(ww[k] if ww is not None else [1, 0, 0, 0])
            I += [base + int(i) for i in acc(pr['indices'])[:, 0]]
    if extras:
        names = [g['nodes'][j].get('name') for j in joints]
        for (pp, nn, ii, col, jname) in extras(np.array(P)):
            ji = names.index(jname); base = len(P)
            for k in range(len(pp)):
                P.append(pp[k]); N.append(nn[k]); C.append(col); J.append([ji, 0, 0, 0]); W.append([1, 0, 0, 0])
            I += [base + i for i in ii]
    P = np.array(P) * scale; N = np.array(N); W = np.array(W); W /= W.sum(1, keepdims=True)
    out_anims = []
    for want in anims:
        a = next(x for x in g['animations'] if x['name'] == want)
        T = max(float(acc(s['input'])[:, 0].max()) for s in a['samplers'])
        nf = max(2, round(T * FPS) + 1)
        frames = np.zeros((nf, len(joints), 12))
        for f in range(nf):
            G = globals_at(g, par, sample_anim(g, acc, a, T * f / (nf - 1)))
            for k, j in enumerate(joints):
                m = G[j] @ ibm[k]; m[:3, 3] *= scale
                frames[f, k] = m[:3, :4].T.ravel()   # column-major 3x4: 4 columns of 3
        out_anims.append((want, T, frames))
    return dict(P=P, N=N, C=np.array(C), J=np.array(J), W=W, I=I, nj=len(joints), anims=out_anims)

def pad4(b):
    while len(b) % 4: b += b'\0'
def write_skinned(models, path):
    out = bytearray(b'ISK1'); out += struct.pack('<I', len(models))
    for name, m in models:
        nm = name.encode(); out += bytes([len(nm)]) + nm; pad4(out)
        nv, ni = len(m['P']), len(m['I'])
        out += struct.pack('<4I', nv, ni, m['nj'], len(m['anims']))
        out += m['P'].astype('<f4').tobytes()
        nn = np.clip(np.round(m['N'] / (np.linalg.norm(m['N'], axis=1, keepdims=True) + 1e-9) * 127), -127, 127)
        out += np.concatenate([nn, np.zeros((nv, 1))], 1).astype('i1').tobytes()
        out += np.concatenate([np.clip(np.round(m['C'] * 255), 0, 255), np.full((nv, 1), 0)], 1).astype('u1').tobytes()
        out += m['J'].astype('u1').tobytes()
        w = np.round(m['W'] * 255); w[:, 0] += 255 - w.sum(1)
        out += np.clip(w, 0, 255).astype('u1').tobytes()
        isz = 2 if nv < 65536 else 4
        out += bytes([isz, 0, 0, 0]); out += np.array(m['I'], dtype='<u2' if isz == 2 else '<u4').tobytes(); pad4(out)
        for an, T, fr in m['anims']:
            b = an.encode(); out += bytes([len(b)]) + b; pad4(out)
            out += struct.pack('<If', len(fr), T)
            out += np.clip(np.round(fr * 4096), -32767, 32767).astype('<i2').tobytes(); pad4(out)
        print(f'  {name}: {nv} verts, {ni // 3} tris, {m["nj"]} joints, anims {[a[0] for a in m["anims"]]}')
    open(path, 'wb').write(out)
    print(f'{os.path.basename(path)}: {len(out) / 1024:.0f} KB')

VIOLET, VIOLET_L, JEANS, SKIN, HAIR, SHOE = hexc('#7656d6'), hexc('#a893f0'), hexc('#3f5d9c'), hexc('#e8b08a'), hexc('#3a2a22'), hexc('#f2f2f0')
def hero_colour(mat, p, node):
    if mat == 'Main': return JEANS if (node == 'Body' and p[1] < 0.62) else VIOLET
    if mat == 'Main2': return VIOLET_L
    if mat == 'Main_Light':
        if node == 'Body' and p[1] < 0.15: return SHOE
        if node == 'Head' and p[1] > 2.5: return HAIR
        return SKIN
    return None

def hero_extras(P):
    eyes_x, eye_y, eye_z = 0.47, 2.27, 0.86
    out = []
    frame = hexc('#1d1b26')
    for sx in (-1, 1):
        pp, nn, ii = tube_ring([sx * eyes_x, eye_y, eye_z], 0.25, 0.035)
        out.append((pp, nn, ii, frame, 'Head'))
        pp, nn, ii = rod([sx * (eyes_x + 0.25), eye_y + 0.04, eye_z - 0.02], [sx * 0.86, eye_y + 0.08, 0.2], 0.03)
        out.append((pp, nn, ii, frame, 'Head'))
    pp, nn, ii = rod([-eyes_x + 0.24, eye_y + 0.06, eye_z + 0.02], [eyes_x - 0.24, eye_y + 0.06, eye_z + 0.02], 0.03)
    out.append((pp, nn, ii, frame, 'Head'))
    pp, nn, ii = blob_box([0, 1.22, -0.62], [0.42, 0.42, 0.2])
    out.append((pp, nn, ii, hexc('#384057'), 'Torso'))
    pp, nn, ii = blob_box([0, 1.02, -0.8], [0.3, 0.17, 0.08])
    out.append((pp, nn, ii, hexc('#4b5573'), 'Torso'))
    for sx in (-1, 1):
        pp, nn, ii = rod([sx * 0.3, 1.62, -0.45], [sx * 0.34, 1.62, 0.1], 0.05)
        out.append((pp, nn, ii, hexc('#2a3042'), 'Torso'))
    return out

Q = lambda *p: os.path.join(QP, *p)
models = [('hero', build_skinned(Q('Character', 'glTF', 'Character.gltf'), 0.48,
                                 ['Idle', 'Run', 'Walk', 'Jump', 'Jump_Idle', 'Jump_Land', 'Wave', 'HitReact', 'Death'],
                                 recolor=hero_colour, drop_meshes=('Ears',), extras=hero_extras))]
for nm, sc, an in [('Bee', 0.55, ['Flying', 'Death', 'Bite_Front']), ('Crab', 0.55, ['Walk', 'Idle', 'Death', 'Bite_Front']),
                   ('Enemy', 0.6, ['Walk', 'Idle', 'Death', 'Bite_Front']), ('Skull', 0.55, ['Walk', 'Idle', 'Death', 'Bite_Front'])]:
    models.append((nm.lower(), build_skinned(Q('Enemies', 'glTF', nm + '.gltf'), sc, an)))
write_skinned(models, os.path.join(OUT, 'chars.bin'))

# ── static level pieces ──
def build_static(path, scale=1.0, colour=None):
    g, acc = load(path)
    par = parents_of(g); G = globals_at(g, par, {i: node_local(n) for i, n in enumerate(g['nodes'])})
    tex = None
    if g.get('images'):
        tex = np.asarray(Image.open(os.path.join(os.path.dirname(path), g['images'][0]['uri'])).convert('RGB'), dtype=np.float64) / 255
    P, N, C, I = [], [], [], []
    for ni, n in enumerate(g['nodes']):
        if 'mesh' not in n: continue
        M = np.eye(4) if 'skin' in n else G[ni]
        for pr in g['meshes'][n['mesh']]['primitives']:
            mat = g['materials'][pr['material']]; pbr = mat['pbrMetallicRoughness']
            col = srgb(pbr.get('baseColorFactor', [1, 1, 1, 1]))
            at = pr['attributes']; pp = acc(at['POSITION']); nn = acc(at['NORMAL'])
            uv = acc(at['TEXCOORD_0']) if (tex is not None and 'TEXCOORD_0' in at) else None
            base = len(P)
            for k in range(len(pp)):
                p = M @ np.append(pp[k], 1); P.append(p[:3] * scale)
                nv = M[:3, :3] @ nn[k]; N.append(nv / (np.linalg.norm(nv) + 1e-9))
                if uv is not None:
                    h, w = tex.shape[:2]; x = int(min(w - 1, max(0, (uv[k][0] % 1) * w))); y = int(min(h - 1, max(0, (uv[k][1] % 1) * h)))
                    C.append(list(tex[y, x]))
                else: C.append(colour or col)
            I += [base + int(i) for i in acc(pr['indices'])[:, 0]]
    return np.array(P), np.array(N), np.array(C), I

LEVEL = []
def K(name, colour='green', scale=1.0, as_=None):
    LEVEL.append((as_ or name + '_' + colour, build_static(os.path.join(KK, colour, f'{name}.gltf' if colour == 'neutral' else f'{name}_{colour}.gltf'), scale)))
def QL(folder, name, scale=1.0, as_=None, colour=None):
    LEVEL.append((as_ or name.lower(), build_static(Q(folder, 'glTF', name + '.gltf'), scale, colour)))

for c in ('green', 'blue', 'yellow'):
    for p in ('platform_2x2x1', 'platform_4x4x1', 'platform_4x2x1', 'platform_6x2x1'): K(p, c, 0.5)
K('platform_arrow_2x2x1', 'yellow', 0.5, 'dashpad'); K('spring_pad', 'red', 0.5, 'spring'); K('button_base', 'red', 0.5, 'button_red')
K('button_base', 'green', 0.5, 'button_green'); K('hoop', 'yellow', 0.5, 'hoop'); K('flag_A', 'blue', 0.5, 'flag_blue'); K('flag_A', 'yellow', 0.5, 'flag_yellow')
K('barrier_4x1x2', 'red', 0.5, 'gate'); K('signage_arrow_stand', 'yellow', 0.5, 'arrow_sign'); K('strut_vertical', 'neutral', 0.5, 'strut')
K('railing_straight_single', 'green', 0.5, 'railing'); K('platform_slope_4x2x2', 'green', 0.5, 'ramp'); K('heart', 'red', 0.5, 'heart')
QL('Cubes', 'Cube_Question', 0.5, 'qblock'); QL('Cubes', 'Cube_Bricks', 0.5, 'bricks'); QL('Cubes', 'Cube_Crate', 0.55, 'crate')
QL('Level and Mechanics', 'Hazard_Saw', 0.45, 'saw'); QL('Level and Mechanics', 'Hazard_SpikeTrap', 0.5, 'spiketrap')
QL('Level and Mechanics', 'Hazard_Cylinder', 0.5, 'spinner'); QL('Level and Mechanics', 'Goal_Flag', 0.8, 'goal')
QL('Level and Mechanics', 'Pipe_End', 0.55, 'pipe'); QL('Level and Mechanics', 'Bridge_Modular', 0.5, 'bridge')
QL('Level and Mechanics', 'Fence_1', 0.8, 'fence'); QL('Level and Mechanics', 'Bouncer', 0.5, 'bouncer')
QL('Level and Mechanics', 'Chest', 0.45, 'chest')

out = bytearray(b'ISL2'); out += struct.pack('<I', len(LEVEL))
for name, (P, N, C, I) in LEVEL:
    nm = name.encode(); out += bytes([len(nm)]) + nm; pad4(out)
    mn, mx = P.min(0), P.max(0); sc = np.maximum((mx - mn) / 65535, 1e-9)
    out += struct.pack('<9f', 0, 0, 0, *mn, *sc) + struct.pack('<II', len(P), len(I))
    out += np.clip(np.round((P - mn) / sc - 32768), -32768, 32767).astype('<i2').tobytes(); pad4(out)
    nn = np.clip(np.round(N * 127), -127, 127)
    out += np.concatenate([nn, np.zeros((len(P), 1))], 1).astype('i1').tobytes()
    out += np.concatenate([np.clip(np.round(C * 255), 0, 255), np.zeros((len(P), 1))], 1).astype('u1').tobytes()
    isz = 2 if len(P) < 65536 else 4
    out += bytes([isz, 0, 0, 0]); out += np.array(I, dtype='<u2' if isz == 2 else '<u4').tobytes(); pad4(out)
    out += np.zeros(len(P) * 2, dtype='<i2').tobytes(); pad4(out)
    print(f'  {name}: {len(P)} verts, {len(I) // 3} tris, size {np.round(mx - mn, 2)}')
open(os.path.join(OUT, 'level.bin'), 'wb').write(out)
print(f'level.bin: {len(out) / 1024:.0f} KB')
