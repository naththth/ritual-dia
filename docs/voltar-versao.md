# Voltar uma versão

Use quando uma publicação quebrar o app.

## App (GitHub Pages)

1. `git clone --branch gh-pages --single-branch` numa pasta temporária.
2. `git revert --no-edit HEAD` (desfaz a última publicação sem apagar histórico) e `git push`.
3. No celular, abrir o app e tocar em "Atualizar" quando o aviso aparecer.
4. Depois, desfazer a mudança no `main` com `git revert`, para a próxima publicação não trazer o erro de volta.

## Funções do Supabase

1. Recuperar o arquivo anterior: `git show <commit>:supabase/functions/<nome>/index.ts`.
2. Publicar esse conteúdo com `deploy_edge_function`, com o mesmo `verify_jwt`, e conferir byte a byte.

## Dados

Antes de qualquer correção, fazer o backup em Ajustes. A restauração mescla e nunca sobrescreve o que é mais novo.
