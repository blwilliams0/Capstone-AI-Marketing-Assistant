"""Separate the supplied P.I.P.A. illustration and export transparent transition sheets.

Usage: python scripts/pipa/prepare-artwork.py /path/to/pipa_reference.png
Requires Pillow, NumPy and SciPy. FFmpeg comparison encodes are optional.
"""
from pathlib import Path
import argparse
import hashlib
import importlib.util
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'apps/web/public/brand/pipa-layered'
MANIFEST = ROOT / 'apps/web/src/onboarding/layered-pipa/generated/layers.json'
SIZE = (900, 600)
CLIP = (384, 256)
FPS = 24
FRAMES = 66
ORB_FRAME = 56
PIVOT = (561, 682)
SOURCE_DIM = (1122, 1402)
SCALE = .5
ORIGIN = ((SIZE[0] - SOURCE_DIM[0] * SCALE) / 2, -22)

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('regions', Path(__file__).with_name('reference-regions.py'))
regions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regions)
Y, X = np.mgrid[:SIZE[1], :SIZE[0]].astype(np.float32)


def smooth(start, end, value):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def curve(points, count, closed=False):
    points = np.asarray(points, dtype=np.float32)
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points[:, :2], axis=0), axis=1))]
    return CubicSpline(distance, points, axis=0, bc_type='periodic' if closed else 'natural')(
        np.linspace(0, distance[-1], count)
    ).astype(np.float32)


def polygon(points, softness):
    image = Image.new('L', SIZE)
    ImageDraw.Draw(image).polygon([tuple(point * SCALE + ORIGIN) for point in curve(points, 520, True)], fill=255)
    return gaussian_filter(np.asarray(image, dtype=np.float32) / 255, softness)


def layer(color, alpha):
    return np.dstack((np.clip(color, 0, 1), np.clip(alpha, 0, 1))).astype(np.float32)


def img(value):
    return Image.fromarray(np.round(np.clip(value, 0, 1) * 255).astype(np.uint8), 'RGBA')


def premultiply(rgba):
    return np.dstack((rgba[..., :3] * rgba[..., 3, None], rgba[..., 3]))


def unpremultiply(rgba):
    alpha = rgba[..., 3, None]
    color = np.divide(rgba[..., :3], alpha, where=alpha > .0001, out=np.zeros_like(rgba[..., :3]))
    return np.concatenate((color, alpha), axis=-1)


def over(destination, source, opacity=1.):
    return source * opacity + destination * (1 - source[..., 3, None] * opacity)


def write_layer(name, rgba, quality=91):
    data = img(rgba)
    crop = data.getbbox()
    if not crop:
        raise ValueError(f'Empty layer: {name}')
    data.crop(crop).save(ASSETS / name, quality=quality, method=6, exact=False)
    left, top, right, bottom = crop
    return {'path': name, 'x': left, 'y': top, 'width': right-left, 'height': bottom-top}


def unpack_asset(clipped):
    with Image.open(ASSETS / clipped['path']) as source:
        image = Image.new('RGBA', SIZE)
        image.paste(source, (clipped['x'], clipped['y']))
    return np.asarray(image, dtype=np.float32) / 255


def isolate_wisp(centerline, rgb, soft):
    path = curve(centerline, 480)
    path *= SCALE
    path[:, :2] += ORIGIN
    distance, nearest = cKDTree(path[:, :2]).query(np.column_stack((X.ravel(),Y.ravel())))
    nearest = nearest.reshape(X.shape)
    distance = distance.reshape(X.shape)
    t = nearest.astype(np.float32)/(len(path)-1)
    radius = np.maximum(path[nearest,2], 2)
    envelope = smooth(0, .19, t) * (1 - smooth(.77, 1, t))
    ribbon = (1 - smooth(.16, 1.2, distance/radius)) * envelope
    detail = rgb-soft
    contrast = np.max(np.abs(detail), axis=2)
    bright = np.maximum(0, np.mean(detail, axis=2))
    source_x = (X - ORIGIN[0])/SCALE
    side = smooth(0, 54, source_x) * (1. - smooth(SOURCE_DIM[0]-54, SOURCE_DIM[0], source_x))
    alpha = ribbon * side * (.14 + .58*smooth(.015,.24,contrast) + .24*smooth(.07,.24,bright))
    # Deblend bright filaments and dark translucent folds from the opaque source plate.
    tint = rgb + np.clip(detail * .72, -.14, .17)
    return layer(tint, alpha)


