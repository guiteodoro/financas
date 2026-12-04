# Finanças da Família 📱💰

Aplicativo de celular (PWA) para o controle financeiro da família. Funciona **sem internet**, e **os dados ficam só no seu celular**: nada vai para servidor nenhum.

## O que o app faz

| Tela | Para quê |
|---|---|
| **Início** | Saldo em caixa, reserva, vencimentos dos próximos 7 dias, sobra prevista do mês e gasto por categoria. A barra fica **vermelha a partir de 80%** do limite. |
| **＋ (botão verde)** | Gasto rápido: toque no **＋**, digite o valor e toque na **categoria**. Pronto, já salvou. A observação é opcional. |
| **Contas fixas** | No Início, as contas de valor fixo do mês (ex.: cuidadora, energia, água, celular) com o botão **Paguei** (lança o valor cheio com 1 toque) ou **Outro valor**. Marque/desmarque em Configurações › Categorias. |
| **+ Entrada** | Lista as entradas fixas do mês para marcar como **Recebido** (ou "Outro valor"), além de entradas avulsas. |
| **Adega** | Quanto ainda dá para gastar **hoje** (limite diário), no **envelope atual** (1º envelope do dia 5 ao 19 e 2º do dia 20 ao dia 4) e no **mês**. |
| **Dívidas** | Mostra mês a mês quais dívidas pagam só juros e quais quitar, com os botões **Paguei juros** e **Quitei** (sempre pelo valor cheio). Também mostra quanto já foi quitado, quanto falta, o término previsto e a tabela do plano. |
| **Mais › Reserva** | O plano em fases (reserva inicial → quitar dívidas → reserva de emergência → reserva de 6 meses + investir), quanto guardar e investir no mês, tabela mês a mês, onde deixar o dinheiro, depósitos, retiradas e investimentos. |
| **Mais › Histórico** | Resumo de cada mês e todos os lançamentos. Toque num lançamento para **corrigir ou excluir**. |
| **Mais › Lembretes** | Notificações e lembretes na agenda do celular (vencimentos e dias 5 e 20). |
| **Mais › Sincronizar** | Mesmos dados no celular e no computador. Os dados vão trancados com a sua senha para um gist secreto no seu GitHub. Ligue em cada aparelho com a mesma chave do GitHub (permissão só de *gist*) e a mesma senha. |
| **Mais › Backup** | Exporta e importa todos os dados em JSON. |
| **Mais › Configurações** | Tudo editável: caixa, reserva, adega, categorias e limites, entradas fixas, dívidas e mês de quitação. |

O seu plano completo (entradas, categorias, contas fixas, adega, reserva, dívidas e plano de quitação) vai junto com o site, **trancado com senha** no arquivo `plano.js` (criptografia AES-256). Na primeira vez que abrir o app num aparelho, ele pede a senha **uma única vez** e carrega tudo. Sem a senha, ninguém consegue ler o arquivo.

> **Dica:** se o dinheiro real do caixa não bater com o do app, use **Configurações › Geral › Conferir caixa**. O app cria um ajuste com a diferença.

---

## 1. Publicar de graça (escolha UMA opção)

O app precisa estar num endereço **https** para poder ser instalado. As duas opções abaixo são gratuitas.

### Opção A: Netlify Drop (a mais fácil, uns 2 minutos)

1. No computador, abra **https://app.netlify.com/drop**.
2. Crie uma conta grátis (dá para entrar com o Google).
3. Arraste a **pasta `financas-familia`** inteira para a área indicada na página.
4. Em alguns segundos aparece um endereço do tipo `https://nome-aleatorio.netlify.app`. Esse é o seu app.
5. (Opcional) Em **Site configuration › Change site name**, troque para algo como `financas-da-familia`.

**Para atualizar depois:** entre no site no Netlify, vá em **Deploys** e arraste a pasta de novo.

### Opção B: GitHub Pages

1. Crie uma conta grátis em **https://github.com**.
2. Clique em **New repository** (botão verde "New"). Nome: `financas`. Deixe **Public** e clique em **Create repository**.
3. Na página seguinte, clique em **uploading an existing file**.
4. Arraste **todo o conteúdo de dentro** da pasta `financas-familia` (os arquivos `index.html`, `app.js` etc. e a pasta `icons`). Depois clique em **Commit changes**.
5. Vá em **Settings › Pages**. Em *Branch*, escolha **main** e **/ (root)** e clique em **Save**.
6. Espere 1 ou 2 minutos e atualize a página. O endereço aparece lá: `https://SEU-USUARIO.github.io/financas/`.

> Observação: no plano grátis o repositório fica público, então o **código** fica visível para quem tiver o link. Os **seus dados** não ficam: eles continuam só no celular.

---

## 2. Instalar no celular

