# CLAUDE.md — Site de Casamento

> Arquivo de memória do projeto. Fica na **raiz do repositório**.
> O Claude Code lê isso automaticamente ao abrir a sessão.
> **Ao final de toda sessão, atualize a seção "Estado atual".**

---

## Sobre o dono do projeto

Sou técnico de equipamentos offshore, formação em Engenharia Elétrica. Trabalho com
Power BI / Power Automate / Power Apps — ou seja, entendo **lógica, dados e fluxos**,
mas **nunca fiz desenvolvimento web**. Não conheço as convenções do ecossistema JS.

**Como falar comigo:**
- Explique *por que*, não só *o que*. Prefiro entender a copiar.
- Quando usar um termo novo do mundo web (hydration, server action, middleware...), defina em uma linha.
- Não presuma que eu sei configurar ambiente. Me dê o comando exato.
- Se algo pode quebrar em produção mas não local, me avise ANTES.
- Sou intercalado por embarques: posso sumir por semanas. Sempre deixe o próximo passo escrito.

**Analogias que funcionam pra mim:**
`tabela Supabase ≈ lista do SharePoint` · `RLS ≈ permissões da lista` ·
`Server Action ≈ fluxo do Power Automate` · `função Postgres ≈ ação com lógica, mas atômica de verdade`

---

## O projeto

Site de casamento com história, ensaio, lista de presentes e livro de recados.
Especificação completa: **`ESPECIFICACAO.md`** (leia antes de codar qualquer coisa).

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind · Supabase (Postgres + Auth + Storage) · Vercel

**Três tipos de presente:**
- `LINK` — convidado reserva e compra na loja por conta própria
- `COTAS` — presente caro dividido em N cotas, pago por PIX
- `LIVRE` — valor aberto, pago por PIX

**PIX:** chave estática, confirmação **manual** pelo painel. O convidado pode enviar comprovante, mas não é obrigatório: o admin também confirma o PIX que viu no extrato, sem comprovante (decisão do Denys, 01/12/2026).
Preparado para migrar pra PSP com webhook depois.

---

## REGRAS INVIOLÁVEIS

1. **Dinheiro em centavos, tipo `integer`.** Nunca float. `R$ 125,00` = `12500`.
2. **Reserva de cota/link SEMPRE via função atômica no Postgres.** Nunca `SELECT` → checar → `UPDATE` no app.
3. **`guests` e `claims` nunca são lidos pelo navegador.** Só Server Action com `service_role`. Essa key nunca sai do servidor.
4. **RLS ligado em toda tabela, desde a migração.**
5. **Confirmação de pagamento tem DOIS caminhos, e só esses dois:**
   - `confirmarPagamento(claimId)` → RPC `confirm_payment`: fila de comprovantes (EM_ANALISE → PAGO). É o caminho que o webhook do PSP vai usar no futuro.
   - `manageReservation(id, "CONFIRM_PIX", motivo)` → RPC `admin_manage_reservation`: o admin confirma o PIX visto no extrato, sem comprovante (AGUARDANDO_PAGAMENTO, EM_ANALISE ou EXPIRADO → PAGO; COTAS expiradas só se ainda couberem). Grava motivo e histórico em `admin_activity`. Pedido do Denys em 01/12/2026: "confirmar o PIX das pessoas eu mesmo, sem a pessoa ter que colocar comprovante".
   Não crie um terceiro caminho até PAGO. Mudança em um dos dois exige conferir o outro.
6. **Mobile-first.** A maioria abre no navegador do WhatsApp, no 4G.
7. **Nenhum telefone de convidado pode vazar** em API pública, no mural, em lugar nenhum.
8. **Sem escrita pública anônima.** Mural só mostra o que foi aprovado no painel.
9. **`timestamptz` (UTC) no banco.** Converte só na exibição.
10. **RSVP público foi aposentado.** Dados históricos e telas administrativas permanecem; não reexpor o formulário sem nova decisão explícita.

---

## Comandos

```bash
npm run dev          # http://localhost:3000
npm run build        # sempre rodar antes de dar push
npx supabase db push # aplica migrações
```

---

