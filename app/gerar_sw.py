# Gera o sw.js com a lista de arquivos do app. Rode depois de qualquer mudança:  python gerar_sw.py 1.0.1
import os, sys, json
aqui = os.path.dirname(os.path.abspath(__file__))
versao = sys.argv[1] if len(sys.argv) > 1 else '1.0.0'
arqs = ['./']
for raiz, _, nomes in os.walk(aqui):
    for n in sorted(nomes):
        rel = os.path.relpath(os.path.join(raiz, n), aqui).replace(os.sep, '/')
        if rel in ('sw.js', 'gerar_sw.py', 'README.md', 'sw.modelo.js') or rel.endswith('.map'): continue
        arqs.append(rel)
modelo = open(os.path.join(aqui, 'sw.modelo.js'), encoding='utf-8').read()
open(os.path.join(aqui, 'sw.js'), 'w', encoding='utf-8').write(modelo.replace('__VERSAO__', versao).replace('__ARQUIVOS__', json.dumps(sorted(set(arqs)), ensure_ascii=False, indent=1)))
open(os.path.join(aqui, 'versao.txt'), 'w').write(versao)
print('sw.js gerado — versão', versao, '—', len(arqs), 'arquivos')