def prepare(source):
    original = Image.open(source)
    if original.size != SOURCE_DIM:
        raise ValueError(f'Mask coordinates match {SOURCE_DIM}, received {original.size}')
    portrait = np.asarray(original.convert('RGB').resize(tuple(round(v*SCALE) for v in SOURCE_DIM), Image.Resampling.LANCZOS))
    # Extend the nearest source rows/columns for the softness calculation. The masks
    # still fade to zero before the opaque portrait's side edges.
    row = np.clip((Y - ORIGIN[1]).astype(int), 0, portrait.shape[0] - 1)
    col = np.clip((X - ORIGIN[0]).astype(int), 0, portrait.shape[1] - 1)
    rgb = portrait[row,col].astype(np.float32) / 255.
    soft = gaussian_filter(rgb, (25,25,0))
    x, y = (X-ORIGIN[0])/SCALE, (Y-ORIGIN[1])/SCALE

    head = polygon(regions.HEAD, 3.4)
    head *= 1 - smooth(761,854,y)
    torso = polygon(regions.TORSO, 7.)
    torso *= smooth(668,750,y) * (1-smooth(1040,1212,y+29*np.sin(x*.008)))
    side = 1 - .28 * smooth(1012,1180,y)
    torso *= side
    torso *= smooth(22,103,x) * (1 - smooth(969,1088,x))

    # A softly shaded overlap stays under the independently moving neck.
    neck = np.exp(-((x-571)/89.)**4) * smooth(702,738,y) * (1 - smooth(824,881,y))
    torso = np.maximum(torso, neck*.73)
    art_head = write_layer('head.webp', layer(rgb, head), 93)
    art_torso = write_layer('torso.webp', layer(rgb, torso), 93)
    detail = rgb - gaussian_filter(rgb,(4.2,4.2,0))
    highlight = smooth(.018,.15,np.mean(detail,axis=2)) * head
    ivory = np.array([.84,.78,.67],dtype=np.float32)
    art_light = write_layer('internal-light.webp', layer(rgb*.81+ivory*.19, highlight*.72))
    avatar = img(layer(rgb, head*(1-smooth(732,800,y)))).crop((290, 27, 610, 347))
    avatar.resize((144,144), Image.Resampling.LANCZOS).save(ASSETS/'avatar.webp',quality=91,method=6)
    wisps = []
    for index,(front,path,values) in enumerate(regions.AURA):
        dx,dy,period,offset,curl,stretch,opacity = values
        placed = write_layer(f'aura-{index+1:02d}.webp', isolate_wisp(path,rgb,soft), 88)
        pivot = [(start + end)*.5*SCALE + origin for start,end,origin in zip(path[0],path[-1],ORIGIN)]
        wisps.append({**placed,'front':front,'period':period,'offset':offset,
                      'xDrift':dx*SCALE,'yDrift':dy*SCALE,'curl':curl,'stretch':stretch,
                      'opacity':opacity,'pivot':pivot})
    return art_head, art_torso, art_light, wisps


def backdrop_groups(head, torso, light, wisps):
    blank = np.zeros((SIZE[1],SIZE[0],4),dtype=np.float32)
    rear = blank.copy()
    front = blank.copy()
    for wisp in wisps:
        canvas = front if wisp['front'] else rear
        canvas[:] = over(canvas, premultiply(unpack_asset(wisp)), wisp['opacity'])
    track_head = over(premultiply(unpack_asset(head)),premultiply(unpack_asset(light)),.28)
    track_torso = premultiply(unpack_asset(torso))
    still = over(over(over(rear,track_torso),track_head),front)
    return still, track_head, track_torso


