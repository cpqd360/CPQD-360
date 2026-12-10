# Prova local de autenticação Supabase

Esta pasta contém uma prova isolada do Supabase local. Ela não importa dados do app e não usa projetos hospedados.

## Pré-requisitos

- Docker em execução.
- Supabase CLI instalada como dependência de desenvolvimento nesta pasta.
- Node.js 22 ou compatível.
- Live Server ou servidor HTTP local para abrir `index.html`.

## Subir e testar o Supabase local

No PowerShell, a partir da raiz do repositório:

```powershell
Set-Location poc-auth
npx supabase start
npx supabase status -o env
npx supabase db reset
npx supabase test db
npx supabase functions serve auth-poc-check
```

Não rode `supabase init`: a configuração isolada já existe. `db reset` recria apenas o banco local desta prova e aplica suas migrations.

Em outro terminal, abra a raiz do repositório pelo Live Server e acesse `/poc-auth/`. Use a URL e a chave publicável do ambiente local. As mensagens de recuperação são capturadas pelo Mailpit local em `http://127.0.0.1:55424`.

## Testes cobertos

- Login, recuperação e atualização de senha de contas fictícias no Supabase local.
- Leitura do próprio perfil e validação de papel, escopo e estado pela função local.
- Restrições de acesso a perfis e registros de outros escopos por RLS.
- Permissões de Admin Geral para o papel, escopo e estado apropriados.

As identidades adicionais em `profile_rls.test.sql` são fixtures transitórias do banco local. Nenhuma identidade ou senha anterior é importada.
