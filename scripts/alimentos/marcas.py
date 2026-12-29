#!/usr/bin/env python3
"""Gera public/data/marcas.json: produtos vendidos no Brasil com tabela nutricional, do Open Food Facts.

Entrada: a exportação oficial (static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz), pela entrada padrão, já descompactada:
  curl -sL <endereço> | gunzip -c | python3 marcas.py saida.json
Só entra quem tem energia e os três macros, com contas que fecham. Licença dos dados: ODbL (crédito obrigatório; esta base derivada segue a mesma licença).
"""
import csv, io, json, re, sys, unicodedata
from datetime import date
sem = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()

def num(v):
    try: return float(v)
    except (TypeError, ValueError): return None
def r1(v):
    if v is None: return None
    v = round(v, 1); return int(v) if v == int(v) else v

def limpo(s): return re.sub(r'\s+', ' ', re.sub(r'\b[a-z]{2}:', '', s.replace('&quot;', '"').replace('&amp;', '&').replace('&#39;', "'"))).strip(' ,-;')

def linhas(f):
    h = f.readline().rstrip('\n').split('\t')
    for l in f:
        if 'en:brazil' not in l and not re.match(r'0?(789|790)', l): continue
        c = l.rstrip('\n').split('\t')
        if len(c) >= len(h) - 2: yield dict(zip(h, c + [''] * (len(h) - len(c))))

ruins = []  # códigos com tabela errada na origem: o app também os tira da busca pela internet

# Faixa possível (kcal por 100 g) de alimentos que costumam ser digitados pela porção em vez de 100 g. (nome, exceto, mínimo, máximo)
FAIXA = [(r'\bwhey|albumina|proteina (em po|isolada|concentrada)', r'bebida|pronto|iogurte|shake|yopro|barra|biscoito|pudim|gelat|sorvete|leite uht|\bml\b', 300, 480),
         (r'^(barra de )?chocolate|^bombom|^trufa', r'bebida|leite|calda|quente|po\b|zero|achocolatado|sorvete', 380, 680),
         (r'^(bisc|bolacha|cookie|wafer)', r'', 300, 620), (r'^(castanha|amendoim|amendoa|nozes|pistache|macadamia|mix de (nuts|castanhas))|^pasta de amendoim', r'bebida|leite|doce|farinha', 420, 720),
         (r'^pacoca|^pacoquita', r'beber', 380, 620), (r'^(azeite|oleo) ', r'spray', 780, 902), (r'^(manteiga|margarina)', r'amendoim', 250, 780), (r'^(arroz|macarrao|massa|espaguete)', r'cozid|pronto|bolinho|doce|leite|instant|konjac|fresc|resfri|congel|lasanha|bebida|biscoito', 300, 420),
         (r'^acucar', r'', 330, 402), (r'^mel( |$)', r'', 270, 350), (r'^leite', r'po\b|condens|coco|creme|doce|ferment|composto|ninho|bala|barra|paco', 25, 100), (r'^(queijo )?(mussarela|mucarela)', r'light|zero|vega|bufala', 240, 380),
         (r'^granola', r'', 300, 560), (r'^(refrigerante|coca|guarana|suco|nectar)', r'po\b|concentrado|xarope|capsula', 0, 80)]
def fora_da_faixa(nome, k):
    n = sem(nome)
    return any(re.search(a, n) and not (b and re.search(b, n)) and not lo <= k <= hi for a, b, lo, hi in FAIXA)

def produto(p, cont):
    def sai(m):
        cont[m] = cont.get(m, 0) + 1
        if m in ('valor impossível', 'calorias não batem', 'digitado pela porção'): ruins.append(p['code'])
    if 'en:brazil' not in p.get('countries_tags', '').split(',') and not re.match(r'0?(789|790)', p['code']): return sai('de fora do Brasil')
    nome = limpo(p.get('product_name', ''))
    if len(re.sub(r'[^a-zA-ZÀ-ÿ]', '', nome)) < 3 or len(nome) > 110: return sai('sem nome')
    if not re.search(r'[A-Za-z]', nome): return sai('sem nome')
    k = num(p.get('energy-kcal_100g'))
    if k is None and num(p.get('energy_100g')) is not None: k = num(p['energy_100g']) / 4.184
    P, C, G = (num(p.get(x)) for x in ('proteins_100g', 'carbohydrates_100g', 'fat_100g'))
    if k is None or None in (P, C, G): return sai('sem tabela completa')
    if min(k, P, C, G) < 0 or k > 902 or max(P, C, G) > 100 or P + C + G > 106: return sai('valor impossível')
    fib = num(p.get('fiber_100g')); na = num(p.get('sodium_100g'))
    if fib is not None and not 0 <= fib <= 100: fib = None
    na = None if na is None or not 0 <= na <= 40 else na * 1000
    # As calorias têm de bater com os macros (4/4/9). Folga para fibra, poliol e arredondamento; álcool tem caloria sem macro.
    conta = 4 * P + 4 * C + 9 * G
    alcool = re.search(r'alcohol|beers|wines|spirits|cerveja|vinho', p.get('categories_tags', '') + sem(nome))
    if not alcool and abs(conta - k) > max(20, .25 * max(conta, k)) and not (k < conta and conta - k <= 4 * (fib or 0) + 20): return sai('calorias não batem')
    if not alcool and k == 0 and conta > 8: return sai('calorias não batem')
    if fora_da_faixa(nome, k): return sai('digitado pela porção')
    marca = limpo((p.get('brands') or '').split(',')[0])
    sq = num(p.get('serving_quantity')); sq = sq if sq and 1 <= sq <= 1000 else None
    return [p['code'], nome, marca, r1(k), r1(P), r1(C), r1(G), r1(fib), None if na is None else round(na), r1(sq)], int(p.get('unique_scans_n') or 0), int(p.get('last_modified_t') or 0)

def main():
    f = io.TextIOWrapper(sys.stdin.buffer, encoding='utf8', errors='replace', newline='\n')
    fonte = (json.loads(l) for l in f) if len(sys.argv) > 2 and sys.argv[2] == 'jsonl' else linhas(f)
    cont, por = {}, {}
    for p in fonte:
        r = produto(p, cont)
        if not r: continue
        # Mesmo nome, marca e calorias (tamanhos diferentes do mesmo produto) viram um só: fica o mais consultado.
        ch = (sem(r[0][1]), sem(r[0][2]), round(r[0][3] / 5))
        if ch not in por or r[1:] > por[ch][1:]: por[ch] = r
        else: cont['repetido'] = cont.get('repetido', 0) + 1
    foods = [r[0] for r in sorted(por.values(), key=lambda r: (not re.match(r'0?(789|790)', r[0][0]), -r[1], r[0][0]))]
    json.dump({'fonte': 'Open Food Facts (openfoodfacts.org), dados sob a licença ODbL 1.0', 'em': date.today().isoformat(),
               'cols': ['codigo', 'nome', 'marca', 'kcal', 'proteina', 'carboidrato', 'gordura', 'fibra', 'sodio_mg', 'porcao_g'], 'foods': foods, 'errados': sorted(ruins)},
              open(sys.argv[1], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(len(foods), cont)
if __name__ == '__main__': main()
