#!/usr/bin/env python3
"""Gera public/data/alimentos.json (IBGE + USDA) para a busca de alimentos da Dieta.

Fontes (baixe e descompacte numa pasta, passada como 1º argumento):
- IBGE, POF 2008-2009, Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil: tabelacompleta.xls
  e o PDF da publicação (liv50002) em texto (pdftotext -layout), só para os nomes com acento: comp.txt
- IBGE, POF 2017-2018, Tabela de Medidas Caseiras do Consumo Alimentar (Documentacao dos microdados): medidas.xls
- USDA FoodData Central, Survey (FNDDS), domínio público (CC0): pasta fndds/ com food.csv, food_nutrient.csv, food_portion.csv
  Só os itens de usda_pt.tsv, com o nome em português escrito à mão.

A TBCA (USP) fica de fora de propósito: usar a base dela em outra ferramenta exige licença paga.
Uso: python3 gerar.py <pasta-das-fontes> <saida.json>
"""
import json, os, re, sys, unicodedata
import pandas as pd

SRC, OUT = sys.argv[1], sys.argv[2]
AQUI = os.path.dirname(os.path.abspath(__file__))
sem = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower().strip()

def num(v):
    try: return float(v)
    except (TypeError, ValueError): return None
def r1(v):
    if v is None: return None
    v = round(v, 1); return int(v) if v == int(v) else v

# ---------- IBGE: nomes com acento, tirados do texto da publicação ----------
nomes = {}
for l in open(f'{SRC}/comp.txt', encoding='utf8'):
    m = re.match(r'\f?\s*(\d{7})\s+(\S.*?)\s{2,}\d{1,2}\s+\S', l)
    if m and m[1] not in nomes: nomes[m[1]] = re.sub(r'\s+', ' ', m[2]).strip()

PREP = {'COZIDO(A)': 'cozido', 'FRITO(A)': 'frito', 'ASSADO(A)': 'assado', 'REFOGADO(A)': 'refogado', 'CRU(A)': 'cru', 'ENSOPADO': 'ensopado',
        'GRELHADO(A)/BRASA/CHURRASCO': 'grelhado', 'MOLHO VERMELHO': 'com molho vermelho', 'EMPANADO(A)/A MILANESA': 'à milanesa', 'SOPA': 'em sopa',
        'AO VINAGRETE': 'ao vinagrete', 'MOLHO BRANCO': 'com molho branco', 'AO ALHO E OLEO': 'ao alho e óleo', 'COM MANTEIGA/OLEO': 'com manteiga ou óleo', 'MINGAU': 'em mingau', 'NAO SE APLICA': ''}
# Medida do IBGE -> nome no app, na ordem de utilidade. As que são só um palpite por recipiente ficam de fora.
MED = [('UNIDADE', '1 unidade'), ('FATIA', '1 fatia'), ('BIFE', '1 bife'), ('COLHER DE SOPA', '1 colher de sopa'), ('COLHER DE ARROZ/SERVIR', '1 colher de servir'),
       ('CONCHA', '1 concha'), ('ESCUMADEIRA', '1 escumadeira'), ('PEDACO', '1 pedaço'), ('COPO DE 200ML', '1 copo (200 ml)'), ('XICARA DE CHA', '1 xícara de chá'),
       ('LATA DE 350ML', '1 lata (350 ml)'), ('TACA', '1 taça'), ('DOSE', '1 dose'), ('RODELA', '1 rodela'), ('FOLHA', '1 folha'), ('COLHER DE SOBREMESA', '1 colher de sobremesa'), ('COLHER DE CHA', '1 colher de chá'),
       ('BOLA', '1 bola'), ('SACHE', '1 sachê'), ('TABLETE', '1 tablete'), ('ESPETINHO/ESPETO', '1 espeto')]

d = pd.read_excel(f'{SRC}/tabelacompleta.xls', header=3)
d = d.iloc[:, [0, 1, 2, 3, 6, 7, 8, 9, 10, 16, 17]]; d.columns = ['cod', 'nome', 'pc', 'prep', 'kcal', 'p', 'f', 'c', 'fib', 'na', 'naad']
d = d[pd.to_numeric(d.cod, errors='coerce').notna()]; d['cod'] = d.cod.astype(int).astype(str)
m = pd.read_excel(f'{SRC}/medidas.xls', sheet_name='med_cas'); m['cod'] = m.CODG_ITEM.astype(int).astype(str)
med = {}
for r in m.itertuples(): med.setdefault((r.cod, int(r.codigo)), {})[r.DESC_UNIDADE.strip()] = num(r.GRAMATURA)

