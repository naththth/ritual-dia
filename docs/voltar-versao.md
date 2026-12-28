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

## Backup automático no banco

Cópia diária às 3h10 (7 dias e os 4 últimos domingos). Para devolver o que sumiu ou foi excluído, sem sobrescrever o que está ativo:
`select ritual.restaurar('AAAA-MM-DD');` ou, só um tipo, `select ritual.restaurar('AAAA-MM-DD', 'workout');`.
Cada versão de um registro é guardada uma vez só, com o período em que valeu (`ritual.copias`); `select * from ritual.backup_dias;` mostra os dias que dá para recuperar, e `ritual.copia_do_dia('AAAA-MM-DD')`, como tudo estava. O SQL está em `supabase/sql/copias.sql`. Protege de erro e exclusão, não da perda do projeto Supabase.
