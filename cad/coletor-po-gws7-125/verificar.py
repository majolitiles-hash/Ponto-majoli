import math, sys, numpy as np
from manifold3d import Manifold
from coletor import build, P, parse_args

def run(P, modo="corte"):
    print(f"===== MODO: {modo} =====")
    parts, g = build(P, modo)
    sh, du, ring, ad = parts["coletor"], parts["duto"], parts["anel"], parts["adaptador_montado"]
    R = []
    ok = lambda n, c, v="": R.append((n, bool(c), v))
    for n in ("coletor", "duto", "anel", "adaptador"):
        m = parts[n]
        ok(f"{n}: 1 sólido válido", len(m.decompose()) == 1 and m.status().name == "NoError", f"{m.volume()/1000:.1f} cm³")
    blade = Manifold.cylinder(g["tool1"] - g["tool0"], P["R_blade"], P["R_blade"], 256).translate([0, 0, g["tool0"]])
    allp = sh + du + ring
    ok("folga disco/prato -> qualquer peça >= 3 mm", allp.min_gap(blade, 20) >= 3.0, f"{allp.min_gap(blade, 20):.2f} mm")
    path = Manifold.cylinder(80, P["R_blade"] + 0.5, P["R_blade"] + 0.5, 256).translate([0, 0, g["tool1"] - 80])
    ok("disco/prato sai pela frente sem desmontar nada", (allp ^ path).volume() < 1e-3)
    pairs = [("coletor", "duto"), ("coletor", "anel"), ("duto", "anel"), ("duto", "adaptador_montado"), ("coletor", "adaptador_montado")]
    for a, b in pairs:
        v = (parts[a] ^ parts[b]).volume()
        ok(f"sem sobreposição {a} x {b}", v < 0.01, f"{v:.3f} mm³")
    ok("coletor todo abaixo da face Pt (base plana)", sh.bounding_box()[5] <= g["Pt"] + 1e-6)
    ok("duto todo acima da face Pt (base plana)", du.bounding_box()[2] >= g["Pt"] - 1e-6)
    ok("anel encosta na face da cabeça", abs(ring.bounding_box()[5] - P["D_sb"]) < 1e-6)
    # envelope da máquina (estimado: cabeça = caixa, motor = cilindro)
    hw, D = P["head_halfw"], P["D_sb"]
    head = Manifold.cube([2 * hw, 90, 80]).translate([-hw, -45, D])
    mr = P["motor_d"] / 2
    motor = Manifold.cylinder(300, mr, mr, 96).rotate([90, 0, 0]).translate([0, -40, P["motor_zb"] + mr])
    mach = head + motor
    gap = (du + ad).min_gap(mach, 30)
    ok("duto/adaptador não colidem com cabeça/motor (folga >= 2 mm)", gap >= 2.0, f"folga {gap:.1f} mm")
    # área de passagem ao longo do duto
    port = math.pi * P["duct_ri"] ** 2
    rot_du, rot_ad = du.rotate([90, 0, 0]), ad.rotate([90, 0, 0])
    y_tip = P["y_end"] - P["spig_len"]
    def parea(poly): x, y = poly[:, 0], poly[:, 1]; return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)
    areas = []
    for y in [-60, -70, -85, -100, -115, -125, -140, -150, -165]:
        rot = rot_du if y > y_tip else rot_ad   # quem forma a parede do canal nessa altura
        polys = [np.asarray(q) for q in rot.slice(y).to_polygons()]
        pa = [parea(q) for q in polys]
        areas.append((y, (max(pa) - sum(pa)) if pa else 0.0))   # ar = contorno externo - material
    mn = min(a for _, a in areas)
    ok("área de passagem do duto >= 95% do bocal Ø29", mn >= 0.95 * port, f"mín {mn:.0f} / {port:.0f} mm²")
    for n, c, v in R: print(("OK    " if c else "FALHA ") + n, v)
    print("áreas (y, mm²):", [(y, round(a)) for y, a in areas])
    print("RESULTADO:", "TUDO OK" if all(c for _, c, _ in R) else "HÁ FALHAS")
    return parts, g

if __name__ == "__main__":
    parse_args(sys.argv[1:])
    run(P, "corte"); run(P, "polimento")