TIPO = [('630', 'Carboidrato'), ('640', 'Carboidrato'), ('65', 'Carboidrato'), ('66', 'Complemento'), ('67', 'Vegetais'), ('68', 'Fruta'), ('69', 'Doce'), ('70', 'Complemento'),
        ('71', 'Proteína'), ('72', 'Proteína'), ('74', 'Proteína'), ('77', 'Complemento'), ('78', 'Proteína'), ('79', 'Laticínios'), ('80', 'Carboidrato'), ('81', 'Proteína'), ('82', 'Bebida'), ('83', 'Bebida')]
def tipo(cod, nome):
    if re.match(r'(?i)(feij|ervilha|lentilha|gr[aã]o[- ]de[- ]bico|soja|fava|andu)', nome): return 'Leguminosas'
    if re.match(r'(?i)(cenoura|beterraba|nabo|rabanete)', nome): return 'Vegetais'
    return next((t for k, t in TIPO if cod.startswith(k)), 'Outros')
TIPO_USDA = {'Leguminosas': 'Leguminosas', 'Verduras': 'Vegetais', 'Frutas': 'Fruta', 'Laticínios': 'Laticínios', 'Bebidas': 'Bebida', 'Bebidas alcoólicas': 'Bebida', 'Pescados': 'Proteína', 'Carnes': 'Proteína',
             'Ovos': 'Proteína', 'Pães': 'Carboidrato', 'Cereais': 'Carboidrato', 'Raízes': 'Carboidrato', 'Doces': 'Doce', 'Suplementos': 'Suplemento', 'Sementes': 'Complemento', 'Molhos': 'Complemento', 'Gorduras': 'Complemento'}

def genero(nome, prep):
    """'cozido' -> 'cozida' quando o alimento é feminino (pela terminação da primeira palavra; exceções à mão)."""
    if prep not in ('cozido', 'frito', 'assado', 'refogado', 'cru', 'ensopado', 'grelhado'): return prep
    p = sem(re.split(r'[\s(,-]', nome)[0]); fem = (p.endswith('a') and p not in ('guarana', 'maracuja', 'jambalaia', 'cara', 'jatoba', 'file')) or p.endswith('as') or p in ('vagem', 'carne', 'couve', 'alface', 'ave', 'carnes', 'noz', 'raiz', 'visceras')
    pl = p.endswith('s') and p not in ('lapis', 'arroz')
    g = (prep if prep == 'cru' else prep[:-1])
    base = ('crua' if fem else 'cru') if prep == 'cru' else g + ('a' if fem else 'o')
    return base + ('s' if pl else '')

ibge, vistos, fora = [], {}, 0
for cod, g in d.groupby('cod', sort=False):
    nome = nomes.get(cod) or g.nome.iloc[0].strip().capitalize()
    nome = re.sub(r'\s*\((?:em grão|em grao)\)', '', nome).replace(', etc.)', ')').replace(' (inteiro, em posta, em filé)', '').strip()
    if re.match(r'(?i)u?a[cç]a[ií]\s*$', nome): fora += 1; continue  # 262 kcal, fora da realidade da polpa: a TACO tem a certa
    if re.search(r'org[aâ]nic|n[aã]o especificad|\bqualquer\b.*\borg', nome, re.I): fora += 1; continue
    por = {}
    for r in g.itertuples():
        if num(r.kcal) is None: fora += 1; continue
        # Traço na publicação é nutriente ausente (o carboidrato da carne, por exemplo): vale zero nos macros.
        n = [num(r.kcal)] + [num(v) or 0 for v in (r.p, r.c, r.f)]
        por.setdefault(tuple(round(x, 1) for x in n), []).append(r)
    # Sódio de adição (sal do preparo) já está somado no sódio total da publicação.
    for k, rs in por.items():
        # Mesmos números em todos os preparos: o IBGE não distinguiu, então o app também não promete.
        r = next((x for x in rs if x.prep.strip() == 'NAO SE APLICA'), rs[0])
        prep = '' if len(por) == 1 and len(rs) > 1 else genero(nome, PREP.get(r.prep.strip(), ''))
        nm = f'{nome}, {prep}' if prep else nome
        q = med.get((cod, int(r.pc))) or med.get((cod, 99)) or {}
        liquido = 190 <= (q.get('COPO DE 200ML') or 0) <= 215 and cod[:2] in ('79', '82', '83')
        ms, ja = [], set()
        for a, b in MED:
            v = q.get(a)
            if liquido and not re.match('COPO|XICARA|LATA|TACA|DOSE', a): continue
            if v and v > 0 and round(v) not in ja and len(ms) < 4: ms.append([b, r1(v)]); ja.add(round(v))
        ibge.append([f'{cod}-{int(r.pc)}', nm, 'i', *(r1(x) for x in (num(r.kcal), num(r.p) or 0, num(r.c) or 0, num(r.f) or 0, num(r.fib), num(r.na))), ms, tipo(cod, nome)])

