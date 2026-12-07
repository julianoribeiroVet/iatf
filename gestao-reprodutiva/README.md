# Gestão Reprodutiva IATF — JS Rural

App de gestão de programas de IATF e ressincronização em bovinos de corte: lotes, DG1, DG2, DG final,
indicadores, painel analítico, agenda de manejos e relatórios em PDF e Excel.

- **Endereço:** https://julianoribeirovet.github.io/iatf/gestao-reprodutiva/
- **Instalável** no Android, iPhone e computador (PWA) e **funciona sem internet**: tudo é salvo no
  aparelho na hora e enviado ao Supabase quando a conexão volta.
- **Nuvem:** Supabase, projeto **Gestão em Pecuária**, tabelas com prefixo `gr_`
  (`gr_lotes`, `gr_usuarios`, `gr_config`). Login por e-mail e senha, 4 perfis
  (Administrador, Veterinário, Gerente, Operador) conferidos no próprio banco (RLS + gatilho).
- Fica ao lado do Calendário IATF (raiz deste repositório), sem interferir nele.

## Estrutura

```
gestao-reprodutiva/
  index.html             o app inteiro (gerado a partir de codigo-fonte/src)
  supabase-config.js     endereço e chave pública do Supabase (null = só no aparelho)
  sw.js                  cache para uso offline (aumente VERSAO ao publicar mudanças)
  manifest.webmanifest   nome e ícone ao instalar
  icons/  vendor/        ícones e bibliotecas (gráficos, Excel, PDF, Supabase)
  codigo-fonte/
    src/shell.html       telas e estilos
    src/app.js           regras, cálculos, fila offline, Supabase
    build.py             junta os dois em ../index.html  (python build.py)
    supabase/schema.sql  tabelas, funções e regras de segurança (já aplicado no projeto)
```

## Usuários e senhas

- O **Administrador** cria cada usuário em **Configurações → Usuários e acessos**: nome, usuário
  (ex.: `gerente`), perfil e uma **senha provisória**. O app gera a mensagem com o link para enviar pelo WhatsApp.
- A pessoa entra com o **usuário** e a senha provisória e o app **obriga a criar uma senha própria**
  antes de mostrar qualquer dado.
- Para cada usuário o administrador marca o que ele pode fazer: cadastrar lotes, registrar IA,
  lançar DG1/DG2, lançar DG geral, excluir, ver relatórios, alterar configurações e cadastrar usuários.
  O perfil (Veterinário, Gerente, Técnico de campo) só sugere as marcações iniciais.
- Esqueceu a senha: o administrador toca em **Nova senha provisória** no cartão da pessoa.
- As regras valem também no banco (`codigo-fonte/supabase/002_usuarios_permissoes.sql`).

## Primeiro acesso (histórico)

1. No painel do Supabase (projeto Gestão em Pecuária) → **Authentication → URL Configuration**:
   - *Site URL:* `https://julianoribeirovet.github.io/iatf/gestao-reprodutiva` → Save
   - *Redirect URLs → Add URL:* `https://julianoribeirovet.github.io/iatf/gestao-reprodutiva/**`
   Assim os e-mails de confirmação e de troca de senha voltam para o app.
   (Opcional: **Authentication → Sign In / Providers → Email → Confirm email** desligado dispensa a confirmação por e-mail.)
2. Abra o endereço do app e toque em **Criar conta**. **Crie a sua conta primeiro:** a primeira
   conta vira Administrador.
3. A equipe cria as contas dela; você libera cada uma e escolhe o perfil em
   **Configurações → Gerenciar usuários**.
4. Instale no celular: Android (Chrome) menu ⋮ → Instalar app · iPhone (Safari) Compartilhar →
   Adicionar à Tela de Início.

## Bom saber

- No plano gratuito, o Supabase **pausa o projeto após 7 dias sem uso**. O app continua abrindo e
  lançando offline, mas só sincroniza depois de reativar o projeto no painel do Supabase.
- A chave em `supabase-config.js` é a chave pública (publishable): pode ficar visível. Quem protege os
  dados são o login e as regras do banco.
- Para alterar o app: edite `codigo-fonte/src`, rode `python build.py` e aumente `VERSAO` no `sw.js`.
