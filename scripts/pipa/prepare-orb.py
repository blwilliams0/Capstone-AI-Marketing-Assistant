"""Derive transparent orb layers from the approved 1536 × 1024 source PNG.

Usage: python scripts/pipa/prepare-orb.py /path/to/pipa_orb_reference.png
Requires Pillow and NumPy. Control points use a 620-unit-wide artboard.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'apps/web/public/brand/pipa-orb'
MANIFEST = ROOT / 'apps/web/src/onboarding/pipa-orb/layers.json'
SCALE = 1.5
SIZE = (930, 620)
CENTER = (305, 205)


def curve(start, *segments):
    points = [start]
    for a, b, end in segments:
        p = np.array(points[-1])
        a, b, end = (np.array(v) for v in (a, b, end))
        for t in np.linspace(0, 1, 65)[1:]:
            points.append(tuple((1-t)**3*p + 3*(1-t)**2*t*a + 3*(1-t)*t*t*b + t**3*end))
    return points


def pixels(points):
    return [tuple(round(v * SCALE) for v in point) for point in points]


def stroke(points, width, blur, taper=1):
    scaled = pixels(points)
    mask = Image.new('L', SIZE)
    draw = ImageDraw.Draw(mask)
    for index, point in enumerate(scaled):
        phase = index / (len(scaled) - 1)
        radius = max(.5, width * SCALE * np.sin(np.pi * phase)**taper / 2)
        draw.ellipse((point[0]-radius, point[1]-radius, point[0]+radius, point[1]+radius), fill=255)
    return np.asarray(mask.filter(ImageFilter.GaussianBlur(blur * SCALE)), dtype=float) / 255


def curl(points, distance):
    """Offset a filament through a ribbon, bringing it back in at both ends."""
    path = np.asarray(points)
    tangent = np.gradient(path, axis=0)
    normal = tangent[:, [1, 0]] * np.array([-1, 1])
    normal /= np.maximum(.001, np.linalg.norm(normal, axis=1, keepdims=True))
    t = np.linspace(0, np.pi, len(path))
    return path + normal * (distance*np.sin(t)**1.4*np.cos(t-.3))[:, None]


def rgba(rgb, alpha):
    return Image.fromarray(np.dstack((np.clip(rgb, 0, 255), np.clip(alpha, 0, 1)*255)).astype('uint8'))


def layer(name, img, quality=84):
    alpha = img.getchannel('A').point(lambda value: 255 if value > 2 else 0)
    box = alpha.getbbox()
    if not box:
        raise ValueError(f'Empty layer {name}')
    left, top, right, bottom = box
    padded = (max(0,left-2), max(0,top-2), min(SIZE[0],right+2), min(SIZE[1],bottom+2))
    img.crop(padded).save(ASSETS / f'{name}.webp', quality=quality, alpha_quality=86, method=6)
    return [name, padded[0], padded[1], padded[2]-padded[0], padded[3]-padded[1]]


# The contour follows the actual lit glass surface. The feather lets its fringe mix into linen.
contour = curve((181, 212), ((185,148),(228,88),(287,80)), ((342,69),(390,94),(414,137)),
                ((445,181),(437,239),(411,278)), ((379,319),(338,333),(294,328)),
                ((231,323),(173,274),(181,212)))
mask = Image.new('L', SIZE)
ImageDraw.Draw(mask).polygon(pixels(contour), fill=255)
edge = np.asarray(mask.filter(ImageFilter.GaussianBlur(4 * SCALE)), dtype=float) / 255

# Individual back-to-front wisps. Broad translucent ribbons carry narrow source filaments.
paths = [
    ('back', 'slate', 23, .60, curve((206,220),((135,221),(41,185),(75,113)),((91,70),(191,23),(271,62)),((295,72),(300,97),(297,113)))),
    ('back', 'olive', 28, .67, curve((160,248),((119,211),(117,171),(178,150)),((238,125),(285,126),(344,137)))),
    ('back', 'ivory', 16, .83, curve((95,181),((101,107),(161,34),(244,50)),((277,54),(298,78),(303,107)))),
    ('back', 'blue', 29, .70, curve((374,125),((447,127),(494,42),(533,79)),((568,111),(531,180),(476,210)),((434,233),(419,250),(426,264)))),
    ('back', 'ivory', 19, .85, curve((407,129),((456,113),(530,124),(522,161)),((517,180),(467,198),(425,202)))),
    ('back', 'blue', 25, .72, curve((228,248),((187,245),(118,246),(76,282)),((56,299),(58,325),(87,335)))),
    ('front', 'ivory', 15, .78, curve((63,306),((93,272),(137,284),(173,329)),((218,379),(318,388),(378,333)))),
    ('front', 'blue', 25, .77, curve((131,292),((168,298),(179,341),(227,359)),((296,390),(367,338),(411,311)),((459,284),(484,280),(505,278)))),
    ('front', 'olive', 26, .72, curve((265,322),((318,354),(372,371),(406,335)),((445,298),(475,269),(517,268)))),
    ('front', 'slate', 26, .67, curve((400,246),((460,221),(533,203),(558,236)),((592,280),(519,334),(456,320)),((421,313),(399,304),(369,304)))),
]
tones = {'blue': (64, 91, 112), 'slate': (77, 98, 120), 'olive': (81, 92, 60), 'ivory': (214, 199, 170)}

source = Image.open(sys.argv[1]).convert('RGBA')
if source.size != (1536, 1024):
    raise ValueError('Expected the approved 1536 × 1024 orb reference')
source = source.resize(SIZE, Image.Resampling.LANCZOS)
original = np.asarray(source, dtype=float)[..., :3]
red, green, blue = original.transpose(2, 0, 1)
luma = .22*red + .68*green + .10*blue
blurred = np.asarray(source.convert('L').filter(ImageFilter.GaussianBlur(3.5*SCALE)), dtype=float)
detail = np.clip((luma - blurred - 1) / 50, 0, 1)
shine = np.clip((luma - 144) / 102, 0, 1)
native = np.asarray(source.getchannel('A'), dtype=float) / 255

ASSETS.mkdir(parents=True, exist_ok=True)
still = Image.new('RGBA', SIZE)
files = {'size': list(SIZE), 'center': [round(v*SCALE) for v in CENTER], 'wisps': []}
prepared = {}
for index, (depth, tint, width, strength, points) in enumerate(paths, start=1):
    ribbon = stroke(points, width, 3.7)
    spine = stroke(points, width*.58, 1.5)
    alpha = (ribbon*(.19 + .17*shine) + spine*(.52*detail + .28*shine)) * strength
    # Lift only the traced source detail onto a softly matted blue, olive or ivory ribbon.
    brilliance = np.clip(.08 + .65*shine + .52*detail, 0, .98)
    reflected = original*.55 + np.array([252, 244, 221])*.45
    hue = np.array(tones[tint])
    rgb = hue + (reflected-hue)*brilliance[..., None]
    img = rgba(rgb, alpha)
    for turn, thickness, opacity in [(-width*.47, .65, .22), (width*.41, .9, .32), (width*.69, .48, .13)]:
        line = stroke(curl(points, turn), thickness, .8, .73)
        light = np.array([247, 237, 212]) if tint == 'ivory' else hue*.48 + np.array([233,237,220])*.52
        color = reflected*.35 + light*.65
        img.alpha_composite(rgba(color, line*opacity*strength*(.65 + .6*shine)))
    name = f'wisp-{index:02d}'
    prepared[name] = img
    files['wisps'].append({'depth': depth, 'image': layer(name, img)})
    if depth == 'back':
        still.alpha_composite(img)

blue_depth = np.clip((blue-red+25)/80, 0, 1)
palette = np.array([45,54,37]) + np.array([19,37,75])*blue_depth[..., None]
depth = 1 - np.clip((luma - 65)/150, 0, 1)
material = original*(1-.19*depth[..., None]) + palette*.19*depth[..., None]
core = rgba(material, edge * (.74 + .26 * np.clip(luma/180, 0, 1)) * native)
files['core'] = layer('glass', core, 90)
still.alpha_composite(core)

# Restrict drifting light passes to the inner glass so the highlights never break its edge.
lights = [
    ('inner-blue', (157,204,229), curve((220,256),((213,214),(254,186),(303,167)),((361,142),(369,125),(351,113))), 31),
    ('inner-ivory', (252,239,204), curve((221,232),((250,261),(334,211),(380,234)),((413,263),(358,296),(313,295))), 39),
]
files['lights'] = []
inner = np.asarray(mask.filter(ImageFilter.MinFilter(57)).filter(ImageFilter.GaussianBlur(5*SCALE)), dtype=float) / 255
for name, tint, points, width in lights:
    ribbon = stroke(points, width, 7)
    alpha = ribbon*inner*(.25 + .25*detail + .13*shine)
    rgb = np.broadcast_to(tint, original.shape)*.78 + original*.22
    img = rgba(rgb, alpha)
    files['lights'].append(layer(name, img))
    softened = img.copy()
    softened.putalpha(softened.getchannel('A').point(lambda value: round(value*.42)))
    still.alpha_composite(softened)
for wisp in files['wisps']:
    if wisp['depth'] == 'front':
        still.alpha_composite(prepared[wisp['image'][0]])

files['still'] = layer('still', still, 88)
still.thumbnail((160, 107), Image.Resampling.LANCZOS)
still.save(ASSETS / 'avatar.webp', quality=86, method=6)
MANIFEST.write_text(json.dumps(files, indent=2) + '\n')
