"""
Tiny Isle model builder.

Run with Blender 5.x:
  blender -b --factory-startup -P tools/isle/build_models.py -- docs/isle/isle.bin tools/isle/isle-models.blend

Every model is built from overlapping soft shapes, fused with a voxel remesh, smoothed and
decimated, then painted with vertex colours. Nothing ships as a raw cube or cylinder.
The output is a compact binary the game reads directly (int16 positions, int8 normals,
uint8 RGBA colours where alpha is how much the vertex sways in the wind), plus a .blend
so the models can be opened and tweaked by hand.
"""
import bpy, bmesh, math, random, struct, sys, os
from mathutils import Vector, Matrix, noise

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_BIN = argv[0] if argv else 'isle.bin'
OUT_BLEND = argv[1] if len(argv) > 1 else None
random.seed(20261207)
bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
V = Vector
TAU = math.tau

# ─── colour helpers ─────────────────────────────────────────
def hx(h):
    h = h.lstrip('#'); return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)
def mix(a, b, t):
    t = max(0.0, min(1.0, t)); return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def mul(c, k): return tuple(min(1.0, x * k) for x in c)
def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def nz(p, f=1.0, seed=0.0):
    return noise.noise(V((p[0] * f + seed, p[1] * f - seed * 0.7, p[2] * f + seed * 1.3)))
def fbm(p, f=1.0, seed=0.0, oct=3):
    s, a = 0.0, 0.5
    for _ in range(oct): s += a * nz(p, f, seed); f *= 2.03; a *= 0.5
    return s

# ─── primitive *inputs* (always fused and smoothed afterwards) ─
def ell(bm, c, r, rot=None, seg=28, ring=18):
    m = Matrix.Translation(V(c)) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=1.0, matrix=m)
def ico(bm, c, r, sub=3, sc=(1, 1, 1)):
    m = Matrix.Translation(V(c)) @ Matrix.Diagonal((sc[0], sc[1], sc[2], 1.0))
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r, matrix=m)
def tube(bm, pts, radii, seg=14, cap=True):
    """Sweep circles along a polyline; a radius of 0 makes a pointed pole."""
    pts = [V(p) for p in pts]; rings = []; prev = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        n = t.orthogonal().normalized() if prev is None else (prev - t * prev.dot(t)).normalized()
        prev = n; b = t.cross(n); r = radii[i]
        if r <= 1e-6: rings.append([bm.verts.new(p)])
        else: rings.append([bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * r) for a in [TAU * k / seg for k in range(seg)]])
    for r0, r1 in zip(rings, rings[1:]):
        if len(r0) == 1 and len(r1) == 1: continue
        for k in range(seg):
            k1 = (k + 1) % seg
            if len(r0) == 1: bm.faces.new((r0[0], r1[k], r1[k1]))
            elif len(r1) == 1: bm.faces.new((r0[k], r0[k1], r1[0]))
            else: bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
    if cap:
        for ring, end in ((rings[0], 0), (rings[-1], -1)):
            if len(ring) > 1:
                t = (pts[1] - pts[0]) if end == 0 else (pts[-1] - pts[-2])
                tip = bm.verts.new(pts[end] + t.normalized() * (radii[end] * 0.55) * (-1 if end == 0 else 1))
                for k in range(seg): bm.faces.new((ring[k], ring[(k + 1) % seg], tip))
def lathe(bm, prof, base=(0, 0, 0), seg=28, up=(0, 0, 1)):
    base, up = V(base), V(up).normalized()
    tube(bm, [base + up * h for h, r in prof], [r for h, r in prof], seg, cap=True)
def arc(c, r, a0, a1, n, plane='xz', y=0.0):
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        if plane == 'xz': out.append(V((c[0] + math.cos(a) * r, y, c[1] + math.sin(a) * r)))
    return out
def put(bm, part):
    vs = [bm.verts.new(v) for v in part.V]
    for t in part.T:
        try: bm.faces.new([vs[i] for i in t])
        except ValueError: pass
def rbox(bm, c, s):
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(V(c)) @ Matrix.Diagonal((s[0], s[1], s[2], 1.0)))

# ─── turning inputs into soft finished parts ─────────────────
class Part:
    def __init__(s): s.V, s.N, s.C, s.T = [], [], [], []
    def add(s, o):
        b = len(s.V); s.V += o.V; s.N += o.N; s.C += o.C; s.T += [(a + b, c + b, d + b) for a, c, d in o.T]; return s
    def paint(s, fn):
        s.C = []
        for p, n in zip(s.V, s.N):
            c = fn(p, n); s.C.append(tuple(c) if len(c) == 4 else (c[0], c[1], c[2], 0.0))
        return s
    def xform(s, m):
        r = m.to_3x3(); s.V = [m @ v for v in s.V]; s.N = [(r @ n).normalized() for n in s.N]; return s

def solid(build, voxel=None, smooth=0, subsurf=0, bevel=None, tris=None, disp=None, sharp=False):
    bm = bmesh.new(); build(bm)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('tmp', me); SCENE.collection.objects.link(ob)
    if bevel:
        m = ob.modifiers.new('bv', 'BEVEL'); m.width = bevel[0]; m.segments = bevel[1]; m.limit_method = 'ANGLE'
    if voxel:
        m = ob.modifiers.new('rm', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    if subsurf:
        m = ob.modifiers.new('ss', 'SUBSURF'); m.levels = subsurf; m.render_levels = subsurf
    if smooth:
        m = ob.modifiers.new('sm', 'SMOOTH'); m.factor = 0.5; m.iterations = smooth
    dg = bpy.context.evaluated_depsgraph_get()
    if tris:
        n = sum(len(p.vertices) - 2 for p in ob.evaluated_get(dg).data.polygons)
        if n > tris:
            m = ob.modifiers.new('dc', 'DECIMATE'); m.ratio = tris / n
            dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me2)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    if sharp:   # crisp edges: split where faces meet at more than `sharp` degrees
        bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp)])
        bm.normal_update()
    if disp:
        moves = [(v, v.normal.copy() * disp(v.co)) for v in bm.verts]
        for v, d in moves: v.co += d
        bm.normal_update()
    p = Part(); idx = {}
    for i, v in enumerate(bm.verts): idx[v] = i; p.V.append(v.co.copy()); p.N.append(v.normal.copy()); p.C.append((1, 1, 1, 0))
    for f in bm.faces: p.T.append(tuple(idx[v] for v in f.verts))
    bm.free(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); bpy.data.meshes.remove(me2)
    return p

MODELS = []  # (name, Part, pivot)
def model(name, parts, pivot=(0, 0, 0)):
    out = Part()
    for p in (parts if isinstance(parts, (list, tuple)) else [parts]): out.add(p)
    MODELS.append((name, out, V(pivot)))
    print(f'  {name}: {len(out.V)} verts, {len(out.T)} tris')

