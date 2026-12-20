import math, numpy as np
from manifold3d import Manifold
from coletor import build, P, to_tm, parse_args

def check(P, verbose=True):
    body, ring, g = build(P)
    R = []
    def ok(name, cond, val=""):
        R.append((name, bool(cond), val))
    ok("coletor: 1 sólido válido", len(body.decompose()) == 1 and body.status().name == 'NoError', f"vol={body.volume()/1000:.1f} cm³")
    ok("anel: 1 sólido válido", len(ring.decompose()) == 1, f"vol={ring.volume()/1000:.1f} cm³")
    blade = Manifold.cylinder(P['bt'], P['R_blade'], P['R_blade'], 256).translate([0, 0, -P['bt']])
    gap = body.min_gap(blade, 20)
    ok("folga mínima coletor-disco >= 3 mm", gap >= 3.0, f"{gap:.2f} mm")
    path = Manifold.cylinder(80, P['R_blade'] + 0.5, P['R_blade'] + 0.5, 256).translate([0, 0, -80])
    v = (body ^ path).volume()
    ok("disco sai pela frente sem desmontar coletor", v < 1e-3, f"interferência {v:.3f} mm³")
    ov = (body ^ ring).volume()
    ok("anel x coletor sem sobreposição", ov < 1e-3, f"{ov:.3f} mm³")
    bb = body.bounding_box()
    ok("coletor não passa da face da placa (imprime deitado, sem bater na cabeça)", bb[5] <= g['Pt'] + 1e-6, f"zmax={bb[5]:.2f} Pt={g['Pt']:.2f}")
    rb = ring.bounding_box()
    ok("anel encosta na face da cabeça (D_sb)", abs(rb[5] - P['D_sb']) < 1e-6, f"zmax={rb[5]:.2f}")
    # colisão com motor: prisma |x|<head_halfw, y<-30, z>Pt-? (motor acima da placa) -> coletor só até Pt
    motor = Manifold.cube([2*P['head_halfw'], 300, 100]).translate([-P['head_halfw'], -330, g['Pt'] + 0.01])
    ok("sem colisão com envelope do motor", (body ^ motor).volume() < 1e-3)
    # áreas de passagem ao longo do canal (cortes perpendiculares a y)
    inner_area = []
    for y in [-10, -30, -46, -60, -75, -85, -100, -118, -140]:
        # sólido "ar" = caixa delimitada menos coletor, área do corte dentro do envelope do duto
        sl = body.rotate([90, 0, 0])  # y -> z
        # corte por plano: área do furo = área do envelope convexo do corte - área de material
        cs = body.slice(0) if False else None
        inner_area.append(y)
    port_area = math.pi * P['duct_ri']**2
    for name, c, val in R:
        if verbose: print(("OK  " if c else "FALHA ") + name, val)
    return all(c for _, c, _ in R), body, ring, g

if __name__ == "__main__":
    import sys; parse_args(sys.argv[1:])
    good, body, ring, g = check(P)
    print("\nSeções do canal (área de ar fechada, mm²) — bocal Ø29 = %.0f mm²" % (math.pi*14.5**2))
    rot = body.rotate([90, 0, 0])   # y -> z  (z' = y)
    def parea(poly):
        x, y = poly[:,0], poly[:,1]
        return 0.5*np.sum(x*np.roll(y,-1)-np.roll(x,-1)*y)
    for y in [-5, -25, -45, -50, -60, -75, -90, -110, -130]:
        polys = [np.asarray(p) for p in rot.slice(y).to_polygons()]
        holes = sum(-parea(p) for p in polys if parea(p) < 0)
        print(f"  y={y:5d}: {holes:6.0f}")
    print("\nRESULTADO:", "TUDO OK" if good else "HÁ FALHAS")
