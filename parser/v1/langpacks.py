#!/usr/bin/env python3
"""Build per-language game-name packs from almanac.json + Translate/<LANG>/*.json
usage: langpacks.py almanac.json Translate outdir"""
import json,os,sys,re
A,TR,OUT=sys.argv[1:4]
d=json.load(open(A,encoding='utf-8'))
SK_ALIAS={'Sneak':'Sneaking','Lightfoot':'Lightfooted','PlantScavenging':'Foraging'}
langs=[l for l in sorted(os.listdir(TR)) if os.path.isdir(os.path.join(TR,l)) and l not in('EN','STREW')]
stations=set();cats=set();flags=set()
for r in d['recipes']:
    for s in (r.get('station') or '').split(';'):
        if s: stations.add(s)
    if r.get('cat'): cats.add(r['cat'])
    for c in r['in']: flags.update(c['flags'])
def load(l,f):
    try: return json.load(open(os.path.join(TR,l,f),encoding='utf-8'))
    except Exception: return {}
EN_UI=load('EN','UI.json')
summary={}
for l in langs:
    REC=load(l,'Recipes.json');IT=load(l,'ItemName.json');UI=load(l,'UI.json');IG=load(l,'IG_UI.json');ENT=load(l,'Entity.json')
    meta=load(l,'language.json')
    def ok(v): return isinstance(v,str) and v.strip() and v.strip()!='Strewberrie'
    def item(k):
        k2=re.sub(r'^\d+:','',k); full=k2 if '.' in k2 else 'Base.'+k2
        v=IT.get(full) or IT.get(k2); return v if ok(v) else None
    p={'name':meta.get('language_name',l),'rn':{},'it':{},'sk':{},'pf':{},'tr':{},'cr':{},'st':{},'cat':{},'fl':{},'tg':{}}
    for r in d['recipes']:
        v=REC.get(r['id']) or ENT.get(r['id'])
        if ok(v): p['rn'][r['id']]=v
    for k in d['items']:
        v=item(k)
        if v: p['it'][k]=v
    for s in d['skills']:
        v=IG.get('IGUI_perks_'+SK_ALIAS.get(s,s)) or IG.get('IGUI_perks_'+s)
        if ok(v): p['sk'][s]=v
    for pr in d['profs']:
        v=UI.get(pr.get('uk',''))
        if ok(v): p['pf'][pr['id']]=v
    for t in d['traits']:
        n=UI.get(t.get('uk','')); ds=UI.get(t.get('dk',''))
        if ok(n) or ok(ds): p['tr'][t['id']]=[n if ok(n) else None, ds if ok(ds) else None]
    for c in d['crops']:
        v=item(c['veg']) if c.get('veg') else None
        if v: p['cr'][c['id']]=v
    for s in stations:
        v=IG.get('IGUI_CraftingWindow_'+s)
        if ok(v): p['st'][s]=v
    for c in cats:
        v=IG.get('IGUI_CraftCategory_'+c)
        if ok(v): p['cat'][c]=v
    for f in flags:
        v=IG.get('IGUI_CraftingWindow_'+f)
        if ok(v): p['fl'][f]=v
    for t,info in d['tags'].items():
        names=[]
        for k in info.get('ik',[]):
            v=item(k)
            if v and v not in names: names.append(v)
            if len(names)>=2: break
        if names: p['tg'][t]=' / '.join(names)+(' …' if len(info.get('ik',[]))>2 else '')
    code=l.lower().replace('_','-')
    json.dump(p,open(os.path.join(OUT,code+'.json'),'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    summary[code]={k:len(v) for k,v in p.items() if isinstance(v,dict)}
    summary[code]['name']=p['name']
for k,v in summary.items(): print(k,v)