# ════════════════════════════════════════════════════════════
# THE HERO: a software student with glasses, a hoodie and a backpack
# Blender space: Z up, the character faces -Y.
# ════════════════════════════════════════════════════════════
SKIN, SKIN_D = hx('#e8b08a'), hx('#cf9a78')
HAIR, HAIR_HI = hx('#2e2019'), hx('#5a3f2e')
HOOD, HOOD_D, HOOD_HI = hx('#7465e8'), hx('#4f43b8'), hx('#9d92ff')
JEANS, JEANS_D = hx('#3e5f93'), hx('#2b4470')
SHOE, SOLE = hx('#f7f5f0'), hx('#8c93a6')
PACK, PACK_D = hx('#2f3d4f'), hx('#223040')
INK = hx('#1d1a22')

def skin_paint(p, n):
    c = SKIN
    # a hint of stubble along the jaw and chin
    if p.y < 0.02 and p.z < 1.37:
        beard = sstep(1.37, 1.28, p.z) * sstep(0.02, -0.12, p.y) * (0.75 + 0.25 * nz(p, 60))
        c = mix(c, hx('#b98b72'), beard * 0.55)
    if p.y < -0.18 and 1.36 < p.z < 1.43 and abs(p.x) > 0.11:  # warm cheeks
        c = mix(c, hx('#f2a38f'), 0.35)
    return c

head_skin = solid(lambda bm: (
    ell(bm, (0, 0, 1.46), (0.27, 0.26, 0.3)),
    ell(bm, (0, -0.05, 1.33), (0.205, 0.2, 0.17)),
    ell(bm, (0.265, 0.03, 1.44), (0.05, 0.04, 0.08)), ell(bm, (-0.265, 0.03, 1.44), (0.05, 0.04, 0.08)),
    ell(bm, (0, -0.255, 1.405), (0.045, 0.06, 0.055)),
    tube(bm, [(0, 0, 1.08), (0, 0, 1.3)], [0.085, 0.09])), voxel=0.012, smooth=4, tris=2600).paint(skin_paint)

def hair_build(bm):
    ell(bm, (0, 0.06, 1.6), (0.285, 0.29, 0.21))
    ell(bm, (0, -0.075, 1.705), (0.205, 0.155, 0.085), Matrix.Rotation(-0.25, 4, 'X'))  # the swept-up front
    ell(bm, (0, 0.13, 1.45), (0.245, 0.17, 0.17))                                        # back of the head
    for sx in (-1, 1): ell(bm, (sx * 0.245, 0.04, 1.515), (0.05, 0.16, 0.1))             # short sides
hair = solid(hair_build, voxel=0.012, smooth=4, tris=2400, disp=lambda c: (0.009 * nz(V((c.x * 2.2, c.y * 0.6, c.z)), 22) + 0.004 * nz(c, 60, 3)) * sstep(1.58, 1.66, c.z + 0.2 * max(0.0, c.y)))
hair.paint(lambda p, n: mix(HAIR, HAIR_HI, max(0.0, n.z) * 0.35 + 0.25 * max(0.0, nz(p, 30, 5))))

def face_build(bm):
    for sx in (-1, 1):
        ell(bm, (sx * 0.097, -0.236, 1.44), (0.034, 0.02, 0.045), seg=16, ring=10)          # eyes
        tube(bm, [(sx * 0.055, -0.262, 1.505), (sx * 0.1, -0.262, 1.515), (sx * 0.145, -0.248, 1.505)], [0.014, 0.017, 0.011], seg=8)  # brows
    tube(bm, [(-0.07, -0.226, 1.335), (-0.035, -0.244, 1.322), (0, -0.248, 1.318), (0.035, -0.244, 1.322), (0.07, -0.226, 1.335)], [0.006, 0.01, 0.011, 0.01, 0.006], seg=8)
face = solid(face_build, subsurf=1).paint(lambda p, n: hx('#7c3a3a') if p.z < 1.36 else INK)
glints = solid(lambda bm: [ell(bm, (sx * 0.097 + 0.012, -0.252, 1.455), (0.011, 0.006, 0.012), seg=10, ring=6) for sx in (-1, 1)]).paint(lambda p, n: (1, 1, 1))

def glasses_build(bm):
    for sx in (-1, 1):
        c = V((sx * 0.1, -0.285, 1.445))
        pts = [c + V((math.cos(a) * 0.072, 0, math.sin(a) * 0.064)) for a in [TAU * k / 28 for k in range(29)]]
        tube(bm, pts, [0.0085] * 29, seg=8, cap=False)
        tube(bm, [(sx * 0.172, -0.282, 1.455), (sx * 0.255, -0.2, 1.465), (sx * 0.282, -0.05, 1.46), (sx * 0.28, 0.03, 1.43)], [0.008] * 4, seg=6)
    tube(bm, [(-0.03, -0.29, 1.455), (0, -0.312, 1.47), (0.03, -0.29, 1.455)], [0.008] * 3, seg=6)
glasses = solid(glasses_build).paint(lambda p, n: hx('#151319'))
model('hero_head', [head_skin, hair, face, glints, glasses], pivot=(0, 0, 1.16))

def torso_build(bm):
    ell(bm, (0, 0, 0.93), (0.3, 0.215, 0.29))
    ell(bm, (0, 0.0, 0.72), (0.275, 0.2, 0.17))
    ell(bm, (0, 0.06, 1.15), (0.2, 0.14, 0.085))       # the hood bunched at the neck
    for sx in (-1, 1): ell(bm, (sx * 0.27, 0, 1.04), (0.1, 0.11, 0.09))
def torso_paint(p, n):
    c = mix(HOOD, HOOD_HI, max(0.0, n.z) * 0.3)
    if p.z < 0.64: c = HOOD_D                           # ribbed hem
    if p.y < -0.12 and 0.65 < p.z < 0.82 and abs(p.x) < 0.17: c = mul(HOOD, 0.86)  # kangaroo pocket
    if p.y > 0.05 and p.z > 1.08: c = mul(HOOD, 0.8)    # inside of the hood
    return c
torso = solid(torso_build, voxel=0.016, smooth=3, tris=2200).paint(torso_paint)
strings = solid(lambda bm: [tube(bm, [(sx * 0.05, -0.17, 1.13), (sx * 0.055, -0.215, 1.03), (sx * 0.06, -0.215, 0.95)], [0.011, 0.01, 0.012], seg=8) for sx in (-1, 1)], subsurf=1).paint(lambda p, n: hx('#f4f1ff'))
def pack_build(bm):
    rbox(bm, (0, 0.27, 0.9), (0.42, 0.17, 0.48))
    rbox(bm, (0, 0.355, 0.84), (0.3, 0.06, 0.22))       # front pocket
