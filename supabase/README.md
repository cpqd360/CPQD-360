# CPQD 360 — Supabase local

Esta configuração inicia o backend Supabase da aplicação localmente. Ela não acessa projetos hospedados.

## Live Server compartilhado (homologação)

O site usa por padrão a configuração pública compartilhada em `supabase-config.shared.js`, que aponta para o projeto Supabase de homologação. A chave publishable/anon pode ser distribuída no Git e no navegador; nunca use `service_role` ou secret nesse arquivo.

Para alternar apenas no seu navegador para o Supabase local, mantenha `supabase-config.js` na raiz com a configuração local (esse arquivo continua ignorado pelo Git) e execute no console do navegador em `localhost` ou `127.0.0.1`:

    localStorage.setItem("CPQD_SUPABASE_MODE", "local")

Para voltar à homologação compartilhada:

    localStorage.removeItem("CPQD_SUPABASE_MODE")

Sem configuração válida, o cliente não tenta conectar a localhost nem envia requisições com uma chave fictícia; a interface mostra um aviso e os recursos que dependem do Supabase ficam desativados.

## Modelo definitivo inicial

A migration 20261202000100_cpqd_core.sql cria:

- profiles: identidade vinculada a auth.users, perfil, escopo e status.
- cardapios: uma publicação por escopo; conteúdo texto estruturado em JSONB ou metadados de PDF.
- cardapio_audit: eventos de publicação/despublicação sem armazenar conteúdo ou credenciais.
- Bucket privado cardapios: staging sob staging/{auth.uid()}/{uuid}.pdf e PDFs finais sob published/{scope}/{uuid}.pdf.

Convenção canônica:

| Código | Escopo | Status |
|---|---|---|
| admin_geral | global | active ou blocked |
| restaurante | leCafe, thiane, laranjaLima, villani | igual |
| telecamp | telecamp | igual |
| polis | polis | igual |

O frontend traduz active/blocked para os rótulos atuais ativo/bloqueado. A migration não cria dados de restaurantes nem usuários.

## RLS e arquivos

- Perfil: usuário autenticado lê apenas o próprio perfil; Admin Geral ativo pode consultar os perfis. Não há grants de escrita de perfil para usuários.
- Cardápio: público e Admin Geral consultam somente registros publicados; restaurante ativo consulta somente o próprio escopo. Nenhum cliente pode gravar ou apagar a publicação diretamente.
- Bucket: privado, sem política pública de leitura/listagem. O cliente pode enviar PDF somente para seu staging se for restaurante ativo; publicação/finalização/remoção é feita pelo backend. O PDF público é entregue por URL assinada de 5 minutos somente quando o registro publicado aponta para aquele caminho.
- As funções administrativas revalidam token e perfil no servidor. A atualização impede autoedição e usa RPC transacional para preservar o último Admin Geral ativo.
- A aplicação não usa a service role key no navegador.

## Início local no Windows

Pré-requisitos: Docker Desktop iniciado e Supabase CLI disponível. Na raiz do repositório:

    .\poc-auth\node_modules\.bin\supabase.cmd start
    .\poc-auth\node_modules\.bin\supabase.cmd status -o env
    .\poc-auth\node_modules\.bin\supabase.cmd db reset
    .\poc-auth\node_modules\.bin\supabase.cmd test db

Copie supabase/public-config.example.js para supabase-config.js na raiz e preencha a URL e chave anon/publishable exibidas pelo comando status. Essa chave é pública e fica sujeita a RLS. Não coloque service_role ou secret nesse arquivo. O arquivo local é ignorado pelo Git.

Em terminais separados, inicie as funções:

    .\poc-auth\node_modules\.bin\supabase.cmd functions serve

Sirva o site na raiz por Live Server em http://127.0.0.1:5500. Auth local usa as URLs de redirect que precisam ser adicionadas à allowlist, incluindo set-password.html. O envio de convites/reset deve ser conferido no email catcher local do Supabase.

## Primeiro Admin Geral (somente ambiente local descartável)

1. Abra Supabase Studio local (http://127.0.0.1:54323) e crie um usuário fictício no Auth. Não use conta real.
2. Copie o UUID gerado na tela de usuários Auth.
3. No SQL Editor local, execute o comando abaixo substituindo UUID, nome e email fictícios:

    insert into public.profiles (id, full_name, email, role, scope_key, status)
    values ('UUID-DO-USUARIO-AUTH', 'Admin de Teste', 'admin-teste@example.invalid',
            'admin_geral', 'global', 'active');

Esse passo cria apenas o perfil vinculado à identidade Auth já criada; não grava diretamente em auth.users. Em ambiente hospedado, o bootstrap requer procedimento confiável e autorização próprios; não reutilize esse SQL sem rever o acesso e o plano.

## Testes

    node supabase/tests/unit/menu-validation.test.mjs
    .\poc-auth\node_modules\.bin\supabase.cmd test db

Depois de iniciar localmente as quatro funções, com variáveis SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY obtidas apenas do Supabase local:

    node supabase/tests/functions/local-edge-smoke.test.mjs

O teste de Edge Functions aceita apenas localhost/127.0.0.1, recusa executar sobre qualquer menu existente nos escopos de teste, cria identidades sintéticas e tenta removê-las ao final. Use somente após reset do banco descartável da raiz; não rode com dados locais que queira preservar.

A suíte pgTAP está em supabase/tests/database/cpqd_rls.test.sql. As Edge Functions podem ser servidas localmente pelos comandos acima. A inspeção desta implementação não comprovou a execução do runtime, da integração email ou dos fluxos de Storage.

## Fluxos do painel

- admin.html: login por senha e recuperação por email.
- set-password.html: configurar senha a partir de convite ou link de recuperação.
- painel-admin.html: perfis, cardápio PDF/texto e despublicação.
- servicos.html e cardapios.html: leitura pública dos conteúdos publicados.

O convite de um usuário usa CPQD_AUTH_REDIRECT_URL na Edge Function create-admin-user. O valor local padrão é http://127.0.0.1:5500/set-password.html. Para hospedagem, configurar URL/domínio, redirect allowlist e SMTP no Supabase antes de habilitar convites.

## Pendências antes de produção

- A execução local não pôde ser comprovada neste ambiente: Docker está instalado, mas o daemon negou acesso à pipe. A CLI existe dentro de poc-auth/node_modules, porém sua execução também foi bloqueada ao tentar gravar telemetria/configuração fora do workspace; não alterei permissões nem configurações do Windows.
- O project_id/porta da configuração raiz não foi iniciado nem ligado a projeto hospedado.
- Configurar redirect URL, email SMTP, políticas de senha e domínio somente depois de autorização.
- Ensaiar Edge Functions, convite, bloqueio de sessão, PDF e URL assinada localmente.
- Validar o desenho com migrações limpas e supabase db reset; revisar SQL conforme o Postgres/Storage efetivamente iniciado.
- Os SDKs, serviços e regras Firebase da aplicação foram removidos. Nenhum dado hospedado foi consultado ou migrado.
- Dados reais de restaurantes/cardápios precisam ser inventariados e migrados em tarefa autorizada, com reconciliação e rollback.

