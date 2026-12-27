# Gestão Reprodutiva IATF — app integrado

Endereço: https://julianoribeirovet.github.io/iatf/app/

Junta num app só, para celular e computador:

- **Gestão de Lotes IATF** (`m/lotes`): painel, lotes, diagnósticos, agenda, relatórios, login e usuários. É o motor de dados: os lotes ficam na nuvem (Supabase "Gestão em Pecuária", tabela `gr_lotes`).
- **Calendário IATF / Estação de Monta** (`m/estacao`): calendário de manejos e estoque de hormônios.
- **Gestão à Vista** (`m/gav`): quadro de resultados e planilha da estação.
- **JS RURAL · Estoque de Sêmen** (`m/estoque`).

`bridge.js` converte os lotes entre os módulos e sincroniza com a nuvem (tabela `gi_docs`) o calendário, os hormônios, o estoque de sêmen, as metas e as cores.

## Publicar uma versão nova

1. Altere os arquivos.
2. Rode `python gerar_sw.py 1.0.1` (troque o número a cada versão).
3. Envie para o GitHub. Quem tiver o app instalado vê o aviso "Nova versão do app disponível" e toca em **Atualizar agora**.