pack = solid(pack_build, bevel=(0.07, 4), subsurf=1, tris=1800).paint(lambda p, n: mix(PACK, PACK_D, 0.6) if p.y > 0.33 and p.z < 0.95 else (hx('#ffcf5a') if p.y > 0.36 and abs(p.x - 0.09) < 0.04 and abs(p.z - 1.03) < 0.04 else PACK))
straps = solid(lambda bm: [tube(bm, [(sx * 0.14, 0.2, 1.12), (sx * 0.16, 0.05, 1.2), (sx * 0.18, -0.13, 1.1), (sx * 0.19, -0.2, 0.92), (sx * 0.18, -0.17, 0.74), (sx * 0.16, 0.18, 0.7)], [0.026] * 6, seg=8, cap=False) for sx in (-1, 1)], subsurf=1).paint(lambda p, n: PACK_D)
neck = solid(lambda bm: tube(bm, [(0, 0, 1.06), (0, 0, 1.2)], [0.08, 0.08], seg=16), subsurf=1).paint(lambda p, n: SKIN_D)
model('hero_torso', [torso, strings, pack, straps, neck], pivot=(0, 0, 0.62))

for side, sx in (('l', -1), ('r', 1)):
    def arm_build(bm, sx=sx):
        tube(bm, [(sx * 0.31, 0, 1.05), (sx * 0.35, 0, 0.9), (sx * 0.375, -0.01, 0.74)], [0.088, 0.08, 0.074], seg=16)
        tube(bm, [(sx * 0.376, -0.01, 0.75), (sx * 0.378, -0.01, 0.7)], [0.08, 0.075], seg=16)      # cuff
    sleeve = solid(arm_build, voxel=0.014, smooth=2, tris=900).paint(lambda p, n: HOOD_D if p.z < 0.755 else mix(HOOD, HOOD_HI, max(0.0, n.z) * 0.3))
    hand = solid(lambda bm, sx=sx: (ell(bm, (sx * 0.382, -0.012, 0.645), (0.062, 0.055, 0.075)),
                                   ell(bm, (sx * 0.35, -0.05, 0.665), (0.024, 0.022, 0.04))), voxel=0.01, smooth=2, tris=500).paint(lambda p, n: SKIN)
    model('hero_arm_' + side, [sleeve, hand], pivot=(sx * 0.31, 0, 1.03))
    def leg_build(bm, sx=sx):
        tube(bm, [(sx * 0.12, 0, 0.66), (sx * 0.125, -0.005, 0.38), (sx * 0.13, 0, 0.13)], [0.11, 0.098, 0.092], seg=16)
    jeans = solid(leg_build, voxel=0.014, smooth=2, tris=800).paint(lambda p, n: JEANS_D if p.z < 0.17 else mix(JEANS, mul(JEANS, 1.15), 0.5 + 0.5 * nz(p, 12)))
    def shoe_build(bm, sx=sx):
        ell(bm, (sx * 0.13, -0.045, 0.075), (0.095, 0.165, 0.075))
        ell(bm, (sx * 0.13, 0.02, 0.11), (0.085, 0.1, 0.07))
    shoe = solid(shoe_build, voxel=0.011, smooth=3, tris=700)
    shoe.paint(lambda p, n: SOLE if p.z < 0.03 else (hx('#7465e8') if abs(p.x - sx * 0.13) > 0.07 and 0.05 < p.z < 0.09 else SHOE))
    model('hero_leg_' + side, [jeans, shoe], pivot=(sx * 0.12, 0, 0.62))

# ════════════════════════════════════════════════════════════
# CREATURES & PICKUPS
# ════════════════════════════════════════════════════════════
for k, col in enumerate(['#5ee6b5', '#ff7ad9', '#6fc9ff']):
    base = hx(col)
    body = solid(lambda bm: (ell(bm, (0, 0, 0.42), (0.56, 0.54, 0.44)), ell(bm, (0, 0, 0.18), (0.62, 0.6, 0.19)),
                             ell(bm, (0.05, 0.02, 0.86), (0.1, 0.1, 0.12))), voxel=0.025, smooth=4, tris=1600)
    def sl_paint(p, n, base=base):
        c = mix(mul(base, 0.72), mul(base, 1.12), sstep(0.05, 0.75, p.z))
        spec = sstep(0.75, 0.95, n.dot(V((-0.45, -0.5, 0.74)).normalized()))
        return mix(c, (1, 1, 1), spec * 0.85)
    body.paint(sl_paint)
    eyes = solid(lambda bm: [ell(bm, (sx * 0.17, -0.48, 0.5), (0.06, 0.04, 0.09), seg=14, ring=10) for sx in (-1, 1)]).paint(lambda p, n: INK)
    gl_ = solid(lambda bm: [ell(bm, (sx * 0.17 + 0.02, -0.515, 0.535), (0.02, 0.01, 0.025), seg=8, ring=6) for sx in (-1, 1)]).paint(lambda p, n: (1, 1, 1))
    mouth = solid(lambda bm: tube(bm, [(-0.06, -0.505, 0.36), (0, -0.53, 0.335), (0.06, -0.505, 0.36)], [0.012, 0.016, 0.012], seg=8), subsurf=1).paint(lambda p, n: mul(base, 0.4))
    model(f'slime_{k}', [body, eyes, gl_, mouth])

coin = solid(lambda bm: lathe(bm, [(-0.07, 0), (-0.075, 0.3), (-0.06, 0.4), (0, 0.44), (0.06, 0.4), (0.075, 0.3), (0.07, 0)], seg=32, up=(0, 1, 0)), subsurf=1, tris=1400)
coin_ring = solid(lambda bm: [tube(bm, [V((math.cos(a) * 0.31, y, math.sin(a) * 0.31)) for a in [TAU * k / 32 for k in range(33)]], [0.028] * 33, seg=8, cap=False) for y in (-0.068, 0.068)])
coin_mark = solid(lambda bm: (ell(bm, (0, -0.075, 0), (0.06, 0.02, 0.17), seg=14, ring=10), ell(bm, (0, 0.075, 0), (0.06, 0.02, 0.17), seg=14, ring=10)))
model('coin', [p.paint(lambda p, n: mix(hx('#ffb81c'), hx('#fff0a0'), max(0.0, n.z) * 0.6 + 0.2 * abs(n.y))) for p in (coin, coin_ring, coin_mark)])

def gem(bm):
    top, bot = bm.verts.new((0, 0, 1.0)), bm.verts.new((0, 0, -1.0))
    ring = [bm.verts.new((math.cos(a) * 0.52, math.sin(a) * 0.52, 0.12 * (1 if k % 2 else -1))) for k, a in enumerate([TAU * k / 6 for k in range(6)])]
    for k in range(6):
        bm.faces.new((top, ring[k], ring[(k + 1) % 6])); bm.faces.new((bot, ring[(k + 1) % 6], ring[k]))
