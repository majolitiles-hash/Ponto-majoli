"""
Coletor de pó (shroud) v2 para rebarbadora Bosch GWS 7-125, disco 125 mm.
Modelo paramétrico (manifold3d). Unidades: mm.

Referencial destro (montagem):
  y -> frente (nariz da máquina), -y -> punho/motor
  z -> para a máquina. Face TRASEIRA do disco em z=0; disco ocupa z em [-bt, 0].
  Visto do lado da porca o disco gira ANTI-horário (conferir seta na cabeça!).
  O duto fica em x>0, atrás da placa (lado da máquina), ao lado do motor — como no original.

Peças:
  coletor.stl   placa + parede + defletor           (imprime com a face da máquina na mesa)
  duto.stl      captação + tubo + bocal c/ friso     (imprime com a base plana na mesa)
  anel.stl      abraçadeira do colar do veio         (flange na mesa)
  adaptador.stl adaptador giratório p/ mangueira    (em pé, boca de encaixe na mesa)
"""
import math, sys, json
import numpy as np
from manifold3d import Manifold, CrossSection
import trimesh

P = dict(
    # ============ MEDIR NA SUA MÁQUINA (valores atuais = estimativa) ============
    D_c   = 43.0,   # Ø do colar do veio — MEDIDO 43,00 (3 posições)
    D_sb  = 20.0,   # face da cabeça (encosto do colar) -> face traseira do disco montado
    L_col = 14.0,   # comprimento útil do colar — MEDIDO 14 (sem rasgo de codificação)
    head_halfw = 37.75, # metade da largura da cabeça — MEDIDO 75,5 total, simétrica
    motor_d    = 62.0,  # Ø do corpo do motor logo atrás da cabeça
    motor_zb   = 30.0,  # face traseira do disco -> parte de baixo do corpo do motor
    bt    = 2.4,    # espessura do disco no aro
    D_hp  = 45.0,   # [POLIMENTO] face da cabeça -> face de trabalho da lixa montada no prato <-- MEDIR
    backer_t = 15.0,# [POLIMENTO] espessura do prato+lixa na borda (Ø125)               <-- MEDIR
    # ============ projeto ============
    R_blade = 57.5,   # disco de corte Ø115 (informado)
    R_pad   = 50.0,   # prato + lixa Ø100 (informado)
    clr_r   = 5.0,
    t       = 2.4,
    plate_t = 3.5,
    L_ring  = 12.0,
    flange_t= 4.0,
    open_from = 70.0, open_to = 180.0,  # setor aberto (graus, anti-horário a partir de +x)
    front_ext = 9.0,  # parede passa 9 mm além da face do disco
    lip_in    = 3.5,  # lábio dobra 3.5 mm p/ dentro (R_lip = disco + 1.5)
    duct_x  = 55.0,
    duct_ri = 14.5,   # Ø29 interno
    duct_ro = 17.5,
    open_x0 = 42.0, open_y0 = 0.0,    # janela de captação na placa (x>=open_x0, y<=open_y0, r<R_i)
    plen_h  = 16.0,   # altura interna da câmara sobre a janela
    y_round = -85.0, y_end = -118.0, spig_len = 28.0,
    # polimento
    pol_open_from = 55.0, pol_open_to = 125.0,  # abertura de 70° no nariz p/ trabalhar a borda/bisel
    pol_recess = 2.0,  # saia fica 2 mm atrás da face da lixa
    pol_lip_gap = 3.3,  # lábio do polimento fecha até 3 mm do prato (vira câmara anelar acima)
)
SCREWS = [(55.0, 9.0), (18.0, -52.0), (37.0, -28.0)]   # M3 coletor<->duto