### Android (Chrome)
1. Abra o endereço do app no **Chrome**.
2. Toque em **⋮** (canto superior direito) e depois em **Instalar app** (ou **Adicionar à tela inicial**).
3. Confirme. O ícone **Finanças** aparece junto dos outros apps.
4. Abra uma vez com internet. Depois disso funciona offline.

### iPhone (Safari)
1. Abra o endereço do app no **Safari** (precisa ser o Safari).
2. Toque em **Compartilhar** (o quadrado com a seta para cima).
3. Role e toque em **Adicionar à Tela de Início** e depois em **Adicionar**.
4. Use **sempre pelo ícone**. No iPhone, os dados do app instalado ficam separados dos dados do Safari.

---

## 3. Lembretes e notificações

Abra **Mais › Lembretes**.

- **📅 Adicionar na agenda** (o mais garantido, funciona em qualquer celular): gera um arquivo com os vencimentos dos próximos 12 meses e os dias 5 e 20. Cada evento tem alarme às 9h do dia e às 20h da véspera.
  - **iPhone:** abra o arquivo e toque em **Adicionar todos**.
  - **Android:** abra o arquivo com o **Google Agenda** (ou outro app de agenda) e confirme a importação.
  - Se você mudar o plano, apague os eventos antigos que começam com "Finanças:" e gere de novo.
- **🔔 Ativar notificações:** o app avisa sobre o que vence hoje e amanhã sempre que é aberto. No Android, com o app instalado, o Chrome também pode avisar em segundo plano, quando o sistema permitir. No iPhone, as notificações precisam do **iOS 16.4 ou mais novo** e do app **instalado na Tela de Início**.

---

## 4. Backup (importante!)

Como os dados ficam só no celular, **apagar os dados do navegador, desinstalar o app ou trocar de celular apaga tudo**.

- Faça backup pelo menos uma vez por mês: **Mais › Backup › Compartilhar backup**, e mande para o seu e-mail, WhatsApp, Google Drive ou iCloud.
- Para restaurar (por exemplo, num celular novo): instale o app e vá em **Mais › Backup › Escolher arquivo de backup**.
- O app avisa na tela inicial quando passa de 30 dias sem backup.

---

## 5. Como os cálculos funcionam

- **Saldo em caixa** = caixa inicial + entradas − gastos − pagamentos de dívidas − depósitos na reserva (± ajustes).
- **Sobra prevista do mês** = caixa atual + entradas que ainda faltam receber − o que ainda resta dos limites das categorias − parcelas de dívidas ainda não pagas no mês. É o que deve sobrar para guardar no fim do mês. O texto "Pelo plano do mês" mostra o cálculo teórico (entradas − limites − dívidas).
- Categorias marcadas como **Acumula sobra** (ex.: gás) vão somando o limite mês a mês até a compra.
- **Dívidas:** no mês de quitação, a dívida aparece como **QUITAR** (valor cheio) no lugar dos juros. As demais aparecem como **só juros**. Se você quitar antes, o app recalcula o plano. Se não quitar no mês previsto, ela aparece como **atrasada**.
- **Plano de guardar:** sobra do mês = entradas garantidas − limites das categorias (inclusive "Viver bem") − dívidas do mês. Entradas marcadas como incertas só contam quando chegam. Até a meta da reserva, toda a sobra vai para ela. Depois, vai o valor de investir e a folga do caixa, e o resto completa a meta 2. Tudo editável em Configurações › Geral › Plano de guardar.
- **Adega:** o limite de hoje volta ao valor diário todo dia. O envelope 1 vai do dia 5 ao dia 19, e o envelope 2 vai do dia 20 ao dia 4 do mês seguinte.

---

## 6. Para quem for mexer no código

- São arquivos estáticos (HTML, CSS e JavaScript puro), sem nenhuma dependência e sem etapa de build.
- Para testar no computador, rode `python3 -m http.server 8000` dentro da pasta e abra `http://localhost:8000`.
- Para simular outra data: `http://localhost:8000/?hoje=2027-01-19`.
- **Ao publicar uma atualização**, mude `VERSAO` no começo do `sw.js` (por exemplo, `v1.0.1`). Assim os celulares baixam a versão nova. Ela aparece na segunda vez que o app for aberto.

```
financas-familia/
├── index.html            estrutura da página
├── styles.css            visual (tema claro e escuro automático)
├── app.js                toda a lógica e os dados iniciais (função padrao())
├── contas.js             contas fixas e contas parceladas
├── cofrinhos.js          cofrinhos (livres e obrigatórios com meta e data)
├── sync.js               sincronização criptografada entre aparelhos (gist do GitHub)
├── sw.js                 funcionamento offline e lembretes em segundo plano
├── manifest.webmanifest  nome, ícone e cores do app instalado
├── icons/                ícones
└── .nojekyll             necessário para o GitHub Pages
```