## Estado atual

**Atualização de 01/12/2026 — ordenar presentes arrastando no painel:** em
`/admin/presentes`, botão “Ordenar presentes” abre a lista completa (inclui
ocultos e reservados, sem filtro), com alça ⠿ para arrastar (mouse, toque e
teclado, `@dnd-kit` como nas fotos), setas subir/descer e “Salvar ordem”
(também Desfazer e aviso ao sair sem salvar). Grava `gifts.sort_order` de 10 em
10 pela RPC `admin_reorder_gifts(p_ids, p_expected)`: recebe a ordem nova e a
ordem que a tela leu; se o banco mudou desde a leitura (outra aba, presente
novo ou editado) recusa com `ORDEM_ALTERADA` e nada muda. Regras puras em
`src/lib/gift-order.ts`; ação `reordenarPresentes` em
`src/app/admin/actions/gifts.ts`. Na lista pública os reservados seguem no fim,
cada grupo nesta ordem. Pedido do Denys: “deixe livre para reordenar no menu de
admin, assim como faço com as fotos”. Migração
`20261202000000_gift_reorder.sql` (aditiva, idempotente, só cria funções).
**Aplicar no Supabase antes do deploy**; sem ela o botão não aparece e a página
mostra o aviso com o link do arquivo. `vitest.config.ts` novo só traz o alias
`@/` para testes de componente. Validação: 235 testes (migração em PGlite),
lint e build. Ainda não testado com login real no navegador.
Próximo: aplicar a migração, abrir `/admin/presentes`, pôr “Um presente para
nós” no topo e conferir `/presentes`.

**Atualização de 01/12/2026 — lista pública de presentes:** em `/presentes`,
os disponíveis vêm primeiro e os reservados e cotas cheias vão para o fim, sob
“Já reservados (N)”, esmaecidos (opacidade .62, cinza) e normais no toque ou no
mouse (`splitGiftsByAvailability` em `src/lib/gift-filters.ts`, mesma regra de
`giftAvailable`). Dentro de cada grupo vale a ordem do painel (`sort_order`).
Pedido do Denys: “coloque os presentes reservados por ultimo meio escondidos”.
Reordenar arrastando: ver a atualização acima.

