# Como alterar o projeto

A `main` é o que está no ar: tudo o que entra nela vai para o site. Por isso, altere em outra branch e abra um pull request.

## Pelo site do GitHub

1. Abra o arquivo e clique no lápis.
2. Cole só o trecho que mudou, em vez do arquivo inteiro. Assim você não apaga o que outra pessoa alterou.
3. Em **Commit changes**, escreva o que mudou (por exemplo, "Filtro por turno na Base detalhada") e escolha **Create a new branch**.
4. Abra o pull request e espere a **Verificação** ficar verde.
5. Confira a prévia da Vercel e clique em **Merge**.

Se a mudança mexe em mais de um arquivo, coloque todos na mesma branch antes do merge. Publicar um sem o outro pode derrubar o painel.

## Verificação

Roda sozinha a cada pull request. Para rodar no seu computador, com o Node.js instalado:

```bash
# Rápida, sem instalar nada
node tests/verificar.mjs

# Completa, abrindo o painel num navegador
cd tests
npm ci
npx playwright install chromium
npm test
```

A primeira confere sintaxe, arquivos que faltam e elementos usados no `script.js` que não existem no `index.html`. A segunda carrega a base fictícia e passa por todas as abas, sem acessar o banco.

## Cuidados

- Não envie planilhas reais, backups, senhas nem chaves secretas.
- Mudou o `supabase/schema.sql`? Rode o arquivo de novo no Supabase antes de publicar.
- Mudou algo que o time usa? Atualize também a aba **Como usar**, no `index.html`.
