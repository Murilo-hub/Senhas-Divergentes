# Painel de senhas divergentes

[![Verificação](https://github.com/Murilo-hub/Senhas-Divergentes/actions/workflows/verificar.yml/badge.svg?branch=main)](https://github.com/Murilo-hub/Senhas-Divergentes/actions/workflows/verificar.yml)

Painel web para acompanhar as notas fiscais com divergência comercial ou tributária no recebimento dos CDs: o que está em aberto, o que passou do prazo, quem precisa ser cobrado e quais fornecedores e categorias demoram mais para resolver.

**[Abrir o painel](https://senhas-divergentes.vercel.app)** · [Configuração](docs/configuracao.md) · [Como alterar o projeto](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/painel-escuro.png">
  <img src="docs/imagens/painel-claro.png" alt="Aba Painel com os filtros, os indicadores e o quadro de fornecedores">
</picture>

<sub>Todas as imagens usam dados fictícios.</sub>

## O que ele faz

- **Lê a planilha do Continuum** (`.xls`, `.xlsx`, `.xlsm` ou `.csv`) e separa sozinho as NFs que tiveram divergência.
- **Controla o prazo** de cada NF no horário comercial: 1 hora para comercial e 3 horas para tributária.
- **Monta o e-mail de prioridade** no Outlook Web, já com os responsáveis da categoria.
- **Compara fornecedores e categorias** por quantidade de divergências e tempo de resolução.
- **Sugere a categoria** de cada NF pelos itens da senha, pelo cadastro de produtos ou pelas regras do time.
- **Compartilha o histórico** com o time por um banco de dados com login.
- **Exporta para Excel** e gera uma imagem da aba aberta para colar no e-mail ou no Teams.

<details>
<summary><b>Ver mais telas</b></summary>

**Base detalhada:** cada NF com status, prazo e número do chamado

![Tabela de NFs, com as que passaram do prazo em vermelho](docs/imagens/base-detalhada.png)

**Fornecedores:** quantidade de divergências × tempo médio de resolução

![Gráfico de fornecedores dividido em quatro grupos](docs/imagens/fornecedores.png)

</details>

## Testar em 1 minuto

1. Baixe a [base de exemplo](exemplos/base-exemplo.csv), que só tem dados fictícios.
2. Baixe o projeto em **Code > Download ZIP**, descompacte e abra o `index.html` no navegador.
3. Clique em **Carregar planilha** e escolha a base de exemplo.

Não entre no banco durante o teste: conectado, o que você carrega vai para o histórico do time.

O uso no dia a dia está explicado na aba **Como usar** do próprio painel.

## Como funciona

O painel é um site estático, sem etapa de build. A planilha é lida no navegador e só vai para o banco quando a pessoa entra com o login do time.

```mermaid
flowchart LR
  P[Planilha do Continuum] --> N[Painel no navegador]
  N <-->|com login| S[(Banco Supabase)]
  N --> O[E-mail no Outlook Web]
  N --> X[Excel e imagem]
  G[GitHub: branch main] -->|publica| V[Vercel]
  V --> N
```

| Caminho | O que tem |
|---|---|
| `index.html` | Estrutura da página e textos de ajuda |
| `style.css` | Visual, com índice no começo do arquivo |
| `script.js` | Toda a lógica, com índice no começo do arquivo; os ajustes ficam em `CONFIG` |
| `supabase/schema.sql` | Tabelas e regras de acesso do banco |
| `exemplos/` | Base fictícia para testes |
| `tests/` | Verificação que roda a cada envio ao GitHub |

## Segurança

- **Nunca envie planilhas reais para o repositório.** O `.gitignore` bloqueia Excel, CSV e backups no git, mas não o envio pelo site do GitHub.
- A chave do Supabase no `script.js` é a pública. Quem protege os dados são o login e as regras do `schema.sql`. A chave `secret` ou `service_role` nunca entra no código.
- Os e-mails dos responsáveis ficam no banco, não aqui.

## Uso

Projeto de uso interno, sem licença de código aberto. Nome e logo do Assaí pertencem aos seus donos.

Desenvolvido por **Serilo**.
