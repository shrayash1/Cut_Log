"""Builds src/ui/bodyModel.json from MakeHuman's human mesh and morph targets (CC0: see its LICENSE.ASSETS.md).
Usage: python3 scripts/body-model.py <makehuman checkout>/makehuman"""
import base64, json, re, struct, sys
root = sys.argv[1]; data = root + '/data'
verts, faces, group = [], [], None
for line in open(data + '/3dobjs/base.obj'):
    if line.startswith('v '): verts.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): group = line.split()[1]
    elif line.startswith('f ') and group == 'body': faces.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
N = max(map(max, faces)) + 1  # the body's vertices come first; the rest are helpers
def target(path):
    out = {}
    for line in open(f'{data}/targets/{path}.target'):
        p = line.split()
        if p and p[0][0].isdigit() and int(p[0]) < N: out[int(p[0])] = [float(x) for x in p[1:4]]
    return out
def shape(mix):
    v = [list(p) for p in verts[:N]]
    for path, w in mix:
        for i, d in target(path).items():
            for k in range(3): v[i][k] += w * d[k]
    return v
def add(*ts):
    out = {}
    for t in ts:
        for i, d in t.items(): out[i] = [a + b for a, b in zip(out.get(i, [0, 0, 0]), d)]
    return out
people = lambda sex: [(f'macrodetails/{race}-{sex}-young', 1 / 3) for race in ('african', 'asian', 'caucasian')]
u = 'macrodetails/universal-{}-young-{}muscle-averageweight'
shapes = {
    'male': shape(people('male') + [(u.format('male', 'average'), .3), (u.format('male', 'max'), .7), ('torso/torso-muscle-pectoral-incr', .5), ('torso/torso-vshape-incr', .35)]),
    'female': shape(people('female') + [(u.format('female', 'average'), .7), (u.format('female', 'max'), .3)]),
}
b64 = lambda fmt, xs: base64.b64encode(struct.pack(f'<{len(xs)}{fmt}', *xs)).decode()
sparse = lambda t: {'i': b64('H', list(t)), 'd': b64('h', [round(x * 1000) for d in t.values() for x in d])}
src = open(root + '/plugins/0_modeling_a_measurement.py').read()
ring = lambda n: [int(x) for x in re.search(r"Measures\['measure/measure-%s-decr\|incr'\]\s*=\s*\[([^\]]+)\]" % n, src)[1].split(',')]
NAMES = {'neck': 'neck-circ', 'shoulders': 'shoulder-dist', 'chest': 'bust-circ', 'waist': 'waist-circ', 'hips': 'hips-circ', 'arm': 'upperarm-circ', 'thigh': 'thigh-circ', 'calf': 'calf-circ'}
spots = {}
for spot, n in NAMES.items():
    spots[spot] = {'ring': ring(n), **{w: sparse(target(f'measure/measure-{n}-{w}')) for w in ('incr', 'decr')}}
    # the thigh and arm targets are one-sided in places: nothing to do, MakeHuman mirrors them in the file
forearm = {w: add(*[target(f'armslegs/{s}-lowerarm-scale-{a}-{w}') for s in 'lr' for a in ('horiz', 'depth')]) for w in ('incr', 'decr')}
spots['forearm'] = {'ring': [], **{w: sparse(t) for w, t in forearm.items()}}
# where each leader line ends: a point on the front of the body, on the side of its label (+x is the screen's right)
side = {'shoulders': -1, 'chest': -1, 'arm': -1, 'thigh': -1, 'neck': 1, 'waist': 1, 'forearm': 1, 'hips': 1, 'calf': 1}
m = shapes['male']
for spot, s in side.items():
    ids = spots[spot]['ring'] or [i for i, d in forearm['incr'].items() if sum(x * x for x in d) > .0004]
    if spot == 'shoulders': ids = ids[-1:]
    cx, cy, cz = (sum(m[i][k] for i in ids) / len(ids) for k in range(3))
    if spot == 'forearm': cz = max(m[i][2] for i in ids)
    elif len(ids) > 1: cz = max(m[i][2] for i in ids)
    x = {'chest': .9, 'waist': .2, 'hips': .9, 'neck': .1}.get(spot, abs(cx))
    spots[spot]['at'] = min(range(N), key=lambda i: (m[i][0] - s * x) ** 2 + (m[i][1] - cy) ** 2 + (m[i][2] - cz) ** 2)
# more or less body weight all over, for waists far from the average: the difference from the average-weight shape
def weight(sex, kind):
    a, b = (target(f'macrodetails/universal-{sex}-young-averagemuscle-{w}weight') for w in ('average', kind))
    return sparse(add(b, {i: [-x for x in d] for i, d in a.items()}))
body = {sex: {'more': weight(sex, 'max'), 'less': weight(sex, 'min')} for sex in shapes}
# how much each vertex follows the arm, from the rig, so the arms can be lowered to hang by the sides
skin = json.load(open(data + '/rigs/default_weights.mhw'))['weights']
arm = [0.0] * N
for bone, ws in skin.items():
    if re.match(r'(upperarm|lowerarm|wrist|finger|metacarpal)', bone):
        for i, w in ws:
            if i < N: arm[i] += w
tris = [i for f in faces for i in (f[0], f[1], f[2], f[0], f[2], f[3])]
out = {'tris': b64('H', tris), 'shapes': {k: b64('h', [round(x * 1000) for p in v for x in p]) for k, v in shapes.items()}, 'weight': body, 'spots': spots, 'arm': b64('B', [round(min(1, a) * 255) for a in arm])}
json.dump(out, open('src/ui/bodyModel.json', 'w'), separators=(',', ':'))
for k, v in shapes.items():
    ys = [p[1] for p in v]; print(k, 'height dm', round(max(ys) - min(ys), 2))
