"""
Coletor de pó (shroud) para rebarbadora Bosch GWS 7-125, disco 125 mm.
Modelo paramétrico (manifold3d). Unidades: mm.

Sistema de coordenadas (vista do lado da porca / face do disco):
  Referencial destro: y -> frente (nariz), -y -> punho/motor, z -> para a máquina.
  Face TRASEIRA do disco em z=0; disco ocupa z em [-bt, 0].
  Visto do lado da porca o disco gira ANTI-horário (conferir seta na cabeça!).

Peças: coletor.stl (corpo) e anel.stl (abraçadeira no colar do veio).
"""
import math, sys, json
import numpy as np
from manifold3d import Manifold, CrossSection
import trimesh

# ===================== MEDIR NA SUA MÁQUINA =====================
P = dict(
    D_c   = 50.0,  # Ø do colar do veio (onde encaixa a proteção original)  <-- MEDIR c/ paquímetro
    D_sb  = 20.0,  # face da cabeça (encosto do colar) -> face traseira do disco montado <-- MEDIR
    L_col = 12.0,  # comprimento útil do colar cilíndrico                    <-- MEDIR
    head_halfw = 36.0, # metade da largura da cabeça/corpo na zona do punho  <-- MEDIR
    # ===================== disco =====================
    R_blade = 62.5, # 125 mm
    bt      = 2.4,  # espessura no aro (diamante ~2.0-2.4)
    # ===================== projeto =====================
    clr_r   = 5.0,  # folga radial disco->parede
    t       = 2.4,  # espessura parede
    plate_t = 3.5,
    L_ring  = 12.0, # altura do anel (inclui flange 4)
    flange_t= 4.0,
    open_deg= 110.0, # setor aberto (0..open_deg, anti-horário a partir de +x)
    hub_r_open = 44.0,
    ch_w    = 28.0,  # largura canal tangencial (voluta)
    front_ext = 5.0, # parede passa 5 mm além da face do disco
    duct_x  = -55.0,
    duct_ri = 14.5,  # Ø interno 29
    duct_ro = 17.5,  # Ø externo 35 (bocal mangueira 35 mm)
    port_len= 32.0,
    y_trans0= -46.0, y_trans1 = -76.0, y_duct_end = -118.0,
    bolt_pcd= 72.0,
)