shard = solid(gem, bevel=(0.09, 4)).paint(lambda p, n: mix(hx('#ff9d12'), hx('#fff3a8'), 0.5 + 0.5 * n.z * 0.6 + 0.3 * nz(p, 4)))
halo = solid(lambda bm: tube(bm, [V((math.cos(a) * 0.75, math.sin(a) * 0.75, 0)) for a in [TAU * k / 40 for k in range(41)]], [0.035] * 41, seg=8, cap=False)).paint(lambda p, n: hx('#ffe27a'))
model('shard', [shard, halo])
model('ball', solid(lambda bm: ico(bm, (0, 0, 0), 0.5, 2), subsurf=0).paint(lambda p, n: (1, 1, 1)))

# ════════════════════════════════════════════════════════════
# NATURE
# ════════════════════════════════════════════════════════════
LEAF_D, LEAF, LEAF_HI = hx('#2c6a2c'), hx('#4f9a3a'), hx('#a9d65a')
BARK, BARK_D = hx('#7a5638'), hx('#4f3826')

def canopy_paint(sun_k=1.0, tint=None):
    def f(p, n):
        light = 0.5 + 0.5 * n.dot(V((-0.55, 0.3, 0.78)).normalized())
        c = mix(LEAF_D, LEAF, sstep(0.0, 0.6, light))
        c = mix(c, LEAF_HI, sstep(0.62, 1.0, light) * sun_k)
        c = mix(c, mul(c, 0.82), max(0.0, nz(p, 1.6, 9)) * 0.8)
        if tint: c = mix(c, tint[0], tint[1] * sstep(0.2, 0.9, light))
        return (*c, min(1.0, 0.25 + max(0.0, p.z - 1.5) * 0.18))
    return f
def trunk(bm, h, lean, roots=3, r0=0.28, branches=2, rs=0.0):
    pts = [V((math.sin(t * 2.2 + rs) * lean * t, math.cos(t * 1.7 + rs) * lean * 0.6 * t, t * h)) for t in [k / 6 for k in range(7)]]
    tube(bm, pts, [r0 * (1.0 - 0.55 * (k / 6)) for k in range(7)], seg=12)
    for k in range(roots):
        a = TAU * k / roots + rs
        tube(bm, [(0, 0, 0.5), (math.cos(a) * 0.35, math.sin(a) * 0.35, 0.08), (math.cos(a) * 0.62, math.sin(a) * 0.62, -0.12)], [0.16, 0.12, 0.05], seg=10)
    for k in range(branches):
        a = TAU * k / branches + rs + 0.6; s = pts[4]
        tube(bm, [s, s + V((math.cos(a) * 0.6, math.sin(a) * 0.6, 0.55)), s + V((math.cos(a) * 1.05, math.sin(a) * 1.05, 1.0))], [0.13, 0.09, 0.05], seg=8)
    return pts[-1]
def bark_paint(p, n): return (*mix(BARK_D, BARK, 0.45 + 0.4 * nz(p, 5) + 0.3 * max(0.0, n.z)), 0.0)

for k, (h, spread, blobs, blossom) in enumerate([(2.1, 2.35, 9, False), (1.7, 2.7, 11, False), (1.9, 2.1, 8, True)]):
    rs = k * 1.7
    tk = solid(lambda bm: trunk(bm, h + 0.5, 0.3, r0=0.36, rs=rs), voxel=0.07, smooth=2, tris=420).paint(bark_paint)
    def can(bm):
        random.seed(100 + k)
        top = V((math.sin(2.2 + rs) * 0.35, math.cos(1.7 + rs) * 0.21, h + 0.5))
        ell(bm, top + V((0, 0, 1.0)), (spread, spread, spread * 0.78))
        for i in range(blobs):
            a = TAU * i / blobs + random.uniform(-0.3, 0.3); r = spread * random.uniform(0.55, 0.85)
            ell(bm, top + V((math.cos(a) * r, math.sin(a) * r, random.uniform(0.1, 1.5))), [spread * random.uniform(0.5, 0.7)] * 2 + [spread * random.uniform(0.42, 0.55)], seg=18, ring=12)
    cn = solid(can, voxel=0.12, smooth=3, tris=1050, disp=lambda c: 0.16 * fbm(c, 1.3, 2) + 0.05 * nz(c, 4.5))
    cn.paint(canopy_paint(tint=(hx('#ffb8d8'), 0.85) if blossom else None))
    model(f'tree_{k}', [tk, cn])

for k, (h, tiers) in enumerate([(5.2, 4), (4.2, 3)]):
    tk = solid(lambda bm: tube(bm, [(0, 0, -0.2), (0, 0, h * 0.6)], [0.26, 0.16], seg=8)).paint(bark_paint)
    def pine_build(bm):
        for i in range(tiers):
            z0 = 0.9 + i * (h - 1.2) / tiers; r = 1.55 * (1 - i / (tiers + 0.6)); hh = (h - 1.2) / tiers * 1.55
            lathe(bm, [(0, 0), (-0.12, r * 0.9), (0.05, r * 1.02), (hh * 0.5, r * 0.55), (hh * 0.85, r * 0.2), (hh * 0.95, 0.0)], base=(0, 0, z0), seg=18)
    pn = solid(pine_build, voxel=0.08, smooth=5, tris=900, disp=lambda c: 0.09 * nz(c, 3.0, 7))
    pn.paint(lambda p, n: (*mix(mix(hx('#1f5a3a'), hx('#2f7d4e'), 0.5 + 0.5 * n.z), hx('#6fae5a'), sstep(0.5, 0.95, n.dot(V((-0.55, 0.3, 0.78)).normalized())) * 0.7), min(1.0, max(0.0, p.z - 1.0) * 0.12)))
    model(f'pine_{k}', [tk, pn])

def palm_build_trunk(bm):
    pts = [V((t * t * 1.1, 0, t * 4.4)) for t in [k / 8 for k in range(9)]]
    tube(bm, pts, [0.24 - 0.09 * k / 8 for k in range(9)], seg=12)
palm_trunk = solid(palm_build_trunk, subsurf=1).paint(lambda p, n: (*mix(hx('#8a6a45'), hx('#c9a477'), 0.5 + 0.5 * math.sin(p.z * 9)), 0.0))
def frond(bm, a, droop, length=2.6):
    top = V((1.1, 0, 4.45)); d = V((math.cos(a), math.sin(a), 0)); side = V((-math.sin(a), math.cos(a), 0))
    rows = []
    for i in range(9):
        t = i / 8; w = math.sin(t * math.pi) * 0.42 + 0.04
        c = top + d * (t * length) + V((0, 0, 0.45 * t - droop * t * t * 1.6))
        rows.append([bm.verts.new(c - side * w + V((0, 0, -0.06 * w))), bm.verts.new(c + V((0, 0, 0.03))), bm.verts.new(c + side * w + V((0, 0, -0.06 * w)))])
    for r0, r1 in zip(rows, rows[1:]):
        bm.faces.new((r0[0], r0[1], r1[1], r1[0])); bm.faces.new((r0[1], r0[2], r1[2], r1[1]))