class Clip:
    """An offline 2D composite with a separate curl and dissolve for each depth plane."""
    def __init__(self, head, torso, wisps):
        self.head = self.texture(head)
        self.torso = self.texture(torso)
        self.wisps = [(self.texture(premultiply(unpack_asset(w))),w) for w in wisps]
        self.y,self.x = np.mgrid[:CLIP[1],:CLIP[0]].astype(np.float32)
        self.cx = (ORIGIN[0] + PIVOT[0]*SCALE) * CLIP[0] / SIZE[0]
        self.cy = (ORIGIN[1] + PIVOT[1]*SCALE) * CLIP[1] / SIZE[1]

    @staticmethod
    def texture(premultiplied):
        resized = img(unpremultiply(premultiplied)).resize(CLIP,Image.Resampling.LANCZOS)
        return premultiply(np.asarray(resized,dtype=np.float32)/255.)

    def curl(self, texture, time, delay, slip, cloth):
        twist = smooth(delay, .46+delay*.35, time)
        contract = smooth(.33+delay*.4, .69, time)
        shrink = smooth(.61, .96, time)
        if twist < .0001:
            return texture
        x = (self.x-self.cx)/((1-.38*contract)*(1-.92*shrink))
        y = (self.y-self.cy)/((1-.49*contract)*(1-.91*shrink))
        radius = np.hypot(x,y)
        angle = twist * (.85 + np.minimum(1.25, radius/132)*1.17 + slip) + .92*shrink
        angle += .30 * twist * np.sin(radius/48 + slip)
        x_in = x*np.cos(angle) + y*np.sin(angle)
        y_in = y*np.cos(angle) - x*np.sin(angle)
        # Shear through the lower chest first, then unwrap the neck and upper glass.
        x_in += cloth * contract * (y_in/80)**2 * 12 * np.tanh(y_in/55)
        y_in += cloth * np.sin(x_in/64 + 4*twist) * twist * 9
        x0, y0 = self.cx+x_in, self.cy+y_in
        frame = np.stack([map_coordinates(texture[...,channel],(y0,x0),order=1,mode='constant',cval=0)
                          for channel in range(4)],axis=2)
        dissolving = smooth(.30,.83,time) * smooth(self.cy-14,self.cy+67,y0)
        glints = .38+.62*np.sin(y0*.16+x0*.087-time*11+slip*.8)**6
        frame *= (1 - dissolving*(1-glints)*.91)[...,None]
        frame *= (1 - smooth(.87,.995,time))
        return frame

    def render(self, frame_index):
        time = frame_index/(FRAMES-1)
        result=np.zeros((CLIP[1],CLIP[0],4),np.float32)
        for index,(texture,wisp) in enumerate(self.wisps):
            if not wisp['front']:
                result=over(result,self.curl(texture,time,.045+(index%4)*.018,.27*(-1)**index, .9),wisp['opacity'])
        result=over(result,self.curl(self.torso,time,.072,.42,1.4))
        nod = math.sin(math.pi*min(1,time/.135))
        head = self.head
        if nod > .001:
            x0 = self.x + (self.y-self.cy) * nod * .032
            y0 = self.y - (self.x-self.cx) * nod * .032 - nod * 3.4
            head = np.stack([map_coordinates(head[...,channel],(y0,x0),order=1,mode='constant',cval=0)
                             for channel in range(4)],axis=2)
        result=over(result,self.curl(head,time,.12,-.23,.56))
        for index,(texture,wisp) in enumerate(self.wisps):
            if wisp['front']:
                result=over(result,self.curl(texture,time,.043+(index%4)*.025,.24*(-1)**index,1.3),wisp['opacity'])

        # The last light resolves over the live tour orb, so its exact CSS size is retained at each viewport.
        radius = np.hypot(self.x-self.cx,self.y-self.cy)
        peak = smooth(.48,.84,time)*(1-smooth(.89,.997,time))
        glow = np.exp(-(radius/(19-7*time))**2) * peak * .73
        ivory=np.broadcast_to(np.array([.96,.89,.75],dtype=np.float32),(*glow.shape,3))
        result=over(result,premultiply(layer(ivory,glow)))
        return img(unpremultiply(result))

    def export(self, frames_dir):
        cols, rows = 4, 3
        layout = []
        if frames_dir:
            frames_dir.mkdir(parents=True,exist_ok=True)
        for start in range(0,FRAMES,cols*rows):
            count=min(cols*rows,FRAMES-start)
            used_rows=math.ceil(count/cols)
            sheet=Image.new('RGBA',(CLIP[0]*cols, CLIP[1]*used_rows))
            for offset in range(count):
                frame=self.render(start+offset)
                sheet.paste(frame,((offset%cols)*CLIP[0],(offset//cols)*CLIP[1]))
                if frames_dir:
                    frame.save(frames_dir/f'frame-{start+offset:03d}.png')
            name=f'transition-{len(layout)+1:02d}.webp'
            sheet.save(ASSETS / name,quality=86,method=6,alpha_quality=94)
            layout.append({'path':name,'columns':cols,'rows':used_rows,'frames':count})
        return layout


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('--frames',type=Path)
    args=parser.parse_args()
    ASSETS.mkdir(parents=True,exist_ok=True)
    MANIFEST.parent.mkdir(parents=True,exist_ok=True)
    head,torso,light,wisps=prepare(args.source)
    still,track_head,track_torso=backdrop_groups(head,torso,light,wisps)
    fallback=write_layer('still.webp',unpremultiply(still),93)
    layout=Clip(track_head,track_torso,wisps).export(args.frames)
    def anchor(point):
        return [v*SCALE+origin for v,origin in zip(point,ORIGIN)]
    manifest={'width':SIZE[0],'height':SIZE[1],
              'neckPivot':anchor((563,769)),'shoulderPivot':anchor((561,1090)),
              'orbAnchor':anchor(PIVOT),'avatar':'avatar.webp',
              'fallback':fallback,'head':head,'shoulders':torso,'internalLight':light,'aura':wisps,
              'transition':{'width':CLIP[0],'height':CLIP[1],'fps':FPS,'sheets':layout,'orbFrame':ORB_FRAME}}
    MANIFEST.write_text(json.dumps(manifest,indent=2)+'\n')
    print('Source SHA-256',hashlib.sha256(args.source.read_bytes()).hexdigest())
    print('Artwork, still and transition sheets',sum(f.stat().st_size for f in ASSETS.glob('*.webp')),'bytes')


if __name__ == '__main__':
    main()