# "Diet" e "light" em que o IBGE repetiu os números da versão comum enganam: saem.
comuns = {tuple(x[3:7]) for x in ibge if not re.search(r'\b(diet|light)\b', x[1], re.I)}
antes = len(ibge)
ibge = [x for x in ibge if not (re.search(r'\b(diet|light)\b', x[1], re.I) and tuple(x[3:7]) in comuns)]
print('diet/light sem dado próprio:', antes - len(ibge))

# ---------- USDA ----------
NUT = {1008: 'kcal', 1003: 'p', 1005: 'c', 1004: 'f', 1079: 'fib', 1093: 'na', 208: 'kcal', 203: 'p', 205: 'c', 204: 'f', 291: 'fib', 307: 'na'}
esc = [l.rstrip('\n').split('\t') for l in open(f'{AQUI}/usda_pt.tsv', encoding='utf8') if l.strip()]
ids = {int(e[0]) for e in esc}
n = pd.read_csv(f'{SRC}/fndds/food_nutrient.csv', low_memory=False, usecols=['fdc_id', 'nutrient_id', 'amount']); n = n[n.fdc_id.isin(ids)]
val = {}
for r in n.itertuples():
    if r.nutrient_id in NUT: val.setdefault(r.fdc_id, {})[NUT[r.nutrient_id]] = float(r.amount)
# Porções da USDA com tradução direta; a xícara de lá tem 240 ml, como a de chá daqui.
POR = [(r'^1 piece$', '1 unidade'), (r'^1 egg$', '1 ovo'), (r'^1 (?:regular|item, any size|fruit|roll|patty|bar)$', '1 unidade'), (r'^1 medium(?: \w+)?$', '1 unidade média'),
       (r'^1 small(?: \w+)?$', '1 unidade pequena'), (r'^1 large(?: \w+)?$', '1 unidade grande'), (r'^1 (?:slice|medium slice|slice, NFS)$', '1 fatia'), (r'^1 small/regular fillet$', '1 filé'),
       (r'^1 steak$', '1 bife'), (r'^1 medium breast$', '1 peito médio'), (r'^1 scoop, NFS$', '1 medida (scoop)'), (r'^1 tablespoon$', '1 colher de sopa'), (r'^1 cup(?:, NFS|, cooked)?$', '1 xícara de chá'),
       (r'^1 (?:glass|drink)$', '1 taça ou copo'), (r'^1 shot$', '1 dose'), (r'^1 fl oz$', None)]
fp = pd.read_csv(f'{SRC}/fndds/food_portion.csv', low_memory=False); fp = fp[fp.fdc_id.isin(ids)]
port = {}
for r in fp.itertuples():
    t = str(r.portion_description).strip()
    for k, (rx, nome) in enumerate(POR):
        if nome and re.match(rx, t): port.setdefault(r.fdc_id, []).append((k, nome, float(r.gram_weight)))
usda = []
for i, nome, cat in esc:
    v = val.get(int(i)); assert v and all(k in v for k in ('kcal', 'p', 'c', 'f')), (i, nome)
    ms, ja = [], set()
    for _, b, g in sorted(port.get(int(i), [])):
        if cat.startswith('Bebidas'): b = b.replace('unidade média', 'copo médio').replace('unidade pequena', 'copo pequeno').replace('unidade grande', 'copo grande')
        if b not in ja and g > 0 and len(ms) < 4: ms.append([b, r1(g)]); ja.add(b)
    usda.append([i, nome, 'u', *(r1(v.get(k)) for k in ('kcal', 'p', 'c', 'f', 'fib', 'na')), ms, TIPO_USDA.get(cat, 'Outros')])

json.dump({'fontes': {'i': 'IBGE - Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil (POF 2008-2009) e Medidas Caseiras (POF 2017-2018). Valores por 100 g.',
                      'u': 'USDA FoodData Central, FNDDS 2021-2023 (domínio público). Nomes traduzidos. Valores por 100 g.'},
           'cols': ['ref', 'nome', 'fonte', 'kcal', 'proteina', 'carboidrato', 'gordura', 'fibra', 'sodio_mg', 'medidas', 'tipo'], 'foods': ibge + usda},
          open(OUT, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print('IBGE', len(ibge), 'fora', fora, 'USDA', len(usda), os.path.getsize(OUT))