**Atualização de 01/12/2026 — PIX confirmado pelo painel e valor livre a partir
de R$ 10:** botão “Confirmar PIX recebido” para COTAS/LIVRE em aguardando
pagamento, em análise ou expirado, sem exigir comprovante do convidado. Motivo
obrigatório, já preenchido com “PIX conferido no extrato”; grava em
`admin_activity`. Pedido expirado de COTAS só volta se as cotas ainda couberem
(senão `COTAS_INDISPONIVEIS`). `/admin` ganhou a seção “Aguardando PIX, sem
comprovante” com valor, nome e o botão. Valor livre: mínimo fixo
`MIN_LIVRE_CENTS = 1000` (`src/lib/livre-amount.ts`); o formulário não pede mais
mínimo. Migração `20261201000000_admin_confirm_pix.sql` (aditiva): recria
`admin_manage_reservation` com `CONFIRM_PIX`, cria `admin_confirm_pix_ready` e
muda `gifts.min_cents` LIVRE para 1000. **Aplicar no Supabase antes do deploy**;
sem ela o botão não aparece e o painel mostra o aviso. Nota: `confirm_payment`
(fila com comprovante) segue igual; CONFIRM_PIX é um segundo caminho, só do
admin. Validação: 219 testes (migração em PGlite), lint e build. Publicado em
01/12/2026 (PR #11): migração aplicada e conferida em produção; `/admin` mostra
a seção com os pedidos aguardando PIX.

**Atualização de 08/11/2026 — Lua de mel no painel:** nova página
`/admin/lua-de-mel` (“Lua de mel” no menu), só para admin (`requireAdmin`).
Planejador editável no lugar, mobile-first: resumo e “Já resolvido”, mapa
mental derivado dos dados (só leitura), mapa dos lugares em SVG próprio (sem
biblioteca nem tiles; equirretangular com cos(lat), enquadramento automático,
anel de 10 km do hotel, escala de 5 km, norte; a mais de 60 km vai para
“Longe”) com tabela editável e link do Google Maps, dia a dia, decisões com
faixa de valores, prazos de reserva (vencidos em destaque), gastos com totais
por grupo e geral, notas e fontes https. Valores digitados em reais e guardados
em centavos. Salvar fixo no rodapé, aviso ao sair com mudança não salva e
concorrência otimista por `revision`: quem salva por último é avisado e não
sobrescreve. “Avançado” exporta/importa o JSON; o formato e a validação ficam
em `src/lib/honeymoon-plan.ts` (`parsePlano`). Repositório público: nenhum dado
real da viagem no código ou nos testes; o conteúdo entra pelo painel (Importar).
Migração `20261108000000_honeymoon_plan.sql`: tabela singleton `honeymoon_plan`
(RLS ligado, sem política, acesso só `service_role`) e função
`admin_save_honeymoon_plan` (grava só na revisão atual, senão `STALE_REVISION`).
**Aplicar a migração no Supabase antes do deploy**; sem ela a página mostra o
aviso com o SQL em vez de quebrar. Validação: npm ci, 203 testes (migração em
PGlite), lint, TypeScript e build. Sem variáveis Supabase no runtime: migração
não aplicada em produção; página não aberta em sessão autenticada nem em
navegador; edição em celular real e em dois aparelhos não verificada.
Branch local `claude/lua-de-mel`, sem push.


**Atualização de 11/10/2026 — filtros rápidos na tela Presentes:** usuário
esclareceu que queria simplificar `/admin/presentes`, mantendo a conferência.
Botões Todos, Disponíveis, Reservados, Recebidos e Ocultos com contagens;
filtragem imediata no cliente, busca por presente/quem reservou sem exigir
acentos, limpar filtros e tipo/categoria opcionais recolhidos. Barra permanece
visível durante rolagem. Lista mais compacta, status em linguagem comum e
cotas restantes/pagas visíveis no celular. Cotas totalmente comprometidas não
são marcadas recebidas sem claims PAGO; LIVRE continua disponível após
contribuições. Parciais podem constar em Disponíveis e Reservados.
Leitura administrativa paginada e autenticada; props do cliente contêm apenas
campos de exibição e nomes já restritos ao painel, sem telefones ou tokens.
Na lista pública, corrige Disponíveis (LINK RESERVADO não pode aparecer),
adiciona botão Reservados, busca e categoria independente, contagens e estado
vazio. LINK reservado recebe selo; COTAS cheias dizem “Cotas preenchidas”,
sem inferir pagamento. Home prioriza presentes disponíveis na prévia.
Sem migração, escrita no banco ou testes de integração em produção.
Validação: npm ci, 139 testes, lint, TypeScript e build. Sem variáveis Supabase
no runtime, catálogo/recados vazios no build. Lista pública foi aberta no
navegador; dados privados do painel ainda dependem de sessão autenticada.
Verificar botões públicos e deploy Vercel após publicar.


**Atualização de 11/10/2026 — conferência para os noivos:** `/admin` reúne
resumo financeiro, progresso do catálogo publicado, cartões por presente e fila
de comprovantes. PIX confirmado separado de preço estimado de LINK recebido;
PIX aguardando envio e em análise nunca contam como dinheiro confirmado.
Progresso possui recebido e coberto por reservas/recebimentos, com valores que
faltam receber e ainda não têm reserva. Meta = LINK com preço + total de cotas
× valor por cota, somente presentes publicados com valor definido. LIVRE,
ocultos e itens sem preço não compõem o denominador; pagamentos LIVRE/ocultos
continuam no PIX geral. COTAS CONCLUIDO pode significar só todas as cotas
reservadas: recebimento exige claims PAGO. LINK é contado uma vez, sem somar
preço de referência como PIX. Cancelados/expirados não compõem promessas.
Filtros por situação, tipo, categoria e busca por presente/convidado; ordenação
por maior falta, maior recebido ou nome. Mostra cotas disponíveis, reservas,
percentual por presente e nomes atrás de autenticação. CSV da seleção em
`/admin/resumo/exportar`, protegido e sem cache público. Fila tem busca por
pagador/convidado/presente/TXID, tipo e ordenação; comprovantes recolhidos para
facilitar leitura, confirmação manual preservada. Leituras paginadas no servidor
para evitar totais truncados em 1.000 registros; erro não vira resumo zerado.
Sem nova migração ou escrita em produção. Validação: 132 testes, lint, TypeScript
e build neste runtime. Sem variáveis Supabase locais: catálogo/recados vazios e
fotos legadas no build; dados reais/login e conferência em sessão autenticada
não exercitados aqui. Verificar Vercel após publicar. O commit anterior
`4f6dec4` agora retorna status Vercel success (a tentativa inicial tinha falhado).


**Atualização de 09/10/2026 — organização visual das fotos:** painel de
`/admin/galeria` com mosaico de miniaturas, arraste para reordenar e cinco áreas
para soltar e mudar o destino (capa, história, transição, inspiração e galeria).
Miniaturas mostram a foto inteira e selo das primeiras fotos que vão à home.
Mouse, toque e teclado para ordenar; formulário mantém escolha do destino.
Cada movimento salva automaticamente pelas ações autenticadas existentes;
revisão do banco continua protegendo contra conflitos. Ordem otimista volta
à anterior se o servidor rejeitar. Filtro por espaço permanece após salvar,
outros espaços mantêm sua ordem quando um grupo é reordenado. Edição abre só
a foto escolhida; envio de novas fotos fica recolhido. Não adiciona migração:
depende apenas da estrutura da galeria já preparada na sessão anterior.
Validação nesta tarefa: 121 testes, lint, TypeScript e build aprovados.
Navegador automatizado indisponível (download do Chromium truncado); arraste
real em sessão administrativa/celular não foi verificado aqui. Sem credenciais
Supabase no runtime: build com catálogo/recados vazios e fotos legadas; nenhum
teste de integração executado em produção. Publicação autorizada pelo usuário.


**Atualização de 09/10/2026 — galeria administrável:** `/admin/galeria` permite
upload em lote (até 20 fotos por envio), substituição de arquivos, descrição,
legenda, publicação/ocultação, exclusão e ordem por botões Subir/Descer. Destinos:
capa, história, transição, inspiração e galeria. Ao trocar um destaque único,
a foto anterior retorna para a galeria. Home exibe as primeiras N fotos
publicadas do álbum (0 a 12, padrão 6); `/galeria` exibe o álbum completo.
O administrador escolhe N e a ordem. `/nos` compartilha capa/história editadas.
Upload comprime no navegador, depois valida, reorienta e converte a WebP no
servidor com Sharp; imagem pública não inclui EXIF/GPS. Originais de até 20 MB
no navegador, até 4 MB por envio ao servidor; JPEG/PNG/WebP estáticos, HEIC
precisa ser exportado como JPG. Cada arquivo tem caminho próprio no bucket
`gallery-images`; sem escrita pública. Até 500 registros de fotos.
Migração `20261009000000_photo_gallery.sql`: duas tabelas com RLS, RPC pública
que respeita publicação, RPCs administrativas exclusivas service_role e revisão
para impedir sobrescrita de alterações em outra sessão. Cadastra as 17 imagens
existentes e cria bucket; não precisa reenviar as fotos. Aplicar inteiro uma vez.
**Ativação da galeria pendente:** nenhuma ferramenta ou credencial administrativa
Supabase disponível nesta tarefa. Banco de produção não foi alterado aqui.
Até aplicar a nova migração, fotos anteriores aparecem como fallback e o painel
mostra o SQL para ativar os controles. Após configurar, fotos ocultas/excluídas
não retornam como fallback; falhas transitórias não republicam imagens ocultas.
O usuário informou em 03/10 que aplicou a migração administrativa anterior
(`20261003000000_admin_management.sql`); isso não foi verificado por uma sessão
autenticada desta tarefa e não substitui a nova migração da galeria.
Validação: npm ci, 117 testes (PostgreSQL isolado e processamento de imagens),
lint, TypeScript e build aprovados. HTML conferido: 6 fotos na home e 10 no
álbum completo; verificar preview/deploy Vercel na publicação.
Sem variáveis Supabase no runtime: catálogo/recados vazios, fotos legadas no
build; upload e autenticação de produção não foram exercitados nesta tarefa.
O usuário autorizou a implementação/publicação e já autorizara publicar tudo.


**Atualização de 03/10/2026 — ordem da home e painel ampliado:** capa seguida por
Nós → Nossa inspiração → Dress code → Presentes → Localização → Recados → Fotos.
Menu com essas âncoras e rolagem horizontal no celular; acesso a `/meus` mantido.
PR #4 (ilustrações de dress code) integrado após autorização expressa do usuário.
Admin: nova área `/admin/reservas` com busca, filtros, contato WhatsApp,
exportação CSV protegida e acesso ao histórico; recados com busca/filtros.
Migração `20261003000000_admin_management.sql` cria operações atômicas para
cancelar reservas não pagas e devolver cotas/liberar LINK, confirmar/desfazer
recebimento de LINK, editar recados com controle de conflito e preservar a
versão anterior. Motivos, autor e alterações ficam em `admin_activity`, privada
com RLS e RPCs exclusivas de `service_role`. PIX pago não pode ser cancelado por
essa função. Presente com histórico não pode ser excluído (guardas no app/banco).
**Histórico de ativação:** a migração foi preparada aqui e o usuário informou
em 03/10 que a executou no Supabase. Sem conexão administrativa nesta tarefa,
a execução não foi verificada diretamente.
O painel detecta a função de disponibilidade; antes da migração mostra aviso e
mantém desativados os botões que dependem dela. Busca, filtros, exportação,
aprovação/ocultação de recados permanecem disponíveis. Executar o arquivo inteiro
uma única vez no SQL Editor do projeto e atualizar o painel. Não pedir segredos.
Validação: `npm ci --ignore-scripts`, 105 testes (incluindo dez cenários em
PostgreSQL isolado/PGlite), lint, TypeScript e build aprovados neste ambiente.
Não foram executados testes no Supabase de produção nem ações sobre reservas reais.
A ordem foi conferida no HTML gerado. Verificação visual automatizada não
concluída: o navegador de teste não iniciou neste runtime.
Build sem variáveis públicas Supabase: catálogo/recados vazios neste ambiente;
pagamentos e sessão autenticada de produção não foram validados.


**Atualização de 03/10/2026 — referências de dress code:** duas ilustrações
originais em aquarela, com vestidos verde/azul/terracota e ternos azul/cinza
médio/verde, integradas ao componente compartilhado pela home e `/nos`.
Cartões responsivos, legendas, texto alternativo e WebP com `next/image`.
Avisos de branco/off-white/creme/marsala e ternos pretos preservados; exemplos
não impõem modelos ou comprimentos. Assets em `public/images/dress-code/`.
O usuário informou ter configurado `RESERVATION_NOTIFY_PHONE`; o valor não foi
consultado nem exposto nesta sessão. O envio pelo WhatsApp permanece manual.
Verificações neste ambiente online: 90 testes, lint, TypeScript e build
aprovados. Sem variáveis públicas do Supabase neste build, catálogo e recados
ficam vazios; banco e pagamentos não foram validados. Conferir deploy Vercel.


**Atualização de 03/10/2026 — traje e reservas:** dress code na home e em `/nos`,
com branco/off-white/creme/marsala vedados aos convidados e orientação para evitar
ternos pretos. Nome e telefone continuam obrigatórios nos três fluxos; validação
brasileira de telefone reforçada. Painel de presentes mostra quem reservou, e o
detalhe traz nome, telefone e status atrás de `requireAdmin`. Nenhuma identidade
de reserva foi adicionada ao catálogo público.
Após reservar, os convidados podem guardar uma mensagem no próprio WhatsApp ou
avisar Denys quando `RESERVATION_NOTIFY_PHONE` estiver configurada no servidor.
O número não fica no código público. O usuário informou a configuração
dessa variável na Vercel; o botão para os noivos só aparece quando ela existe. São mensagens preparadas, com envio manual no
WhatsApp, nunca envio automático. PIX continua pendente até conferência manual;
links não levam tokens e o envio de comprovante requer o navegador original.
Não há integração WhatsApp Business/SMS configurada; automação continua pendente
de provedor e credenciais em ambiente seguro. Não pedir segredos no chat.
Validação: 90 testes, lint e TypeScript; build local bloqueado por acesso a Google
Fonts. Validar preview Vercel antes do merge. Não executar testes no banco de
produção. O usuário autorizou publicar as mudanças solicitadas sem nova pergunta.

**Atualização de 27/09/2026 — localização:** endereço detalhado na home e em
`/nos`: Rua Beija-flor, Bairro Costazul, Rio das Ostras — RJ, CEP 28895-048.
Mapa Google incorporado com carregamento tardio e botão “Como chegar” que abre
rotas no Google Maps. A capa também tem atalho para `#local`. Não foi inventado
número de imóvel nem coordenadas: mapa e rota usam o nome e endereço fornecidos.
Validação desta mudança: testes, lint e build no ambiente online; sem variáveis
do Supabase, catálogo e recados ficam vazios nesse build. Produção deve ser
verificada após publicar o commit; banco e pagamentos não foram testados.

**Sessão concluída:** fotos do ensaio e referências visuais integradas à home,
paleta refinada e RSVP retirado completamente da experiência pública. Deploy
validado em `https://caroledenys.vercel.app`.

**Visual travado:** Direção A — editorial romântico. Fontes `Cormorant Garamond` (display)
+ `Jost` (corpo). Paleta refinada com granada `#7A1E33`, ameixa `#532337`,
vinho `#5A1F30`, verde profundo `#435525`, oliva `#4F5A32`, marfim `#FBF7F0`
e fios dourados. Tokens em `src/app/globals.css`. Casamento: **31/01/2027, 15h30**,
Casa do Lago, Rio das Ostras/RJ.

**Navegação pública:** o menu principal rola para as seções `#nos`, `#presentes`
e `#recados` da home, além da área `/meus`. A rota `/confirmar` e todos os CTAs
públicos de RSVP foram removidos; `/recados` permanece como mural completo.

**Continuidade online:** preparação em `docs/CLOUD_HANDOFF.md`. A tarefa
ChatGPT criada com um resumo não substitui um ambiente Codex Cloud configurado.
A migração ainda depende de autenticar/configurar esse ambiente e verificar
checkout, testes e publicação nele. Não afirmar que as credenciais locais
foram transferidas. `AGENTS.md` aponta para os documentos de continuidade.

**Infra (links importantes):**
- Repositório: https://github.com/DenysAMN/caroledenys (público em 27/09/2026;
  o usuário tornou público para contornar uma falha de leitura no conector)
