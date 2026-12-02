#!/usr/bin/env python3
"""Bake a fixed-camera Schwarzschild disk lookup; no ray integration in the browser.

Units: Schwarzschild radius = 1. Null orbits obey u'' = 1.5*u*u - u,
where u=1/r and the derivative is with respect to angle in the ray's plane.
This is an original compact numerical implementation of that standard equation.
Reference: https://ebruneton.github.io/black_hole_shader/paper.pdf, section 3.3.

Rebuild from the repository root with:
    python tools/generate_bh_lensing.py
Requires numpy and Pillow for this offline build only; the website uses neither.

The camera is static at r=30, 0.10 radians above an opaque, infinitely thin disk.
RGBA lookup: R/G = uint16 radius normalized over [INNER, OUTER], high byte first;
B = floor(azimuth/(2*pi)*256); A = 255 emitting hit, 1 captured, 0 escaped.
Emitting texels have full alpha. Use nearest sampling, then periodic material UVs.
The first emitting intersection is retained; the disk blocks later intersections.
Higher-order images arise naturally when earlier plane crossings miss the disk.
"""
from pathlib import Path
import argparse
import json
import math
import time

import numpy as np
from PIL import Image, ImageFilter

INNER = 3.05
OUTER = 10.5
DISTANCE = 30.0
ELEVATION = 0.10
WORLD_HEIGHT = 11.0


def smoothstep(a, b, value):
    q = np.clip((value - a) / (b - a), 0, 1)
    return q*q*(3-2*q)


