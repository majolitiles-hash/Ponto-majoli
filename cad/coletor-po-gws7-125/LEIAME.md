# Coletores de pó para rebarbadora Bosch GWS 7-125: corte a 45° (disco Ø115) e polimento (prato M14 Ø100)

São **dois coletores que trocam entre si**. Os dois usam o mesmo anel, o mesmo duto e o mesmo adaptador de mangueira. Para trocar, solte os 4 M3 do anel e os 3 M3 do duto.

| Coletor | Para quê | Diferença |
|---|---|---|
| `coletor_corte45.stl` | disco diamantado, esquadria a 45° | setor aberto de 110°, parede 9 mm além do disco, lábio de 3,5 mm |
| `coletor_polimento.stl` | prato roscado M14 Ø100 com lixa Ø100 | saia envolve prato e lixa e para 2 mm antes da face de trabalho; lábio fecha até 3,3 mm do prato, e o anel acima vira câmara de sucção; abertura de 70° no nariz para borda e bisel |

Nos dois, a janela de captação tem **boca em funil**: abre 2,5 mm a 45° no lado do disco.

O layout segue o produto do vídeo e do anúncio:
- placa traseira com parede em C de 250°;
- setor aberto de 110° no nariz;
- **duto atrás da placa, correndo ao lado do motor**;
- dente defletor na entrada do duto;
- abraçadeira vermelha no colar;
- adaptador giratório de mangueira.

| Arquivo | Peça | Impressão |
|---|---|---|
| `coletor_corte45.stl` / `coletor_polimento.stl` | placa, parede e defletor | já orientados: face da máquina na mesa, sem suporte |
| `duto.stl` | câmara de captação, tubo e espiga Ø38 com friso | base plana na mesa; suporte **só tocando a mesa** (fica embaixo da espiga) |
| `anel.stl` | abraçadeira do colar | flange na mesa, sem suporte |
| `adaptador.stl` | giratório: encaixa no friso e sai com macho Ø35 para a mangueira | em pé, sem suporte |
| `teste_encaixe_colar.stl` | anel de teste de 4 g | **imprima primeiro** |

`coletor.py` gera tudo a partir das medidas. `verificar.py` faz as checagens:
- folga até o disco;
- se o disco sai pela frente na troca;
- sobreposição entre peças;
- colisão com cabeça e motor;
- área de passagem do ar ao longo do duto;
- base plana de cada peça.

## 1. Medidas (os STL atuais usam ESTIMATIVAS)
| Parâmetro | Como medir | Padrão |
|---|---|---|
| `D_c` | Ø do colar onde encaixa a proteção original | 50,0 |
| `D_sb` | Face da cabeça onde a proteção encosta → face **traseira** do disco montado | 20,0 |
| `L_col` | Comprimento útil do colar | 12,0 |
| `head_halfw` | Metade da largura da cabeça (caixa de engrenagens), medida de lado a lado | 36,0 |
| `motor_d` | Ø do corpo logo atrás da cabeça | 62,0 |
| `motor_zb` | Máquina deitada com régua sobre o disco: do disco até a parte de baixo do corpo | 30,0 |
| `bt` | Espessura do disco no aro | 2,4 |
| `D_hp` | **Polimento:** prato e lixa montados, da face da cabeça até a face da lixa | 45,0 |
| `backer_t` | **Polimento:** espessura de prato + lixa na borda | 15,0 |

**Margem crítica:** o duto passa a ~2,5 mm da cabeça. Se `head_halfw` passar de **~36,5 mm**, a verificação acusa colisão. Se o colar passar de ~53 mm, o duto encosta no anel e a janela precisa ser recalculada.

```
pip install manifold3d trimesh numpy
python3 coletor.py . --D_c 50.3 --D_sb 19.6 --head_halfw 35 --motor_d 60
python3 verificar.py --D_c 50.3 --D_sb 19.6 --head_halfw 35 --motor_d 60   # tem de dar "TUDO OK"
```

## 2. Material e fatiador
- **PETG, ASA ou PA-CF. Não use PLA.**
- 4 perímetros, 40 % de preenchimento giroide, camada de 0,2 mm.
- O teto da câmara do duto é uma ponte de ~22 mm, e o PETG faz sem suporte.

## 3. Ferragens
- 7× parafuso M3×10 de cabeça escareada (DIN 7991) + 7 porcas M3: 4 para o anel e 3 para o duto. As cabeças ficam no lado do disco, rentes à placa.
- 1× M5×20 + porca M5 para a abraçadeira.
- Opcional: cola de cianoacrilato na junta duto–placa.

## 4. Montagem
1. Coloque as porcas nos alojamentos sextavados (anel e duto).
2. Parafuse o duto na placa do coletor escolhido com 3 M3, colocados pelo lado do disco.
3. Coloque o anel no colar até encostar na cabeça e aperte o M5.
4. Encoste o coletor no anel e aperte os 4 M3. Os furos oblongos dão ±1 mm de ajuste.
5. Empurre o adaptador sobre a espiga até estalar no friso. Ele deve girar livre.
6. Use o **punho lateral do lado oposto ao duto**, como no vídeo. O lado do duto fica bloqueado.
7. Gire o disco com a mão e confirme a seta da cabeça: **anti-horário visto do lado da porca**.

## 5. Segurança
- A peça substitui a proteção de aço. **Use só disco diamantado. Nunca use disco abrasivo resinado.**
- No polimento, use só prato de borracha com lixa. Não use escova de aço nem rebolo copo: o coletor não foi dimensionado para eles.
- Use óculos, protetor facial e respirador PFF2. Prefira aspirador classe M (pó de sílica).