- Site no ar: https://caroledenys.vercel.app (deploy automático a cada push na branch `main`)
- Supabase: projeto `caroledenys`, ref `fmkgkpsxzmgnhnsnspdp`, região São Paulo. Migração em `supabase/migrations/`.
- **Env vars** (em `.env.local`, gitignored):
  - `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key `sb_publishable_...`) — leitura pública.
  - `SUPABASE_SERVICE_ROLE_KEY` (secret key `sb_secret_...`) — SÓ servidor, sem `NEXT_PUBLIC_`. Usada nas Server Actions p/ escrever em guests/claims.
  - `ADMIN_EMAIL` — único e-mail autorizado no painel dos noivos.
  - ⚠️ Todas precisam estar TAMBÉM na Vercel (Settings > Environment Variables). A `service_role`/`secret` na Vercel NÃO pode ter `NEXT_PUBLIC_` no nome.
- Chave PIX do dono: configurada somente em `PIX_KEY` no ambiente do servidor,
  nunca no código versionado.
- Identidade do Git configurada só neste repo (`--local`): Denys Augusto / denysaugusto2015@gmail.com

**Próximo passo:** Sessão 9 — testes finais, concorrência em dois aparelhos,
auditoria de performance e checklist para enviar o site aos convidados. Fazer
também a aprovação visual final das fotos em celulares reais.

**S5 entregue:** `/admin` usa Supabase Auth SSR e permite conferir pagamentos,
confirmar/rejeitar PIX, consultar métricas e administrar presentes. As funções
`confirm_payment` e `reject_payment` são atômicas e exclusivas da `service_role`;
imagens do catálogo ficam no bucket público `gift-images` com limite de 4 MB.

**S6 entregue (histórico):** `/confirmar` registrava ou atualizava RSVP usando o token local;
`/meus` reconstrói o histórico e o acesso à tela PIX; `/recados` lê exclusivamente
a view segura `public_messages`. O admin possui lista de convidados, métricas,
exportação CSV e moderação sem apagar o texto original. O teste integrado
`npm run test:s6-integration` prova que a anon key não lê `guests`/`claims` e que
telefone e token não aparecem no mural.

Em 20/08/2026, o formulário e a rota pública de RSVP foram aposentados porque a
confirmação passou para outra plataforma. Dados antigos e administração foram
preservados para não apagar histórico.

**S7 entregue:** Supabase Cron executa `expire_stale_claims()` a cada 5 minutos;
reservas LINK/COTAS/LIVRE compartilham limite de 5 tentativas por IP a cada 60
segundos. O IP é transformado em HMAC antes de chegar ao banco. RPCs internas têm
grants exclusivos da `service_role`; `guests`, `claims` e
`reservation_rate_limits` permanecem sem acesso público. O teste
`npm run test:s7-integration` valida cron, expiração, devolução de cotas, bloqueio
da sexta tentativa e negação anônima de leitura, escrita e execução.

**S8 entregue:** a home agora funciona como capa de convite, com assinatura
vetorial inspirada no arco e no lago do local; `/nos` reúne celebração, data,
endereço e rota do mapa sem inventar fatos pessoais. A contagem regressiva usa
cálculo puro coberto por testes, os metadados seguem um template único e as rotas
públicas foram auditadas em 390×844 e 1440×900. As fotos do catálogo continuam
vindo do admin com `next/image`. O menu editorial e os botões da capa rolam pela
home; catálogo, mural completo e `/meus` continuam em páginas próprias.

**Ensaio integrado:** `principal-1` abre a home, `principal-3` acompanha a
história e `principal-2` cria a transição para a galeria. As dez fotos restantes
formam `#galeria`; quatro referências aparecem identificadas como “Nossa
inspiração”. A foto engraçada encerra o álbum com tratamento próprio. O build
otimiza o carregamento por `next/image`, e as pastas originais permanecem fora
do Git.