def bake(width, height, dphi):
    # x/y are distances on the image plane through the origin; y is up.
    world_width = WORLD_HEIGHT * width/height
    xx, yy = np.meshgrid((np.arange(width)+.5)/width*world_width-world_width/2,
                         WORLD_HEIGHT/2-(np.arange(height)+.5)/height*WORLD_HEIGHT)
    x, y = xx.ravel(), yy.ravel()
    rho = np.hypot(x, y)
    sine, cosine = math.sin(ELEVATION), math.cos(ELEVATION)
    tx = x/np.maximum(rho, 1e-12)
    ty = y/np.maximum(rho, 1e-12)*cosine
    tz = -y/np.maximum(rho, 1e-12)*sine
    impact = DISTANCE * rho/np.sqrt(DISTANCE**2+rho*rho) / math.sqrt(1-1/DISTANCE)
    energy2 = 1/np.maximum(impact, 1e-12)**2
    u = np.full(x.shape, 1/DISTANCE)
    velocity = np.sqrt(np.maximum(0, energy2-u*u+u*u*u))
    # y(phi)=sin(elevation)*cos(phi)+t_y*sin(phi): all plane crossings are exact.
    next_crossing = np.mod(np.arctan2(-sine, ty), np.pi)
    next_crossing[next_crossing < 1e-10] += np.pi
    active = rho > 1e-10
    status = np.zeros(x.shape, np.uint8)
    status[~active] = 1
    radius = np.zeros(x.shape)
    azimuth = np.zeros(x.shape)
    redshift = np.ones(x.shape)
    hit_angle = np.zeros(x.shape)
    phi = 0.0
    for _ in range(math.ceil(3*np.pi/dphi)):
        indexes = np.flatnonzero(active)
        if not len(indexes):
            break
        old_u, old_v = u[indexes], velocity[indexes]
        # RK4, advancing both u and du/dphi; no first-order turning-point shortcut.
        k1u = old_v
        k1v = 1.5*old_u*old_u-old_u
        midu = old_u+dphi*k1u/2
        k2u = old_v+dphi*k1v/2
        k2v = 1.5*midu*midu-midu
        midu = old_u+dphi*k2u/2
        k3u = old_v+dphi*k2v/2
        k3v = 1.5*midu*midu-midu
        endu = old_u+dphi*k3u
        k4u = old_v+dphi*k3v
        k4v = 1.5*endu*endu-endu
        new_u = old_u+dphi*(k1u+2*k2u+2*k3u+k4u)/6
        new_v = old_v+dphi*(k1v+2*k2v+2*k3v+k4v)/6
        u[indexes], velocity[indexes] = new_u, new_v
        crossed = next_crossing[indexes] <= phi+dphi
        cross_indexes = indexes[crossed]
        if len(cross_indexes):
            fraction = (next_crossing[cross_indexes]-phi)/dphi
            cross_u = old_u[crossed]+fraction*(new_u[crossed]-old_u[crossed])
            cross_v = old_v[crossed]+fraction*(new_v[crossed]-old_v[crossed])
            radii = 1/np.maximum(cross_u, 1e-12)
            emits = (cross_u > 0) & (radii >= INNER) & (radii <= OUTER)
            hits = cross_indexes[emits]
            if len(hits):
                angle = next_crossing[hits]
                cu, cv, rad = cross_u[emits], cross_v[emits], radii[emits]
                cs, sn = np.cos(angle), np.sin(angle)
                nx = tx[hits]*sn
                nz = cosine*cs+tz[hits]*sn
                radius[hits] = rad
                azimuth[hits] = np.mod(np.arctan2(nz,nx),2*np.pi)
                hit_angle[hits] = angle
                # Local static-observer tangent; photons travel back toward the camera.
                tangent_x = tx[hits]*cs
                tangent_z = -cosine*sn+tz[hits]*cs
                tangent_norm = np.sqrt((cv/(cu*cu*np.sqrt(1-cu)))**2+(1/cu)**2)
                emission_cos = -(-nz*tangent_x+nx*tangent_z)/(cu*tangent_norm)
                beta = np.sqrt(1/(2*(rad-1)))
                gamma = 1/np.sqrt(1-beta*beta)
                redshift[hits] = np.sqrt((1-cu)/(1-1/DISTANCE))/(gamma*(1-beta*emission_cos))
                status[hits] = 255
                active[hits] = False
            next_crossing[cross_indexes] += np.pi
        captured = indexes[(new_u >= 1/1.03) & active[indexes]]
        escaped = indexes[(new_u <= 0) & active[indexes]]
        status[captured] = 1
        active[captured] = False
        active[escaped] = False
        phi += dphi
    # Extremely near-critical unresolved rays are part of the visually subpixel shadow edge.
    status[active] = 1
    hit = status == 255
    rgba = np.zeros((len(x),4),np.uint8)
    encoded = np.round(np.clip((radius-INNER)/(OUTER-INNER),0,1)*65535).astype(np.uint16)
    rgba[hit,0] = (encoded[hit] >> 8).astype(np.uint8)
    rgba[hit,1] = (encoded[hit] & 255).astype(np.uint8)
    rgba[hit,2] = np.floor(azimuth[hit]/(2*np.pi)*256).astype(np.uint8)
    rgba[:,3] = status

    # Preview is illustrative shading, not a physically calibrated plasma simulation.
    intensity = np.zeros(len(x))
    r = radius[hit]
    intensity[hit] = (4/r)**1.7 * smoothstep(INNER,INNER+.4,r) * (1-smoothstep(10.0,OUTER,r)) * np.clip(redshift[hit]**3,.15,3.5)
    angle = azimuth[hit]
    streaks = .63+.18*np.sin(29*np.log(r)+3*angle)+.12*np.sin(73*np.log(r)-7*angle)+.07*np.sin(135*np.log(r)+11*angle)
    intensity[hit] *= np.clip(streaks,.15,1.0)
    grayscale = (255*(1-np.exp(-intensity*1.7))).astype(np.uint8).reshape(height,width)
    warm = np.zeros((len(x),3))
    warm[:,0] = 1-np.exp(-intensity*2.4)
    warm[:,1] = 1-np.exp(-intensity*1.15)
    warm[:,2] = 1-np.exp(-intensity*.39)
    warm = np.clip(warm*255,0,255).astype(np.uint8).reshape(height,width,3)
    preview = Image.fromarray(warm,'RGB')
    # Restrained broad bloom makes the narrow secondary image legible at banner size.
    bloom = np.asarray(preview.filter(ImageFilter.GaussianBlur(3)),dtype=np.float32)
    preview = Image.fromarray(np.clip(np.asarray(preview,dtype=np.float32)+bloom*.3,0,255).astype(np.uint8))
    metadata = {'width':width,'height':height,'world_width':world_width,'world_height':WORLD_HEIGHT,
                'camera_radius':DISTANCE,'camera_elevation_radians':ELEVATION,'inner_radius':INNER,'outer_radius':OUTER,
                'step_radians':dphi,'emitting_pixels':int(hit.sum()),'captured_pixels':int((status==1).sum()),
                'higher_order_emitting_pixels':int(((hit_angle>np.pi)&hit).sum()),'unresolved_pixels':int(active.sum()),
                'radius_decode':'inner_radius + ((R*256+G)/65535)*(outer_radius-inner_radius)',
                'azimuth_decode':'2*pi*(B+0.5)/256', 'alpha':'0=escape; 1=captured; 255=first emitting disk hit',
                'sampling':'NEAREST; UV x left-to-right, y top-to-bottom. GPU upload flip choice must match vertex UVs.'}
    return Image.fromarray(rgba.reshape(height,width,4),'RGBA'), Image.fromarray(grayscale,'L'), preview, metadata


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--width',type=int,default=512)
    parser.add_argument('--height',type=int,default=256)
    parser.add_argument('--step',type=float,default=.008)
    parser.add_argument('--output',type=Path,default=Path(__file__).resolve().parent.parent)
    parser.add_argument('--preview',action='store_true',help='Also save reference preview and metadata files')
    args=parser.parse_args()
    started=time.perf_counter()
    lookup,gray,preview,meta=bake(args.width,args.height,args.step)
    args.output.mkdir(parents=True,exist_ok=True)
    lookup.save(args.output/'bh-lensing.png',optimize=True)
    if args.preview:
        gray.save(args.output/'lens-gray.png',optimize=True)
        preview.save(args.output/'lens-preview.png',optimize=True)
    meta['map_bytes']=(args.output/'bh-lensing.png').stat().st_size
    meta['generation_seconds']=round(time.perf_counter()-started,3)
    if args.preview:
        (args.output/'lens-map.json').write_text(json.dumps(meta,indent=2)+'\n')
    print(json.dumps(meta,indent=2))


if __name__=='__main__':
    main()