def palm_leaves(bm):
    for k in range(7): frond(bm, TAU * k / 7 + 0.2, 0.9 + 0.25 * (k % 2))
leaves = solid(palm_leaves, subsurf=1).paint(lambda p, n: (*mix(hx('#3f8f3c'), hx('#9ccf55'), sstep(4.0, 4.9, p.z)), min(1.0, V((p.x - 1.1, p.y, 0)).length * 0.45)))
nuts = solid(lambda bm: [ell(bm, (1.1 + math.cos(a) * 0.16, math.sin(a) * 0.16, 4.3), (0.13, 0.13, 0.14), seg=12, ring=8) for a in (0, 2.1, 4.2)]).paint(lambda p, n: hx('#6b4a2b'))
model('palm', [palm_trunk, leaves, nuts])

for k in range(2):
    def bush(bm, k=k):
        random.seed(300 + k)
        for i in range(5 + k * 2):
            a = random.uniform(0, TAU); r = random.uniform(0, 0.55)
            ell(bm, (math.cos(a) * r, math.sin(a) * r, random.uniform(0.25, 0.55)), [random.uniform(0.38, 0.55)] * 2 + [random.uniform(0.3, 0.45)], seg=16, ring=10)
    b = solid(bush, voxel=0.06, smooth=3, tris=450, disp=lambda c: 0.06 * nz(c, 4, 3)).paint(lambda p, n: (*canopy_paint()(p, n)[:3], 0.35))
    parts = [b]
    if k == 1:
        berries = solid(lambda bm: [ell(bm, b.V[i] + b.N[i] * 0.02, (0.05, 0.05, 0.05), seg=8, ring=6) for i in range(0, len(b.V), max(1, len(b.V) // 14)) if b.N[i].z > 0.1]).paint(lambda p, n: hx('#ff6f91'))
        parts.append(berries)
    model(f'bush_{k}', parts)

ROCK, ROCK_D, MOSS = hx('#a39d92'), hx('#6f6d70'), hx('#6c9a43')
def rock_paint(p, n):
    c = mix(ROCK_D, ROCK, 0.55 + 0.45 * n.z + 0.25 * nz(p, 2.5, 4))
    return mix(c, MOSS, sstep(0.55, 0.85, n.z + 0.25 * nz(p, 3, 8)) * 0.85)
for k, (sc, seed) in enumerate([((1.0, 0.9, 0.7), 1.0), ((1.4, 1.0, 0.45), 4.0), ((0.75, 0.7, 1.1), 7.0)]):
    def rk(bm, sc=sc): ico(bm, (0, 0, 0.1), 1.0, 3, sc)
    r = solid(rk, subsurf=0, disp=lambda c, s=seed: 0.22 * fbm(c, 0.9, s) - (0.35 if c.z < -0.15 else 0.0))
    r = solid(lambda bm, r=r: put(bm, r), subsurf=1, smooth=2, tris=480).paint(rock_paint)
    model(f'rock_{k}', r)

for k, (pc, cc) in enumerate([('#ffffff', '#ffd23f'), ('#ffd23f', '#ff9f1c'), ('#ff8fb8', '#fff1a8'), ('#b8a1ff', '#fff6c8')]):
    stem = solid(lambda bm: tube(bm, [(0, 0, -0.05), (0.02, 0, 0.18), (0, 0.02, 0.34)], [0.018, 0.015, 0.013], seg=5, cap=False)).paint(lambda p, n: (*hx('#4f9a3a'), min(1.0, p.z * 2.5)))
    petals = solid(lambda bm: [ell(bm, (math.cos(a) * 0.075, math.sin(a) * 0.075, 0.35), (0.07, 0.04, 0.018), Matrix.Rotation(a, 4, 'Z'), seg=8, ring=4) for a in [TAU * i / 5 for i in range(5)]]).paint(lambda p, n, pc=pc: (*hx(pc), 1.0))
    mid = solid(lambda bm: ell(bm, (0, 0, 0.365), (0.04, 0.04, 0.025), seg=8, ring=4)).paint(lambda p, n, cc=cc: (*hx(cc), 1.0))
    model(f'flower_{k}', [stem, petals, mid])

def mushroom(bm):
    lathe(bm, [(0, 0.07), (0.18, 0.06), (0.22, 0.0)], seg=12)
    lathe(bm, [(0.16, 0.0), (0.17, 0.2), (0.24, 0.17), (0.31, 0.0)], seg=18)
mush = solid(mushroom, subsurf=1, tris=300).paint(lambda p, n: hx('#e94f4f') if p.z > 0.19 and n.z > -0.2 and nz(p, 30) < 0.35 else (hx('#fff4e0') if p.z > 0.19 else hx('#f4ead6')))
model('mushroom', mush)

# ════════════════════════════════════════════════════════════
# BUILDINGS & LANDMARKS
# ════════════════════════════════════════════════════════════
STONE, STONE_D = hx('#ded6c4'), hx('#a79f8f')
def stone_paint(moss=0.6):
    def f(p, n):
        c = mix(STONE_D, STONE, 0.55 + 0.35 * n.z + 0.3 * nz(p, 2.2, 5))
        m = sstep(0.4, 0.95, n.z + 0.3 * nz(p, 1.5, 9)) * moss + sstep(0.6, 0.0, p.z) * 0.6 * moss
        return mix(c, MOSS, m * 0.8)
    return f

def cottage_walls(bm):
    rbox(bm, (0, 0, 1.2), (3.3, 2.9, 2.4))
cot_w = solid(cottage_walls, bevel=(0.22, 5), voxel=0.06, smooth=1, tris=1600).paint(lambda p, n: mix(hx('#fbf4e4'), hx('#e3d6bd'), sstep(0.6, 0.0, p.z) + 0.15 * nz(p, 3)))
def cottage_roof(bm):
    # a thick rounded thatch roof: a stretched, flattened blob with deep eaves
    for y in (-1.25, 0, 1.25): ell(bm, (0, y, 3.05), (2.25, 1.0, 1.25))
    ell(bm, (0, 0, 2.6), (2.3, 2.1, 0.45))
cot_r = solid(cottage_roof, voxel=0.07, smooth=4, tris=1800, disp=lambda c: 0.05 * nz(c, 3)).xform(Matrix.Identity(4))
cot_r.paint(lambda p, n: mix(mix(hx('#b8452f'), hx('#e2694a'), 0.5 + 0.5 * n.z), hx('#f08a5d'), 0.3 * max(0.0, math.sin(p.z * 14 + nz(p, 2) * 2))))
cot_d = solid(lambda bm: (rbox(bm, (0, -1.47, 0.72), (0.86, 0.14, 1.44)), ell(bm, (0, -1.47, 1.44), (0.43, 0.07, 0.36))), voxel=0.03, smooth=2, tris=400).paint(lambda p, n: mix(hx('#8a5a33'), hx('#b07a45'), 0.5 + 0.5 * math.sin(p.x * 30)))
def windows(bm):
    for x in (-1.0, 1.0):
        tube(bm, [V((x + math.cos(a) * 0.32, -1.47, 1.45 + math.sin(a) * 0.32)) for a in [TAU * k / 24 for k in range(25)]], [0.06] * 25, seg=8, cap=False)
        ell(bm, (x, -1.45, 1.45), (0.3, 0.05, 0.3), seg=16, ring=8)
        tube(bm, [(x - 0.42, -1.6, 1.08), (x + 0.42, -1.6, 1.08)], [0.08, 0.08], seg=8)
cot_win = solid(windows).paint(lambda p, n: hx('#8fd3ff') if abs(p.y + 1.45) < 0.051 and n.y < -0.5 and p.z > 1.15 else (hx('#ff7aa8') if p.z < 1.12 and nz(p, 20) > 0 else hx('#8a5a33')))
chim = solid(lambda bm: lathe(bm, [(0, 0.3), (1.4, 0.26), (1.55, 0.32), (1.75, 0.3)], base=(1.0, 0.6, 2.7), seg=14), subsurf=1).paint(stone_paint(0.2))
base_ring = solid(lambda bm: rbox(bm, (0, 0, 0.12), (3.7, 3.3, 0.5)), bevel=(0.2, 4), disp=lambda c: 0.05 * nz(c, 4)).paint(stone_paint(0.9))
model('cottage', [cot_w, cot_r, cot_d, cot_win, chim, base_ring])

def prism(bm, ring, levels):
    """extrude a closed 2D outline through (z, scale) levels, capped at both ends"""
    rows = [[bm.verts.new((x * sc, y * sc, z)) for x, y in ring] for z, sc in levels]
    n = len(ring)
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
def chamfer_box(bm, c, s, ch=0.06):
    hx_, hy_, hz_ = s[0] / 2, s[1] / 2, s[2] / 2
    ring = [(hx_ - ch, -hy_), (hx_, -hy_ + ch), (hx_, hy_ - ch), (hx_ - ch, hy_), (-hx_ + ch, hy_), (-hx_, hy_ - ch), (-hx_, -hy_ + ch), (-hx_ + ch, -hy_)]
    ring = [(x + c[0], y + c[1]) for x, y in ring]
    lv = [(c[2] - hz_, 1.0), (c[2] + hz_ - ch, 1.0)]
    rows = [[bm.verts.new((x, y, z)) for x, y in ring] for z, _ in lv]
    top = [bm.verts.new((c[0] + (x - c[0]) * (1 - ch / max(hx_, hy_)), c[1] + (y - c[1]) * (1 - ch / max(hx_, hy_)), c[2] + hz_)) for x, y in ring]
    rows.append(top); n = len(ring)
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])

def temple_base(bm):
    # square stepped platform with a stair on each side and a raised pedestal
    chamfer_box(bm, (0, 0, -0.65), (15.0, 15.0, 0.5), 0.08)
    chamfer_box(bm, (0, 0, -0.2), (13.0, 13.0, 0.4), 0.08)
    chamfer_box(bm, (0, 0, 0.3), (2.9, 2.9, 0.6), 0.07)
    for k in range(4):
        a = TAU * k / 4; ca, sa = round(math.cos(a)), round(math.sin(a))
        for st in range(2):
            w = 3.2 - st * 0.4
            chamfer_box(bm, (ca * (7.9 + 0.5 - st * 0.5), sa * (7.9 + 0.5 - st * 0.5), -0.75 + st * 0.25), (w if sa else 1.0, 1.0 if sa else w, 0.3), 0.05)
def temple_paint(p, n):
    c = stone_paint(0.12)(p, n)
    # tile seams on the top surfaces
    if n.z > 0.9 and p.z > -0.05 and (abs((p.x + 0.5) % 1.3 - 0.65) > 0.6 or abs((p.y + 0.5) % 1.3 - 0.65) > 0.6): c = mul(c, 0.86)
    return mix(c, hx('#cfc2a4'), 0.3 if p.z > 0.55 else 0.0)
tb = solid(temple_base, sharp=35, disp=lambda c: 0.012 * nz(c, 3)).paint(temple_paint)
glyph = solid(lambda bm: tube(bm, [V((math.cos(a) * 1.25, math.sin(a) * 1.25, 0.62)) for a in [TAU * k / 40 for k in range(41)]], [0.05] * 41, seg=6, cap=False)).paint(lambda p, n: hx('#ffcf5a'))
model('temple_base', [tb, glyph])

def flutes(r, n=16, depth=0.07):
    """outline of a fluted column: flat ridges with shallow grooves between"""
    out = []
    for i in range(n):
        a0 = TAU * i / n
        for f, rr in ((0.0, r), (0.22, r), (0.5, r - depth), (0.78, r)):
            a = a0 + f * TAU / n; out.append((math.cos(a) * rr, math.sin(a) * rr))
    return out
def pillar(bm, h, broken):
    chamfer_box(bm, (0, 0, 0.18), (1.5, 1.5, 0.36), 0.06)                # plinth
    chamfer_box(bm, (0, 0, 0.44), (1.2, 1.2, 0.18), 0.04)
    top = h - (0.0 if broken else 0.5)
    prism(bm, flutes(0.5), [(0.5, 1.0), (top * 0.5, 0.97), (top, 0.92)])  # fluted shaft, slight taper
    if broken:   # snapped-off top: jagged, sloping break
        for v in bm.verts:
            if abs(v.co.z - top) < 1e-6: v.co.z -= 0.18 + 0.22 * nz(v.co, 2.4, 3) + 0.25 * (v.co.x + 0.5)
    if not broken:
        prism(bm, [(math.cos(TAU * i / 16) * 0.5, math.sin(TAU * i / 16) * 0.5) for i in range(16)], [(top, 0.95), (top + 0.12, 1.25), (top + 0.18, 1.3)])  # echinus
        chamfer_box(bm, (0, 0, top + 0.33), (1.45, 1.45, 0.3), 0.05)     # abacus
for nm, h, broken in (('pillar_tall', 4.4, False), ('pillar_broken', 1.6, True)):
    pl = solid(lambda bm, h=h, b=broken: pillar(bm, h, b), sharp=30)
    model(nm, pl.paint(stone_paint(0.85)))
def lh_tower(bm):
    lathe(bm, [(-0.3, 1.78)] + [(z * 0.25, 1.75 - 0.63 * z * 0.25 / 11) for z in range(45)] + [(11.05, 0.9), (11.05, 0.0)], seg=36)
lh_paint = lambda p, n: (hx('#2b2f3a') if (n.y < -0.85 and abs(p.x) < 0.4 and p.z < 1.6) or (n.y < -0.8 and abs(p.x) < 0.22 and abs(p.z - 6.3) < 0.35) else mix(hx('#e2483f'), hx('#f8f4ea'), 1.0 if int(p.z / 2.2) % 2 else 0.0))
tower = solid(lh_tower, subsurf=0, tris=None).paint(lh_paint)
gallery = solid(lambda bm: lathe(bm, [(10.95, 1.85), (11.0, 2.05), (11.25, 2.1), (11.3, 1.95)], seg=36), subsurf=1).paint(lambda p, n: STONE)
rail = solid(lambda bm: (tube(bm, [V((math.cos(a) * 2.0, math.sin(a) * 2.0, 11.85)) for a in [TAU * k / 48 for k in range(49)]], [0.04] * 49, seg=6, cap=False),
                         [tube(bm, [(math.cos(a) * 2.0, math.sin(a) * 2.0, 11.3), (math.cos(a) * 2.0, math.sin(a) * 2.0, 11.85)], [0.035, 0.035], seg=6) for a in [TAU * k / 16 for k in range(16)]])).paint(lambda p, n: hx('#3b4150'))
roof = solid(lambda bm: lathe(bm, [(12.6, 0.0), (12.6, 1.25), (12.85, 1.18), (13.4, 0.6), (13.75, 0.12), (13.85, 0.16), (14.0, 0.0)], seg=28), subsurf=1).paint(lambda p, n: hx('#d9413a') if p.z < 13.78 else hx('#ffcf5a'))
model('lighthouse', [tower, gallery, rail, roof])
lamp = solid(lambda bm: lathe(bm, [(11.3, 0.86), (11.36, 0.92), (12.56, 0.92), (12.62, 0.86)], seg=24), subsurf=1).paint(lambda p, n: mix(hx('#fff6c0'), hx('#ffd75e'), 0.5 + 0.5 * math.sin(math.atan2(p.y, p.x) * 6)))
model('lh_lamp', lamp)

sign_post = solid(lambda bm: tube(bm, [(0, 0, -0.3), (0, 0, 1.25)], [0.09, 0.08], seg=10), subsurf=1).paint(lambda p, n: BARK)
sign_board = solid(lambda bm: rbox(bm, (0, 0, 1.2), (1.6, 0.14, 0.8)), bevel=(0.08, 4), voxel=0.025, smooth=1, tris=900).paint(lambda p, n: mix(hx('#a86e3c'), hx('#d39a5e'), 0.5 + 0.35 * math.sin(p.z * 22 + nz(p, 3))))
sign_txt = solid(lambda bm: [ell(bm, (x, -0.085, 1.22 + 0.12 * math.sin(x * 9)), (0.08, 0.015, 0.035), seg=10, ring=6) for x in (-0.45, -0.2, 0.05, 0.3, 0.5)]).paint(lambda p, n: hx('#5a3a1e'))
model('sign', [sign_post, sign_board, sign_txt])

def shell_paint(p, n):
    # plates: distance to a few points scattered on the dome
    best, second = 9.0, 9.0
    for q in SHELL_PTS:
        d = (p - q).length
        if d < best: best, second = d, best
        elif d < second: second = d
    edge = sstep(0.06, 0.0, second - best)
    c = mix(hx('#5f9a45'), hx('#9fd067'), 0.4 + 0.4 * n.z)
    if p.z < 0.25: c = hx('#d9c48a')
    return mix(c, hx('#3d6b2e'), edge)
SHELL_PTS = [V((math.cos(a) * r, math.sin(a) * r * 1.1, 0.9 * math.sqrt(max(0.0, 1 - (r / 0.9) ** 2)) * 0.62 + 0.3)) for r, n in ((0.0, 1), (0.42, 6), (0.75, 10)) for a in [TAU * k / n + r for k in range(n)]]
shell = solid(lambda bm: (ell(bm, (0, 0, 0.32), (0.9, 0.98, 0.58)), lathe(bm, [(0.2, 0.0), (0.2, 0.95), (0.32, 1.0), (0.38, 0.0)], seg=32)), voxel=0.03, smooth=3, tris=2200).paint(shell_paint)
tskin = hx('#a6d87a')
tbody = solid(lambda bm: (tube(bm, [(-0.45, 0, 0.32), (-0.8, 0, 0.5), (-0.98, 0, 0.58)], [0.17, 0.16, 0.15], seg=14),
                          ell(bm, (-1.0, 0, 0.62), (0.3, 0.27, 0.26)),
                          [ell(bm, (x, y, 0.14), (0.17, 0.15, 0.14)) for x in (-0.48, 0.48) for y in (-0.5, 0.5)],
                          tube(bm, [(0.8, 0, 0.25), (1.05, 0, 0.18)], [0.08, 0.0], seg=10)), voxel=0.025, smooth=3, tris=1600).paint(lambda p, n: mix(tskin, hx('#d9f0a8'), 0.4 if p.z < 0.55 and p.x < -0.85 and n.z < 0 else 0.0))
teyes = solid(lambda bm: [ell(bm, (-1.21, sy * 0.12, 0.7), (0.035, 0.04, 0.06), seg=12, ring=8) for sy in (-1, 1)]).paint(lambda p, n: INK)
tsmile = solid(lambda bm: tube(bm, [(-1.23, -0.1, 0.58), (-1.28, 0, 0.555), (-1.23, 0.1, 0.58)], [0.012, 0.016, 0.012], seg=8)).paint(lambda p, n: hx('#3d6b2e'))
that = solid(lambda bm: lathe(bm, [(0.0, 0.0), (0.0, 0.38), (0.04, 0.4), (0.06, 0.2), (0.22, 0.18), (0.27, 0.0)], base=(-1.0, 0.0, 0.84), seg=24), subsurf=1).paint(lambda p, n: hx('#e8c25a') if abs(p.z - 0.92) > 0.04 else hx('#d9413a'))
model('turtle', [shell, tbody, teyes, tsmile, that])

# ════════════════════════════════════════════════════════════
# PLATFORMS & CLOUDS
# ════════════════════════════════════════════════════════════
GRASS, GRASS_D, DIRT = hx('#7cc451'), hx('#4f9a3a'), hx('#8a5f3b')
def floater_paint(top=0.0):
    def f(p, n):
        if p.z > top - 0.22 and n.z > 0.2: return mix(GRASS_D, GRASS, 0.5 + 0.5 * n.z + 0.3 * nz(p, 1.3))
        if p.z > top - 0.6: return mix(DIRT, hx('#6b4a2b'), 0.5 + 0.5 * nz(p, 3))
        return mix(ROCK_D, ROCK, 0.5 + 0.3 * nz(p, 1.5) + 0.3 * n.z)
    return f
def floater(bm, r, depth, lumps=5, seed=0):
    random.seed(seed)
    lathe(bm, [(-0.55, r * 0.98), (-0.15, r * 1.04), (0.0, r * 0.98), (0.0, 0.0)], seg=32)
    lathe(bm, [(-depth, 0.0), (-depth * 0.55, r * 0.35), (-0.4, r * 0.95)], seg=24)
    for i in range(lumps):
        a = TAU * i / lumps + random.uniform(0, 1); rr = r * random.uniform(0.3, 0.6)
        ell(bm, (math.cos(a) * rr, math.sin(a) * rr, -depth * random.uniform(0.3, 0.55)), (r * 0.28, r * 0.28, depth * 0.32), seg=14, ring=10)
plat_g = solid(lambda bm: floater(bm, 1.45, 2.0, 4, 11), voxel=0.06, smooth=3, tris=1400, disp=lambda c: 0.06 * nz(c, 2.5) if c.z < -0.25 else 0.0).paint(floater_paint())
model('plat_grass', plat_g)
sky = solid(lambda bm: floater(bm, 5.6, 6.0, 7, 12), voxel=0.12, smooth=3, tris=3200, disp=lambda c: 0.25 * fbm(c, 0.6) if c.z < -0.4 else 0.0).paint(floater_paint())
model('sky_island', sky)
def stone_plat(bm, r, depth):
    lathe(bm, [(-depth, 0.0), (-depth + 0.1, r * 0.8), (-0.25, r * 1.02), (-0.05, r * 0.98), (0.0, r * 0.85), (0.0, 0.0)], seg=24)
plat_s = solid(lambda bm: stone_plat(bm, 1.0, 0.7), voxel=0.04, smooth=2, tris=700, disp=lambda c: 0.05 * nz(c, 2.2, 5) * (1.0 if c.z < -0.05 else 0.3)).paint(stone_paint(0.9))
model('plat_stone', plat_s)
plat_p = solid(lambda bm: stone_plat(bm, 0.98, 3.2), voxel=0.05, smooth=2, tris=900, disp=lambda c: 0.07 * nz(c, 1.8, 6) * (1.0 if c.z < -0.05 else 0.3)).paint(lambda p, n: mix(stone_paint(1.0)(p, n), hx('#3f7f6f'), sstep(-0.8, -1.4, p.z) * 0.6))
model('plat_pillar', plat_p)

for k in range(3):
    def cloud(bm, k=k):
        random.seed(500 + k); n = 5 + k
        for i in range(n):
            x = (i - (n - 1) / 2) * 1.7 + random.uniform(-0.4, 0.4)
            r = 2.3 - abs(x) * 0.22 + random.uniform(-0.3, 0.4)
            ell(bm, (x, random.uniform(-0.8, 0.8), r * 0.35 + random.uniform(-0.2, 0.3)), (r, r * 0.9, r * 0.8), seg=18, ring=12)
        ell(bm, (0, 0, 0.1), (n * 1.0, 1.9, 0.6))
    cl = solid(cloud, voxel=0.16, smooth=4, tris=1400, disp=lambda c: -max(0.0, -c.z) * 0.6).paint(lambda p, n: mix(hx('#cfdcf0'), (1, 1, 1), sstep(-0.3, 0.6, n.z) * 0.8 + 0.2))
    model(f'cloud_{k}', cl)

# ════════════════════════════════════════════════════════════
# EXPORT: compact binary + a .blend for hand-editing
# ════════════════════════════════════════════════════════════
def to_game(v): return (v.x, v.z, -v.y)  # Blender Z-up/-Y-front -> game Y-up/+Z-front
# nature props now come from the Stylized Nature MegaKit (build_nature.py); keep only what the game still draws
GAME = [m for m in MODELS if not m[0].startswith(('tree_', 'pine_', 'bush_', 'rock_', 'flower_', 'mushroom', 'hero_', 'slime_'))]
out = bytearray(b'ISLE'); out += struct.pack('<I', len(GAME))
def pad4():
    while len(out) % 4: out.append(0)
for name, p, piv in GAME:
    pts = [to_game(v - piv) for v in p.V]
    mn = [min(q[i] for q in pts) for i in range(3)]; mx = [max(q[i] for q in pts) for i in range(3)]
    sc = [max(mx[i] - mn[i], 1e-6) / 65535.0 for i in range(3)]
    nb = name.encode(); out.append(len(nb)); out += nb; pad4()
    out += struct.pack('<3f3f3fII', *to_game(piv), *mn, *sc, len(pts), len(p.T) * 3)
    for q in pts: out += struct.pack('<3h', *[int(round((q[i] - mn[i]) / sc[i])) - 32768 for i in range(3)])
    pad4()
    for n in p.N:
        g = to_game(n); out += struct.pack('<4b', *[max(-127, min(127, int(round(g[i] * 127)))) for i in range(3)], 0)
    for c in p.C: out += struct.pack('<4B', *[max(0, min(255, int(round(c[i] * 255)))) for i in range(4)])
    fmt = '<H' if len(pts) < 65536 else '<I'
    out += struct.pack('<B3x', 2 if fmt == '<H' else 4)
    for t in p.T:
        for i in t: out += struct.pack(fmt, i)
    pad4()
os.makedirs(os.path.dirname(os.path.abspath(OUT_BIN)), exist_ok=True)
open(OUT_BIN, 'wb').write(out)
print(f'wrote {OUT_BIN}: {len(out) / 1024:.0f} KB, {len(MODELS)} models, {sum(len(p.T) for _, p, _ in MODELS)} tris')

if OUT_BLEND:
    col = bpy.data.collections.new('TinyIsle'); SCENE.collection.children.link(col)
    for i, (name, p, piv) in enumerate(MODELS):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - piv) for v in p.V], [], p.T)
        attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for k, c in enumerate(p.C): attr.data[k].color = tuple([x ** 2.2 for x in c[:3]] + [1.0])  # stored colours are sRGB
        me.color_attributes.active_color = attr
        me.shade_smooth()
        ob = bpy.data.objects.new(name, me); ob.location = piv + (V((0, 0, 0)) if name.startswith('hero_') else V(((i % 8) * 8.0, (i // 8) * 8.0 + 8.0, 0))); col.objects.link(ob)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT_BLEND))
    print('saved', OUT_BLEND)
