# Gera ../index.html juntando src/shell.html + src/app.js
# Uso (dentro da pasta codigo-fonte):  python build.py
import os
aqui = os.path.dirname(os.path.abspath(__file__))
s = open(os.path.join(aqui, 'src', 'shell.html'), encoding='utf-8').read()
a = open(os.path.join(aqui, 'src', 'app.js'), encoding='utf-8').read()
assert '/*APP*/' in s
open(os.path.join(aqui, '..', 'index.html'), 'w', encoding='utf-8').write(s.replace('/*APP*/', a))
print('index.html gerado')