def geo_of(p, modo="corte"):
    Pt = p.D_sb - p.L_ring
    R_i = p.R_blade + p.clr_r
    if modo == "corte":
        lip = p.lip_in
        z_f = -p.bt - p.front_ext
        z_end = z_f - lip - 0.8
        tool = (-p.bt, 0.0)                          # disco: faixa z ocupada
        tool_r = p.R_blade
    else:
        lip = R_i - (p.R_pad + p.pol_lip_gap)
        z_pad = p.D_sb - p.D_hp                      # face de trabalho da lixa
        z_end = z_pad + p.pol_recess
        z_f = z_end + lip + 0.8
        tool = (z_pad, z_pad + p.backer_t)
        tool_r = p.R_pad
    return dict(Pt=Pt, Pb=Pt - p.plate_t, R_i=R_i, R_o=R_i + p.t, R_lip=R_i - lip, lip=lip,
                z_f=z_f, z_end=z_end, zc=Pt + 19.0, tool0=tool[0], tool1=tool[1], tool_r=tool_r,
                r_bolt=p.D_c / 2 + 0.15 + 8.25, fl_r=p.D_c / 2 + 0.15 + 12.75)


def build(P, modo="corte"):
    p = type("p", (), P)
    g = geo_of(p, modo)
    Pt, Pb, R_i, R_o, R_lip, z_f, z_end, zc = (g[k] for k in ("Pt", "Pb", "R_i", "R_o", "R_lip", "z_f", "z_end", "zc"))
    SEG = 180
    assert Pb >= 3.0, f"folga placa-disco {Pb:.1f} < 3 mm: reduza L_ring ou confira D_sb"

    def cyl(r, z0, z1, r2=None, seg=SEG):
        return Manifold.cylinder(z1 - z0, r, r if r2 is None else r2, seg).translate([0, 0, z0])
    def box(x0, x1, y0, y1, z0, z1):
        return Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])
    def sector(a0, a1, z0, z1, r=300):
        a0, a1 = math.radians(a0), math.radians(a1)
        pts = [(0, 0)] + [(r * math.cos(a0 + (a1 - a0) * k / 48), r * math.sin(a0 + (a1 - a0) * k / 48)) for k in range(49)]
        return CrossSection([pts]).extrude(z1 - z0).translate([0, 0, z0])

    # ======================= COLETOR (z <= Pt) =======================
    outer = cyl(R_o, z_end, Pt)
    inner = Manifold.batch_boolean([
        cyl(R_i, z_f, Pb),
        cyl(R_lip, z_f - g["lip"], z_f + 0.01, R_i + 0.01),    # lábio chanfrado 45° (imprime sem suporte)
        cyl(R_lip, z_end - 1, z_f - g["lip"] + 0.01)], 0)
    sh = outer - inner
    # setor aberto
    of, ot = (p.open_from, p.open_to) if modo == "corte" else (p.pol_open_from, p.pol_open_to)
    sh = sh - (sector(of, ot, -100, 100) - cyl(g["fl_r"] + 2.0, -101, 101))
    # janela de captação na placa
    win = box(p.open_x0, 200, -200, p.open_y0, Pb - 1, Pt + 1) ^ cyl(R_i - 0.01, Pb - 1, Pt + 1)
    # boca em funil: janela abre 2.5 mm a 45° no lado do disco (imprime sem suporte)
    fl = 2.5
    funnel = Manifold.batch_hull([box(p.open_x0, 200, -200, p.open_y0, Pt - 0.01, Pt + 1),
                                  box(p.open_x0 - fl, 200, -200, p.open_y0 + fl, Pb - 1, Pb - 1 + 0.01)]) ^ cyl(R_i - 0.01, Pb - 1.5, Pt + 1)
    sh = sh - win - (funnel ^ box(-300, 300, -300, 300, Pb - 1, Pt - 1.0))
    # defletor ("dente") logo após a janela: rampa na zona frontal + barreira até a placa
    tr = g["tool_r"]
    rr0 = tr + 2.0 if modo == "corte" else tr + 3.6      # zona frontal (na frente do disco) / prato
    rr_up = tr + 3.7                                      # zona ao lado do disco/prato: >= 3 mm de folga
    rr1 = R_i + 0.5
    zt = -5.5 if modo == "corte" else z_end + 0.4 * (Pb - z_end)
    def plank(a, z0, z1, r0):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        return Manifold.batch_hull([Manifold.cube([0.01, 0.01, z1 - z0]).translate([r * c, r * s, z0]) for r in (r0, rr1)])
    ramp = Manifold.batch_hull([plank(-46, z_end, z_end + 0.3, rr0), plank(-56, z_end, zt, rr0)])
    dam = Manifold.batch_hull([plank(-56, z_end, zt, rr0), plank(-60, z_end, zt, rr0)]) + \
          Manifold.batch_hull([plank(-56, zt, Pb + 0.2, rr_up), plank(-60, zt, Pb + 0.2, rr_up)])
    sh = sh + ((ramp + dam) ^ cyl(R_i + 0.3, z_end, Pt))
    # furo central + furos do anel (escareados do lado do disco)
    sh = sh - cyl(p.D_c / 2 + 1.0, -50, 50)
    holes = []
    rb = g["r_bolt"]
    pts_ring = [(rb * math.cos(math.radians(45 + 90 * k)), rb * math.sin(math.radians(45 + 90 * k))) for k in range(4)]
    for (x, y) in pts_ring + SCREWS:
        holes.append(cyl(1.7, Pb - 1, Pt + 1, seg=32).translate([x, y, 0]))
        holes.append(cyl(1.7, Pb - 0.01, Pb + 1.75, 3.45, seg=32).translate([x, y, 0]))
    sh = sh - Manifold.batch_boolean(holes, 0)

    # ======================= DUTO (z >= Pt) =======================
    def slab_y(shape2d_pts, y):  # polígono no plano XZ extrudado 0.1 em y
        cs = CrossSection([shape2d_pts])
        return cs.extrude(0.1).rotate([90, 0, 0]).translate([0, y + 0.05, 0])
    def circ_pts(xc, z, r, n=72):
        return [(xc + r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    def D_sec(r, floor_z, tip, y):
        # círculo + base plana (assenta na mesa) + topo em gota truncada (imprime sem suporte)
        c = circ_pts(p.duct_x, zc, r)
        base = [(p.duct_x - r, floor_z), (p.duct_x + r, floor_z)]
        h = max(r * math.sqrt(2) - tip, 0.5)
        top = [(p.duct_x - h, zc + tip), (p.duct_x + h, zc + tip)]
        return Manifold.batch_hull([slab_y(c, y), slab_y(base + [(p.duct_x, floor_z + 0.1)], y), slab_y(top + [(p.duct_x, zc + tip - 0.1)], y)])

    x0, x1, y0, y1 = p.open_x0, R_i, -52.0, p.open_y0
    o_plen = box(x0 - p.t, x1 + p.t, y0 - p.t, y1 + p.t, Pt, Pt + p.plen_h + p.t)
    i_plen = box(x0, x1, y0, y1, Pt + p.t, Pt + p.plen_h)
    o_D = lambda y: D_sec(p.duct_ro, Pt, p.duct_ro + 2.0, y)
    i_D = lambda y: D_sec(p.duct_ri, Pt + p.t, p.duct_ri + 2.0, y)
    flange = Manifold.batch_hull([cyl(5.0, Pt, Pt + p.flange_t, seg=32).translate([x, y, 0]) for x, y in SCREWS] +
                                 [box(x0 - 3, x1 + 3, y0, y1 + 3, Pt, Pt + p.flange_t)])
    flange = (flange ^ cyl(R_o, Pt, Pt + p.flange_t)) - cyl(g["fl_r"] + 1.0, Pt - 1, Pt + 10)
    du_o = Manifold.batch_boolean([o_plen, flange,
                                   Manifold.batch_hull([o_plen, o_D(p.y_round)]),
                                   Manifold.batch_hull([o_D(p.y_round), o_D(p.y_end)])], 0)
    du_i = Manifold.batch_boolean([i_plen,
                                   Manifold.batch_hull([i_plen, i_D(p.y_round)]),
                                   Manifold.batch_hull([i_D(p.y_round), i_D(p.y_end - 1)]),
                                   win ^ box(-300, 300, -300, 300, Pt - 1, Pt + p.t + 1)], 0)
    # bocal (espiga) Ø38 c/ friso p/ o adaptador giratório
    ys = p.y_end
    def ring_y(r, ya, yb, r2=None):
        return Manifold.cylinder(ya - yb, r, r if r2 is None else r2, 128).rotate([90, 0, 0]).translate([p.duct_x, ya, zc])
    spig = ring_y(19.0, ys, ys - p.spig_len + 1) + ring_y(19.0, ys - p.spig_len + 1, ys - p.spig_len, 18.0) \
        + ring_y(19.0, ys - 6.0, ys - 7.2, 20.2) + ring_y(20.2, ys - 7.2, ys - 8.8) + ring_y(20.2, ys - 8.8, ys - 10.0, 19.0)
    def tear(r, tip, y):   # furo em gota truncada (teto imprime sem suporte)
        h = max(r * math.sqrt(2) - tip, 0.5)
        return Manifold.batch_hull([slab_y(circ_pts(p.duct_x, zc, r), y),
                                    slab_y([(p.duct_x - h, zc + tip), (p.duct_x + h, zc + tip), (p.duct_x, zc + tip - 0.1)], y)])
    spig_bore = Manifold.batch_hull([tear(p.duct_ri, 16.5, ys + 1), tear(p.duct_ri, 16.5, ys - p.spig_len - 1)])
    du = (du_o + spig) - du_i - spig_bore
    du = du ^ box(-300, 300, -300, 300, Pt, 300)                     # base 100% plana
    nuts = []
    for x, y in SCREWS:
        nuts.append(cyl(1.7, Pt - 1, Pt + 20, seg=32).translate([x, y, 0]))
        nuts.append(Manifold.cylinder(20, 3.3, 3.3, 6).translate([x, y, Pt + p.flange_t - 2.6]))  # porca M3
    du = du - Manifold.batch_boolean(nuts, 0)

    # ======================= ANEL (abraçadeira) =======================
    bore = p.D_c / 2 + 0.15
    sl_ro = bore + 4.0
    fl_r = g["fl_r"]
    ring = cyl(fl_r, Pt, Pt + p.flange_t) + cyl(sl_ro, Pt, p.D_sb)
    ear_ang = 90.0
    ring = ring + box(sl_ro - 3, sl_ro + 12, -8, 8, Pt, p.D_sb).rotate([0, 0, ear_ang])
    ring = ring - cyl(bore, Pt - 1, p.D_sb + 1)
    ring = ring - box(bore - 5, fl_r + 20, -1.25, 1.25, Pt - 1, p.D_sb + 1).rotate([0, 0, ear_ang])
    zm = (Pt + p.D_sb) / 2
    m5 = Manifold.cylinder(40, 2.75, 2.75, 48, center=True).rotate([90, 0, 0]).translate([sl_ro + 5, 0, zm])
    nut5 = Manifold.cylinder(4.6, 4.75, 4.75, 6).rotate([-90, 0, 0]).translate([sl_ro + 5, 3.6, zm])
    ring = ring - m5.rotate([0, 0, ear_ang]) - nut5.rotate([0, 0, ear_ang])
    rh = []
    for k in range(4):
        ang = math.radians(45 + 90 * k)
        x, y = g["r_bolt"] * math.cos(ang), g["r_bolt"] * math.sin(ang)
        tx, ty = -math.sin(ang), math.cos(ang)
        rh.append(Manifold.batch_hull([cyl(1.7, Pt - 1, Pt + p.flange_t + 1, seg=32).translate([x + s * tx, y + s * ty, 0]) for s in (-1, 1)]))
        rh.append(Manifold.cylinder(2.6, 3.25, 3.25, 6).translate([x, y, Pt + p.flange_t - 2.5]))
    ring = ring - Manifold.batch_boolean(rh, 0)

    # ======================= ADAPTADOR GIRATÓRIO (eixo local u = z) =======================
    # encaixa por pressão sobre o friso da espiga e gira livre; saída macho Ø35 cônica p/ mangueira
    def c(r, u0, u1, r2=None, seg=128):
        return Manifold.cylinder(u1 - u0, r, r if r2 is None else r2, seg).translate([0, 0, u0])
    L_in = p.spig_len - 2.0 + 0.5     # entra até 0.5 mm do fim da espiga
    ad = c(22.0, 0, L_in + 4.0) + c(17.5, L_in + 4.0, L_in + 34.0, 16.8)
    ribs = [Manifold.cube([3.0, 3.0, L_in]).translate([21.0, -1.5, 0]).rotate([0, 0, 30 * k]) for k in range(12)]
    ad = ad + Manifold.batch_boolean(ribs, 0)
    ad = ad - c(19.25, -1, L_in) - c(19.25, L_in - 0.01, L_in + 4.75, p.duct_ri) - c(p.duct_ri, L_in, L_in + 40)
    ad = ad - c(20.4, -0.01, 1.2, 19.25)                       # chanfro de entrada
    # ranhura interna p/ o friso (u = 4..10 relativo à entrada, que fica 2 mm à frente do fim do duto)
    ad = ad - c(19.25, 3.0, 4.2, 20.6) - c(20.6, 4.2, 6.8) - c(20.6, 6.8, 8.2, 19.25)
    slits = [Manifold.cube([10, 1.6, 16]).translate([16, -0.8, -1]).rotate([0, 0, 30 * k + 15]) for k in range(6)]
    ad = ad - Manifold.batch_boolean(slits, 0)
    ad_place = ad.rotate([90, 0, 0]).translate([p.duct_x, ys - 2.0, zc])   # posição montada (eixo -y)

    return dict(coletor=sh, duto=du, anel=ring, adaptador=ad, adaptador_montado=ad_place), g


def to_tm(m):
    mesh = m.to_mesh()
    return trimesh.Trimesh(np.asarray(mesh.vert_properties)[:, :3], np.asarray(mesh.tri_verts), process=True)


def parse_args(argv):
    """Uso: python3 coletor.py [pasta_saida] [--D_c 50.2] [--D_sb 19.5] ..."""
    out, i = ".", 0
    while i < len(argv):
        a = argv[i]
        if a.startswith("--"):
            k = a[2:]
            if k not in P: raise SystemExit(f"parâmetro desconhecido: {k}")
            P[k] = float(argv[i + 1]); i += 2
        else:
            out = a; i += 1
    return out


if __name__ == "__main__":
    out = parse_args(sys.argv[1:])
    pol, gp = build(P, "polimento")
    parts, g = build(P)
    print(json.dumps({k: round(v, 2) for k, v in g.items()}))
    Pt = g["Pt"]
    # exporta já na orientação de impressão (face da máquina na mesa)
    to_tm(parts["coletor"].mirror([0, 0, 1]).translate([0, 0, Pt])).export(f"{out}/coletor_corte45.stl")
    to_tm(pol["coletor"].mirror([0, 0, 1]).translate([0, 0, Pt])).export(f"{out}/coletor_polimento.stl")
    to_tm(parts["duto"].translate([0, 0, -Pt])).export(f"{out}/duto.stl")
    to_tm(parts["anel"].translate([0, 0, -Pt])).export(f"{out}/anel.stl")
    to_tm(parts["adaptador"]).export(f"{out}/adaptador.stl")
    test = parts["anel"] ^ Manifold.cube([200, 200, 7]).translate([-100, -100, P["D_sb"] - 7])
    to_tm(test.translate([0, 0, -(P["D_sb"] - 7)])).export(f"{out}/teste_encaixe_colar.stl")
