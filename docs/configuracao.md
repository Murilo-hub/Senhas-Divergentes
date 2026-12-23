# Configuração

Só é preciso fazer isto uma vez, ou ao montar uma cópia do painel.

## 1. Banco de dados (Supabase)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Em **SQL Editor > New query**, cole o conteúdo de [`supabase/schema.sql`](../supabase/schema.sql) e clique em **Run**. Pode rodar de novo quando o arquivo mudar: nada é apagado.
3. Em **Authentication > Users**, crie o usuário do time e marque **Auto Confirm User**.
4. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up**. Sem isso, qualquer pessoa pode criar uma conta e ler os dados.
5. No `script.js`, em `CONFIG.SUPABASE`, preencha:

| Campo | Valor |
|---|---|
| `url` | Endereço do projeto no Supabase |
| `chave` | Chave pública (*Publishable key* ou *anon key*); nunca a `secret` ou a `service_role` |
| `emailPadrao` | Usuário do time, que já aparece preenchido no login |

O plano gratuito pausa o projeto depois de uma semana sem uso e não faz backup automático. Use **Exportar backup**, no quadro do banco, de vez em quando.

## 2. Publicação (Vercel)

1. Em [vercel.com](https://vercel.com), importe este repositório.
2. Em **Framework Preset**, escolha **Other** e deixe o comando de build vazio.
3. Clique em **Deploy**.

Depois disso, cada alteração na `main` atualiza o site, e cada pull request ganha um endereço de prévia. O `.vercelignore` deixa fora do site o que não faz parte do painel.

## 3. Ajustes do painel

Ficam no `CONFIG`, no começo do `script.js`:

| Ajuste | O que muda |
|---|---|
| `CDS` | CDs aceitos na planilha |
| `PRAZO_PRIORIDADE` | Prazo, em minutos, por tipo de divergência |
| `PRAZO_SO_EXPEDIENTE` | Se o prazo para de contar fora do horário comercial |
| `EXPEDIENTE` e `FERIADOS` | Horário comercial e dias sem expediente |
| `TURNOS` | Turnos do filtro do topo |
| `COLUNAS` | Nomes de coluna aceitos na planilha |
| `STATUS_DESFECHO` | Quais textos de STATUS contam como resolvida ou recusada |

Responsáveis por categoria, e-mails da ADM e cadastro de produtos são preenchidos no painel, na aba **Categorias**.