def build(P):
    p = type("p", (), P)
    Pt = p.D_sb - p.L_ring          # topo da placa (lado máquina)
    Pb = Pt - p.plate_t             # face da placa virada p/ disco
    z_f = -p.bt - p.front_ext            # borda frontal da parede
    z_lip = z_f - 3.0
    R_i = p.R_blade + p.clr_r
    R_o = R_i + p.t
    R_lip = p.R_blade + 2.5
    SEG = 160
    assert Pb >= 3.0, f"folga placa-disco {Pb:.1f} < 3 mm: reduza L_ring ou cheque D_sb"
    assert p.L_ring - p.flange_t <= p.L_col + 4, "anel mais alto que o colar"

    def cyl(r, z0, z1, r2=None):
        return Manifold.cylinder(z1 - z0, r, r if r2 is None else r2, SEG).translate([0, 0, z0])
    def box(x0, x1, y0, y1, z0, z1):
        return Manifold.cube([x1-x0, y1-y0, z1-z0]).translate([x0, y0, z0])

    # ---------- seções do canal (perfil no plano XZ, extrudado em y) ----------
    def slab_rect(x0, x1, z0, z1, y):
        return box(x0, x1, y-0.05, y+0.05, z0, z1)
    def slab_circle(xc, zc, r, y, tip=None):
        c = Manifold.cylinder(0.1, r, r, 96, center=True).rotate([90, 0, 0]).translate([xc, y, zc])
        if tip is None: return c
        # gota truncada p/ imprimir sem suporte (ponta em -z = longe da mesa)
        h = max(r*math.sqrt(2) - tip, 0.5)
        tipb = box(xc-h, xc+h, y-0.05, y+0.05, zc - tip - 0.01, zc - tip)
        return Manifold.batch_hull([c, tipb])

    zc = Pt - p.duct_ro                      # duto tangente ao plano da mesa (z=Pt)
    xin0, xin1 = -R_i, -R_i + p.ch_w         # canal interno
    # externo
    o_rect = lambda y: slab_rect(xin0 - p.t, xin1 + p.t, z_lip, Pt, y)
    i_rect = lambda y: slab_rect(xin0, xin1, z_f, Pb, y)
    o_circ = lambda y: Manifold.batch_hull([slab_circle(p.duct_x, zc, p.duct_ro, y, tip=p.duct_ri+1.5+p.t*0.6),
                                            slab_rect(p.duct_x-p.duct_ro, p.duct_x+p.duct_ro, Pt-1, Pt, y)])
    i_circ = lambda y: slab_circle(p.duct_x, zc, p.duct_ri, y, tip=p.duct_ri+1.5)

    outer = [cyl(R_o, z_lip, Pt),
             box(xin0-p.t, xin1+p.t, p.y_trans0, 0, z_lip, Pt),
             Manifold.batch_hull([o_rect(p.y_trans0), o_circ(p.y_trans1)]),
             Manifold.batch_hull([o_circ(p.y_trans1), o_circ(p.y_duct_end)])]
    inner = [cyl(R_i, z_f, Pb),
             cyl(R_lip, z_lip - 1, z_f + 0.01, R_i + 0.02),   # chanfro do lábio (~35° da vertical, sem suporte)
             cyl(R_lip, z_lip - 5, z_f),               # face frontal aberta
             box(xin0, xin1, p.y_trans0 - 0.1, 0, z_f, Pb),
             Manifold.batch_hull([i_rect(p.y_trans0), i_circ(p.y_trans1)]),
             Manifold.batch_hull([i_circ(p.y_trans1), i_circ(p.y_duct_end - 1)])]
    body = Manifold.batch_boolean(outer, 0) - Manifold.batch_boolean(inner, 0)

    # bocal da mangueira: macho Ø35 -> Ø33.6 (cônico), alinhado ao duto
    y0, y1 = p.y_duct_end, p.y_duct_end - p.port_len
    port_o = Manifold.cylinder(p.port_len, p.duct_ro, p.duct_ro - 0.7, 128).rotate([90, 0, 0]).translate([p.duct_x, y0, zc])
    port_i = Manifold.batch_hull([slab_circle(p.duct_x, zc, p.duct_ri, y0 + 1, tip=p.duct_ri + 1.5),
                                  slab_circle(p.duct_x, zc, p.duct_ri, y1 - 1, tip=p.duct_ri + 1.5)])
    body = (body + port_o) - port_i

    # setor aberto: remove parede/placa fora do cubo
    a = math.radians(p.open_deg)
    pts = [(0, 0)] + [(300*math.cos(a*k/40), 300*math.sin(a*k/40)) for k in range(41)]
    sector = CrossSection([pts]).extrude(200).translate([0, 0, -100])
    body = body - (sector - cyl(p.hub_r_open, -101, 101))
    # arredondar ponta das paredes no setor aberto: (simplesmente ok)

    # furo central e furos M3 (escareados do lado do disco)
    body = body - cyl(p.D_c/2 + 1.0, -50, 50)
    holes = []
    for k in range(4):
        ang = math.radians(45 + 90*k)
        x, y = p.bolt_pcd/2*math.cos(ang), p.bolt_pcd/2*math.sin(ang)
        holes.append(cyl(1.7, Pb - 1, Pt + 1).translate([x, y, 0]))
        holes.append(cyl(1.7, Pb - 0.01, Pb + 1.75, 3.45).translate([x, y, 0]))  # escareado 90°
    body = body - Manifold.batch_boolean(holes, 0)

    # ---------- anel (abraçadeira) ----------
    bore = p.D_c/2 + 0.15
    sl_ro = bore + 4.0
    fl_r = p.bolt_pcd/2 + 6
    ring = cyl(fl_r, Pt, Pt + p.flange_t) + cyl(sl_ro, Pt, p.D_sb)
    ear_ang = 90.0  # orelhas p/ o nariz: no setor aberto e a meio caminho entre 2 parafusos M3
    ear = box(sl_ro - 3, sl_ro + 12, -8, 8, Pt, p.D_sb)   # orelha ocupa a altura toda (flange+luva)
    ring = ring + ear.rotate([0, 0, ear_ang])
    ring = ring - cyl(bore, Pt - 1, p.D_sb + 1)
    slot = box(bore - 5, fl_r + 20, -1.25, 1.25, Pt - 1, p.D_sb + 1)
    ring = ring - slot.rotate([0, 0, ear_ang])
    # alívio na flange p/ a abraçadeira fletir (corte radial até perto dos furos)
    zm = (Pt + p.D_sb) / 2
    m5 = Manifold.cylinder(40, 2.75, 2.75, 48, center=True).rotate([90, 0, 0]).translate([sl_ro + 5, 0, zm])
    nut = Manifold.cylinder(4.6, 4.75, 4.75, 6).rotate([-90, 0, 0]).translate([sl_ro + 5, 3.6, zm])  # porca M5 (8 mm s/ faces + folga), faces na horizontal
    ring = ring - m5.rotate([0, 0, ear_ang]) - nut.rotate([0, 0, ear_ang])
    rh = []
    for k in range(4):
        ang = math.radians(45 + 90*k)
        x, y = p.bolt_pcd/2*math.cos(ang), p.bolt_pcd/2*math.sin(ang)
        # furo oblongo tangencial (±1 mm): deixa a abraçadeira fechar antes de apertar os M3
        tx, ty = -math.sin(ang), math.cos(ang)
        rh.append(Manifold.batch_hull([cyl(1.7, Pt - 1, Pt + p.flange_t + 1).translate([x + s*tx, y + s*ty, 0]) for s in (-1, 1)]))
        rh.append(Manifold.cylinder(2.6, 3.25, 3.25, 6).translate([x, y, Pt + p.flange_t - 2.5]))  # porca M3
    ring = ring - Manifold.batch_boolean(rh, 0)

    # Espelho em X: visto do lado da porca o disco gira ANTI-horário (rosca M14 direita aperta na partida).
    # Assim o canal fica à ESQUERDA do punho (vista da porca) e recebe o fluxo tangencialmente.
    body = body.mirror([1, 0, 0]); ring = ring.mirror([1, 0, 0])
    geo = dict(Pt=Pt, Pb=Pb, z_f=z_f, z_lip=z_lip, R_i=R_i, R_o=R_o, R_lip=R_lip, zc=zc, bore=bore)
    return body, ring, geo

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
    body, ring, geo = build(P)
    print(json.dumps({k: round(v, 2) for k, v in geo.items()}))
    to_tm(body).export(f"{out}/coletor.stl")
    to_tm(ring).export(f"{out}/anel.stl")
    # peça de teste (≈3 g): só o topo da abraçadeira, p/ validar o Ø do colar antes de imprimir tudo
    test = ring ^ Manifold.cube([200, 200, 7]).translate([-100, -100, P["D_sb"] - 7])
    to_tm(test).export(f"{out}/teste_encaixe_colar.stl")