**História dos noivos:** `#nos` apresenta os relatos integrais de Carol e Denys
como duas cartas conectadas pela cronologia de 06/09/2025, 07/10/2025 e
31/01/2027. O conteúdo estruturado e o componente são compartilhados com `/nos`,
sem abas, acordeões ou JavaScript cliente.

**Padrão de reserva (LINK):** componente cliente
(`LinkReserveButton`) fica SEMPRE montado e decide o estado local, para o sucesso
sobreviver à revalidação. Server Action em `src/app/actions/`, admin client em
`src/lib/supabaseAdmin.ts`.

**Feito:**
- [x] S0 — Ambiente + deploy vazio
- [x] S1 — Schema + RLS + funções SQL + seed
- [x] S2 — Home, lista, detalhe (leitura)
- [x] S3 — Fluxo LINK
- [x] S4 — COTAS + LIVRE + PIX
- [x] S5 — Admin + fila de confirmação
- [x] S6 — RSVP + /meus + mural
- [x] S7 — Cron + rate limit + revisão de RLS
- [x] S8 — Visual, fotos, textos
- [ ] S9 — Testes finais

**Decisões pendentes:** nenhuma

**Pontos de atenção abertos:**
- Testar reserva simultânea em 2 celulares antes de publicar para os convidados.
- Comprimir os originais do ensaio se a auditoria final de performance indicar necessidade.

---

## Ao terminar cada sessão

1. `npm run build` passa sem erro
2. Commit + push (deploy automático na Vercel)
3. **Atualize a seção "Estado atual" acima** — próximo passo, checkboxes, pendências
