# Coletor de pó para rebarbadora Bosch GWS 7-125, disco de 125 mm

Modelo paramétrico, com geometria própria e a mesma função do coletor do anúncio do Etsy.
É uma placa traseira com parede em arco de 250°, setor aberto de 110° na frente e voluta tangencial que leva a um bocal macho de Ø35 mm.

| Arquivo | O que é |
|---|---|
| `coletor.stl` | corpo (~83 cm³) |
| `anel.stl` | abraçadeira do colar do veio (~20 cm³) |
| `teste_encaixe_colar.stl` | anel de teste de ~7 g. **Imprima este primeiro.** |
| `coletor.py` | gera os STL a partir das medidas |
| `verificar.py` | checagens automáticas: folga, troca de disco, colisões, área de fluxo |

## 1. Medidas que você PRECISA fazer (os STL atuais usam estimativas)
A Bosch não publica estas medidas. Os valores padrão são estimativas.

| Parâmetro | Como medir | Padrão |
|---|---|---|
| `D_c` | Ø do colar cilíndrico onde encaixa a proteção original, com paquímetro, em 3 pontos | 50,0 |
| `D_sb` | Com o disco montado: da face da cabeça onde a proteção encosta até a face **traseira** do disco (paquímetro de profundidade) | 20,0 |
| `L_col` | Comprimento útil do colar cilíndrico | 12,0 |
| `bt` | Espessura do disco **no aro** (segmento diamantado) | 2,4 |

Para gerar a versão com as suas medidas:
```
pip install manifold3d trimesh numpy
python3 coletor.py . --D_c 50.3 --D_sb 19.6 --L_col 11
python3 verificar.py --D_c 50.3 --D_sb 19.6 --L_col 11   # tem de terminar em "TUDO OK"
```

## 2. Impressão
- **Material: PETG, ASA ou PA-CF. Não use PLA**: amolece por volta de 55 °C, e o atrito e o calor do corte chegam lá.
- Coletor: placa **virada para a mesa**, sem rotação. Use suporte só tocando a mesa, que só vai aparecer embaixo do bocal. O teto do canal é uma ponte de 28 mm.
- Anel: flange virada para a mesa, sem suporte.
- 4 perímetros, 40 % de preenchimento giroide, camada de 0,2 mm.

## 3. Ferragens
- 4× parafuso M3×10 de cabeça escareada (DIN 7991) + porca M3. A cabeça fica no lado do disco, rente à placa.
- 1× parafuso M5×20 + porca M5 para a abraçadeira.

## 4. Montagem
1. Tire a proteção original. Encaixe o anel no colar até encostar na face da cabeça e aperte o M5.
2. Encoste o coletor no anel e aperte os 4 M3. Os furos oblongos dão ±1 mm de folga para alinhar.
3. Gire tudo com a mão, sem ligar, e confirme que o disco não toca em nada.
4. Confirme na seta da cabeça que o disco gira **anti-horário visto do lado da porca**. O canal só funciona nesse sentido.

## 5. Segurança. Leia antes de usar
- Esta peça **substitui a proteção de aço**. Plástico impresso **não segura** um disco que se desintegra a 11 000 rpm. Use **somente disco diamantado de aro contínuo ou segmentado**. **Nunca** use disco abrasivo resinado (corte ou desbaste).
- Óculos, protetor facial e respirador PFF2 continuam obrigatórios. Aspirar reduz a sílica no ar, mas não elimina.
- Use aspirador classe M se possível (pó de sílica).
