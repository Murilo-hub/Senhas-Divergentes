/* script.js: toda a lógica do painel de senhas divergentes.

   Índice (procure pelo número e título, ex.: "9. CATEGORIAS"):
    1. CONFIGURAÇÃO
    2. UTILITÁRIOS
    3. ESTADO DO PAINEL
    4. CDs
    5. EXPEDIENTE E TEMPO
    6. NF: STATUS, PRAZO E MOTIVO
    7. LEITURA DA PLANILHA DO CONTINUUM
    8. FORNECEDORES UNIFICADOS
    9. CATEGORIAS
   10. PROGRAMAÇÃO DE AGENDAS (itens por senha)
   11. RESPONSÁVEIS POR CATEGORIA
   12. FILTROS DO TOPO
   13. BANCO DE DADOS (Supabase)
   14. DESENHO DA TELA: GERAL
   15. ABA PAINEL
   16. ABA BASE DETALHADA
   17. ABA CATEGORIAS
   18. E-MAIL DE PRIORIDADE (Outlook na Web)
   19. EXPORTAR PARA EXCEL
   20. EVENTOS (cliques e mudanças na tela)
   21. INÍCIO
   22. ABA CONSULTAR SENHA
   23. CAPTURA DE TELA
*/

/* =====================================================================
   1. CONFIGURAÇÃO
   Ajustes simples do painel. Mexa aqui antes de mexer no resto do código.
   ===================================================================== */
const CONFIG = {
  // Banco de dados do time (Supabase). url: endereço do projeto. chave: a chave PÚBLICA (Publishable key ou anon key).
  // Nunca coloque aqui a chave secret / service_role. As tabelas são criadas pelo arquivo supabase/schema.sql.
  SUPABASE: {
    url: 'https://ayjitqikgfvjfrynniod.supabase.co',
    chave: 'sb_publishable_4a3GRMlPCVXYGCQjzteNng_ThyO13eX',
    intervaloSeg: 15,           // de quantos em quantos segundos buscar o que os colegas alteraram
    emailPadrao: 'divergencias@assai.com' // usuário único do time: já vem preenchido no login (só falta a senha)
  },
  // E-mail de prioridade: abre no Outlook na Web (no navegador), sem depender do Outlook instalado.
  // Os responsáveis de cada categoria vêm do arquivo de responsáveis (aba Categorias). A ADM vai sempre em cópia;
  // a ADM Tributária, quando a divergência é tributária. Vários endereços: separe com ponto e vírgula.
  EMAIL: {
    outlookWeb: 'https://outlook.office.com/mail/deeplink/compose',
    adm: '',                    // deixe vazio: os e-mails da ADM ficam no banco (aba Categorias > Responsáveis), não no código
    admTributaria: ''           // (se preencher aqui, vale só quando o banco não tiver nenhum)
  },
  TOP_N: 10,                    // quantos itens mostrar em cada ranking
  DISPERSAO_MIN_DIV: 2,         // no gráfico quantidade × tempo, só fornecedores com pelo menos tantas divergências (1 vira poluição visual)
  METRICA_TEMPO: 'media',       // 'media' ou 'mediana' (tempo de resolução por categoria, em horas)
  // CDs que usam o painel: só entram linhas destes CDs (pelo número ou pelo nome, sem acento e sem maiúsculas).
  // Para incluir outro CD, acrescente uma linha. Cada computador escolhe o seu CD no filtro do topo.
  CDS: [
    { codigo: '910', nome: 'Arujá' },
    { codigo: '956', nome: 'Anhanguera' },
    { codigo: '915', nome: 'Cajamar' }
  ],
  STATUS_DIVERGENTE: ['divergente'], // STATUS de NF ainda em divergência (em aberto)
  STATUS_IGNORAR: ['cancel'],   // senhas com STATUS que contém um destes textos (ex.: CANCELADA, CANCELADO) não entram no painel
  // Desfecho pelo STATUS da planilha (o texto contém…; sem acento e sem maiúsculas). Vale o primeiro que casar.
  // A NF entra no painel se TEVE divergência (veja montarRegistros), qualquer que seja o STATUS: o STATUS só diz como terminou.
  STATUS_DESFECHO: [
    ['divergen', ''],           // ainda em divergência: em aberto
    ['recus',    'recusa'],     // recusada: total ou parcial pela coluna TIPO RECUSA
    ['finaliz',  'resolvida'], ['liberad', 'resolvida'], ['conclu', 'resolvida'], ['encerr', 'resolvida'], ['recebid', 'resolvida']
  ],
  SEM_DIVERGENCIA: ['sem divergencia','ok'], // se a planilha não tiver STATUS: textos de "DIVERGÊNCIA DOS PEDIDOS" que contam como sem divergência
  // PRAZOS (em minutos), contados do início do chamado: INI DIV da planilha; sem ele, a hora em que o status virou "Chamado aberto"; sem ele, a agenda.
  PRAZO_PRIORIDADE: { com: 60, tri: 180, nd: 60 }, // sem solução depois disso: pedir prioridade e mandar e-mail (nd = tipo não informado)
  AVISO_ANTES_MIN: 15,          // tantos minutos antes do prazo a NF fica amarela ("vence em breve")
  PRAZO_SO_EXPEDIENTE: true,    // true: os prazos só correm no expediente (EXPEDIENTE, dias úteis); false: contam o tempo corrido
  PRAZO_RECUSA_MIN: 60,         // depois de pedir prioridade: sem solução em tanto tempo, recusar a NF
  AVISO_RECUSA_MIN: 30,         // depois de pedir prioridade: a partir daqui já mostra "avaliar recusa"
  // Motivo padronizado da divergência, pelo texto de DIVERGÊNCIA DOS PEDIDOS (minúsculo, sem acento). Vale o primeiro que casar.
  MOTIVOS: [
    ['ICMS / ST',          '\\b(icms|st|substituicao tributaria|mva|difal|fcp)\\b'],
    ['IPI',                '\\bipi\\b'],
    ['PIS / COFINS',       '\\b(pis|cofins)\\b'],
    ['NCM',                '\\bncm\\b'],
    ['CFOP',               '\\bcfop\\b'],
    ['CST / CSOSN',        '\\b(cst|csosn)\\b'],
    ['Outros tributos',    '\\b(aliquot\\w*|tribut\\w*|imposto\\w*|fiscal)\\b'],
    ['Preço',              '\\b(preco\\w*|valor\\w*|custo|desconto\\w*|bonifica\\w*)\\b'],
    ['Quantidade',         '\\b(quantidade\\w*|qtd\\w*|falta\\w*|sobra\\w*|excesso|a mais|a menos)\\b'],
    ['Produto / cadastro', '\\b(produto\\w*|item|itens|sku|ean|codigo|embalage\\w*|unidade|fator|cadastr\\w*)\\b'],
    ['Pedido',             '\\b(pedido\\w*|cancelad\\w*)\\b'],
    ['Prazo de pagamento', '\\b(prazo|condicao|pagamento|vencimento|boleto)\\b']
  ],
  // Expediente do Comercial e do Tributário, usado no "tempo útil" e nas faixas de horário de abertura dos chamados
  EXPEDIENTE: { ini: 8, fim: 18, pertoDoFim: 16 },  // das 08h às 18h; a partir das 16h conta como "perto do fim do expediente"
  // Dias úteis: segunda a sexta, menos os feriados. Os nacionais de data fixa e os móveis marcados abaixo são calculados sozinhos.
  FERIADOS: {
    fixos: ['01/01', '21/04', '01/05', '07/09', '12/10', '02/11', '15/11', '20/11', '25/12'],
    carnaval: true, sextaSanta: true, corpusChristi: true,   // feriados móveis (mude para false se o setor trabalha)
    extras: []                  // estaduais, municipais ou pontes: 'dd/mm' (todo ano) ou 'dd/mm/aaaa'. Ex.: ['25/01', '09/07']
  },
  // Confiança da categoria automática: parte dos produtos do fornecedor (ou das escolhas do time) na categoria sugerida
  CONFIANCA: { alta: 0.8, media: 0.6 },   // 80% ou mais: alta; de 60% a 80%: média; abaixo de 60%: "⚠ Conferir"
  // Turnos do filtro do topo, pela hora da DATA/HORA AGENDA. Quando fim é menor que ini, o turno passa da meia-noite.
  TURNOS: [
    { nome: '1º turno (06h às 14h)', ini: 6,  fim: 14 },
    { nome: '2º turno (14h às 22h)', ini: 14, fim: 22 },
    { nome: '3º turno (22h às 06h)', ini: 22, fim: 6 }
  ],
  // Categoria pelo fornecedor: parte do nome do fornecedor : categoria.
  // Vale para as NFs sem categoria na planilha e sem escolha manual. As regras criadas na aba Categorias somam-se a estas.
  // Fornecedores que são o mesmo mas que nenhuma regra automática une (nomes realmente diferentes). Pares: ['nome 1', 'nome 2'].
  // Também dá para unir pela aba Categorias (fica no banco, para o time todo).
  FORNECEDOR_UNIR: [
    ['ITAMBE COM', 'ITAMBE MINAS']
  ],
  FORNECEDOR_CATEGORIA: {
    // exemplo: 'NOME DO FORNECEDOR': 'LÍQUIDA 4 – CERVEJA, CIGARROS',
  },
  // Categorias do seletor SÓ quando não há arquivo de PLUs carregado. Com o arquivo, a lista vem das categorias dele
  // (sem a descrição entre parênteses: "Bazar2 (Faça você mesmo)" vira "Bazar2"), agrupadas pelo nome sem o número.
  // Para incluir, tirar ou renomear, edite aqui. Uma categoria escolhida e depois renomeada continua aparecendo na NF com o nome antigo.
  CATEGORIAS: {
    'MERCEARIA I': [
      'MERCEARIA – LEITE EM PÓ, ALIM. INFANTIL, ACHOCOLATADO, LEITE COND, CREME DE LEITE, BOMBOM E BEBIDA PROTEICA',
      'MERCEARIA 3 – SALGADINHOS, SNACKS',
      'MERCEARIA – MATINAIS, CHÁ, CONFEITARIA',
      'MERCEARIA – BOMBONIERE E CHOCOLATES'
    ],
    'MERCEARIA II': [
      'MERCEARIA 7 – BISCOITOS, MASSAS',
      'MERCEARIA 8 – COND, MOLHOS, ENLATADOS',
      'MERCEARIA 9 – FARINÁCEOS, TEMPEROS, SAL',
      'MERCEARIA 10 – INSTITUCIONAIS',
      'MERCEARIA 11 – CONSERVAS, AZEITE'
    ],
    'LÍQUIDA': [
      'LÍQUIDA 1 – REFRIGERANTES, TÔNICA',
      'LÍQUIDA 2 – SUCOS, CHÁ, SOJA',
      'LÍQUIDA 3 – DESTILADOS, VINHOS',
      'LÍQUIDA 4 – CERVEJA, CIGARROS',
      'LÍQUIDA 5 – ENERGÉTICO, ÁGUA MINERAL, ISOTÔNICOS'
    ],
    'BAZAR': [
      'BAZAR 1 – DESCARTÁVEIS',
      'BAZAR 3 – PET',
      'BAZAR 5 – UTENSÍLIOS DOMÉSTICOS',
      'BAZAR 8 – PLÁSTICOS/LAZER',
      'BAZAR 9 – UTILIDADES DE LIMPEZA'
    ],
    'DPH I – PERFUMARIA': [
      'DPH 1 – PAPEL HIG, FRALDAS',
      'DPH 2 – HIGIENE BUCAL',
      'DPH 3 – CUIDADOS COM A PELE',
      'DPH 4 – CABELO',
      'DPH 5 – SABONETES E LÂMINAS'
    ],
    'DPH II – LIMPEZA': [
      'DPH 5 – LAVA ROUPAS, AMACIANTE E LIMPADORES',
      'DPH 6 – DET, ESPONJA, INSET, ÁLCOOL, SABÃO BARRA',
      'DPH 7 – ÁGUA SANIT, LIMPEZA DE SUPERFÍCIES, DESINFETANTE'
    ],
    'COMMODITIES': [
      'BÁSICO 1 – AÇÚCAR, LEITE UHT, TRIGO',
      'BÁSICO 2 – ARROZ, FEIJÃO, ÓLEO DE SOJA E ESPECIAIS, CESTA BÁSICA',
      'BÁSICO 1 E 2 – ÓLEO DE SOJA E TRIGO',
      'BÁSICO 3 – CAFÉ E CHÁ'
    ]
  },
  // Começos de código de categoria que são o mesmo grupo (ex.: BAZ9 é do grupo BAZAR). Para incluir: 'ABREVIADO': 'NOME DO GRUPO'.
  CATEGORIA_SINONIMOS: { BAZ: 'BAZAR' },
  // Se o texto de "DIVERGÊNCIA DOS PEDIDOS" casar com esta expressão (minúsculo, sem acento), a senha é tributária. O resto é comercial.
  REGEX_TRIBUTARIA: '\\b(tribut\\w*|aliquot\\w*|imposto\\w*|icms|ipi|pis|cofins|ncm|cfop|cst|fiscal)\\b',
  MAX_LINHAS_BASE: 300,         // linhas desenhadas de cada vez na Base detalhada (o botão "Mostrar mais" desenha mais)
  CSV_INICIAL: '',              // cole aqui um CSV para o painel já abrir com seus dados (senão abre vazio, esperando a planilha)
  // nome interno : nomes aceitos no cabeçalho (sem acento, minúsculo, sem símbolos: "DATA/HORA AGENDA" vira "data hora agenda")
  COLUNAS: {
    senha:       ['senha'],
    agenda:      ['data hora agenda','data agenda','agenda'],
    cd:          ['cd','centro de distribuicao'],
    fornecedor:  ['fornecedor'],
    divergencia: ['divergencia dos pedidos','divergencia'],
    // opcionais: se não existirem na planilha, o painel avisa o que falta
    status:      ['status','situacao'],
    // início e fim da tratativa de cada tipo: definem o tipo (se a divergência vier vazia), a resolução e o tempo
    iniCom:      ['ini div com','inicio div com','inicio divergencia comercial'],
    fimCom:      ['fim div com','fim divergencia comercial'],
    iniTri:      ['ini div trib','inicio div trib','inicio divergencia tributaria'],
    fimTri:      ['fim div trib','fim divergencia tributaria'],
    nf:          ['nf','nota fiscal','numero nf','numero da nf','n nf'],
    cnpj:        ['cnpj','cnpj fornecedor','cnpj do fornecedor','cnpj emitente'],
    categoria:   ['categoria','categoria do produto'],
    resolucao:   ['data resolucao','data de resolucao','resolucao','data solucao'],
    // chegada do veículo (para o "tempo de espera no pátio" do e-mail de prioridade)
    chegada:     ['data hora cheg','chegada','data hora chegada','data chegada','hora chegada','chegada veiculo','entrada','data entrada','entrada patio','portaria','data portaria','entrada portaria'],
    liberacao:   ['hora liberacao','data hora liberacao','liberacao'],   // saída do veículo (fim do tempo de pátio)
    // tempo em divergência calculado pelo próprio Continuum (ex.: 06:38:46): mostra que a NF teve divergência mesmo depois de encerrada
    tempoDivCom: ['tempo div com','tempo divergencia comercial'],
    tempoDivTri: ['tempo div trib','tempo divergencia tributaria'],
    // desfecho das recusas
    tipoRecusa:    ['tipo recusa','tipo de recusa'],      // TOTAL ou PARCIAL
    setorRecusa:   ['setor recusa','setor da recusa'],
    motivoRecusa:  ['motivo recusa','motivo da recusa'],
    detalheRecusa: ['detalhe recusa','detalhe da recusa'],
    pedidos:       ['pedidos c5','pedidos','pedido'],
    pedidosNf:     ['pedidos nf']
  },
  OBRIGATORIAS: ['senha','agenda','cd','fornecedor'],
  // e pelo menos UMA coluna que mostre a divergência (texto, horários ou tempo de divergência, ou o STATUS)
  COLUNAS_DIVERGENCIA: ['divergencia','iniCom','fimCom','iniTri','fimTri','tempoDivCom','tempoDivTri','status'],
  // Arquivo de produtos (Excel ou CSV) da aba Categorias: liga o fornecedor (pelo nome ou CNPJ) a uma categoria.
  // Em cada coluna vale o primeiro nome da lista que existir no arquivo. É preciso ter Categoria e Fornecedor (ou CNPJ).
  // Se nenhum nome bater, Fornecedor e Categoria aceitam qualquer coluna que contenha a palavra (ex.: "DESC FORNECEDOR"), menos colunas de código.
  COLUNAS_PRODUTOS: {
    plu:        ['plu','cod plu','codigo plu','codigo do item','cod item','codigo','cod produto','codigo produto','codigo do produto','codigo interno','cod interno','sku'],
    ean:        ['ean','ean13','gtin','cod barras','codigo de barras','codigo barras'],
    fornecedor: ['fornecedor','nome fornecedor','nome do fornecedor','fornecedor nome','desc fornecedor','descricao fornecedor','fornecedor principal','razao social','razao social fornecedor'],
    cnpj:       ['cnpj','cnpj fornecedor','cnpj do fornecedor'],
    categoria:  ['categoria','desc categoria','descricao categoria','nome categoria','categoria produto','sub categoria','subcategoria','secao','departamento','familia']
  },
  // Palavras ignoradas ao comparar nomes de fornecedor (base x arquivo de produtos): "NESTLE BRASIL LTDA" e "NESTLE" contam como o mesmo.
  PALAVRAS_EMPRESA: ['ltda','sa','s a','me','epp','eireli','cia','companhia','comercio','comercial','industria','industrial','ind','com',
    'distribuidora','distribuicao','dist','atacadista','atacado','de','do','da','dos','das','e','brasil','brasileira','grupo','group',
    'alimentos','alimenticios','produtos','bebidas','cosmeticos','higiene','limpeza','embalagens','foods','food','participacoes',
    'importadora','importacao','exportacao','imp','exp','servicos','logistica'],
  LINHAS_PARA_ACHAR_CABECALHO: 50  // exportações às vezes têm linhas de título antes do cabeçalho
};

/* =====================================================================
   2. UTILITÁRIOS
   Funções pequenas usadas no painel inteiro: texto, números, datas, durações,
   contagens e o que fica guardado no navegador (localStorage e IndexedDB).
   ===================================================================== */

// ----- Texto e números -----
const $ = id => document.getElementById(id);
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); // texto para comparar: sem acento, minúsculo, sem símbolos ("Ação/Já" -> "acao ja")
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); // texto seguro para pôr no HTML
const nf = n => n.toLocaleString('pt-BR', {maximumFractionDigits: 1}); // número no formato brasileiro (1.234,5)
const pct = x => Math.round(x * 100) + '%'; // 0.8 -> "80%"
const codigo = v => { const t = String(v ?? '').trim().toUpperCase(); return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t; }; // compara códigos sem zeros à esquerda

// ----- Datas e durações -----
const FMT_DATA = new Intl.DateTimeFormat('pt-BR'), FMT_DATA_HORA = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short', timeStyle:'short'}); // prontos: criar a cada chamada é lento
const dataBR = d => d ? FMT_DATA.format(d) : ''; // "15/03/2026"
const dataHoraBR = d => d ? FMT_DATA_HORA.format(d) : ''; // "15/03/2026 14:30"
const dataCampo = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; // data -> "2026-03-15" (campo de data do HTML)
const diaSoma = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); // meia-noite do dia d + n dias
const hh = n => { // duração em horas -> "10:54" (horas:minutos); a partir de 24 h, com os dias na frente: "8d 18:00"
  const m = Math.round(n * 60), d = Math.floor(m / 1440), r = m % 1440;
  const t = String(Math.floor(r / 60)).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0');
  return d ? d + 'd ' + t : t;
};
const minutos = m => m < 60 ? Math.round(m) + ' min' : hh(m / 60); // minutos -> "45 min" ou "02:30"
function duracaoTexto(h){ // duração em texto para o e-mail: "45 min", "2h30", "1 dia e 3h20"
  const m = Math.round(h * 60); if(m < 60) return m + ' min';
  const dias = Math.floor(m / 1440), r = m % 1440, hr = Math.floor(r / 60), mi = r % 60, t = r ? hr + 'h' + (mi ? String(mi).padStart(2, '0') : '') : '';
  return dias ? dias + (dias === 1 ? ' dia' : ' dias') + (t ? ' e ' + t : '') : t;
}

// ----- Contagens -----
function contar(lista, chave){ const m = new Map(); for(const x of lista) m.set(chave(x), (m.get(chave(x)) || 0) + 1); return m; } // Map chave -> quantidade
function agrupar(lista, chave){ const m = new Map(); for(const x of lista){ const k = chave(x); if(!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; } // Map chave -> itens
const maisFrequente = m => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; // Map valor -> quantidade: o valor mais comum
function distribuicao(m){ // Map categoria -> quantidade: a mais comum, a parte dela no total e o total
  let total = 0, cat = '', top = 0; for(const [c, n] of m){ total += n; if(n > top){ top = n; cat = c; } }
  return total ? { cat, top, total, share: top / total } : null;
}
function mediana(v){ const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; } // valor do meio da lista

// ----- Guardado no navegador -----
// Nomes dos espaços em que este navegador guarda as escolhas. Não mude: o que já estava guardado se perderia.
const CHAVES = {
  resolucoes: 'painel-senhas-resolucoes', categorias: 'painel-senhas-categorias', tipos: 'painel-senhas-tipos',
  chamados: 'painel-senhas-chamados', status: 'painel-senhas-status', regras: 'painel-senhas-regras-fornecedor',
  fornecedores: 'painel-senhas-fornecedores', cd: 'painel-senhas-cd', metrica: 'painel-senhas-metrica', sessao: 'painel-senhas-sessao'
};
// localStorage: escolhas pequenas (status, categorias, CD...). Sem acesso (navegador bloqueado), o painel segue sem guardar.
function lerSalvo(chave = CHAVES.resolucoes){ try{ return JSON.parse(localStorage.getItem(chave) || '{}'); }catch(e){ return {}; } }
function gravarSalvo(o, chave = CHAVES.resolucoes){ try{ localStorage.setItem(chave, JSON.stringify(o)); }catch(e){} }
const lerTexto = chave => { try{ return localStorage.getItem(chave) || ''; } catch(e){ return ''; } }; // texto simples guardado neste navegador
const gravarTexto = (chave, v) => { try{ localStorage.setItem(chave, v); } catch(e){} };
// IndexedDB: dados maiores (cópia do histórico, arquivo de produtos, programação, responsáveis)
function idb(modo, fn){ return new Promise((ok, erro) => { const r = indexedDB.open('painel-senhas', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => erro(r.error);
  r.onsuccess = () => { try{ const t = r.result.transaction('kv', modo), q = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => erro(t.error); } catch(e){ erro(e); } }; }); } // erro na hora também encerra
const idbLer = k => idb('readonly', s => s.get(k)).catch(() => null); // lê do IndexedDB (null se não houver ou der erro)
const idbGravar = (k, v) => idb('readwrite', s => s.put(v, k)).catch(() => null); // grava no IndexedDB (erro não derruba o painel)

// ----- Arquivos -----
function decodificar(buf){ // texto: tenta UTF-8 e cai para Windows-1252 (Excel antigo)
  try{ return new TextDecoder('utf-8', {fatal:true}).decode(buf); } catch(e){ return new TextDecoder('windows-1252').decode(buf); }
}
function ligarArquivo(botao, entrada, carregar){ // o botão abre a escolha do arquivo; o arquivo escolhido vai para carregar()
  if(botao) $(botao).onclick = () => $(entrada).click();
  $(entrada).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if(f) carregar(f); }; // limpa: dá para escolher o mesmo arquivo de novo
}
function baixar(blob, nome){ const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } // baixa um arquivo gerado no navegador

/* =====================================================================
   3. ESTADO DO PAINEL
   O que o painel tem em memória: a base carregada, o histórico do banco, a visão escolhida
   e o "ciclo de desenho" (lista filtrada e prazos calculados uma vez por atualização da tela).
   ===================================================================== */
let DADOS = [];            // senhas da base carregada agora
let BASE_REAL = false;     // a base carregada veio de um arquivo (e não do CSV_INICIAL)?
const HIST = new Map();    // histórico do banco de dados: id (senha|NF) -> registro
let VISAO = 'base';        // o que o painel mostra: 'base' (base carregada) ou 'hist' (histórico completo)
const SEM_CATEGORIA = '(sem categoria)';
const NOME_TIPO = {com: 'Comercial', tri: 'Tributária', nd: 'Não informada'}; // nd: DIVERGÊNCIA DOS PEDIDOS vazia
const todas = () => VISAO === 'hist' && (BANCO.ok || BANCO.copia) ? [...HIST.values()].filter(d => !d.cancelada) : DADOS; // senhas da visão escolhida (base ou histórico); canceladas ficam de fora
const todosRegistros = () => [...new Set([...DADOS, ...HIST.values()])]; // base carregada + histórico, sem repetir
const acharRegistro = id => HIST.get(id) || DADOS.find(x => x.id === id); // NF pelo id (senha|NF), no histórico ou na base
let CAT_SUJO = true; // categorias precisam ser recalculadas (arquivo de PLUs, regras ou escolhas do time mudaram)
let LIMITE_BASE = CONFIG.MAX_LINHAS_BASE; // quantas linhas a Base detalhada desenha agora ("Mostrar mais" aumenta)
// Ciclo de desenho: a lista filtrada e o prazo de cada NF são calculados uma vez por atualização da tela, e não a cada uso.
let CICLO = { agora: new Date(), vis: null, prazos: new WeakMap(), uteis: new WeakMap() };
function novoCiclo(){ CICLO = { agora: new Date(), vis: null, prazos: new WeakMap(), uteis: new WeakMap() }; } // começa uma nova atualização da tela
const visiveis = () => CICLO.vis || (CICLO.vis = todas().filter(passaFiltro)); // senhas que o painel mostra: as da visão, com os filtros do topo
const prazoC = d => { let p = CICLO.prazos.get(d); if(!p){ p = prazo(d, CICLO.agora); CICLO.prazos.set(d, p); } return p; }; // prazo da NF, calculado uma vez por ciclo

/* =====================================================================
   4. CDs
   Os CDs do CONFIG: reconhece o CD pelo número ou pelo nome.
   ===================================================================== */
function codigoDoCD(t){ // texto da coluna CD -> código de um dos CDS do CONFIG ('' se não for nenhum)
  const n = ' ' + norm(t) + ' ';
  return CONFIG.CDS.find(c => n.includes(' ' + norm(c.codigo) + ' ') || (c.nome && n.includes(' ' + norm(c.nome) + ' ')))?.codigo || '';
}
const nomesCDs = () => CONFIG.CDS.map(c => c.codigo + ' ' + c.nome).join(', '); // "910 Arujá, 956 Anhanguera, ..."
const nomeDoCD = cod => { const c = CONFIG.CDS.find(x => x.codigo === cod); return c ? c.codigo + ' ' + c.nome : cod; }; // "910" -> "910 Arujá"
const doCD = d => !FILTRO.cd || d.cdCod === FILTRO.cd; // a NF é do CD escolhido no topo? (usado na exportação)

/* =====================================================================
   5. EXPEDIENTE E TEMPO
   Dias úteis, feriados (fixos e móveis), tempo útil (só dentro do expediente) e as médias
   de tempo de resolução. "Corrido" conta tudo; "Útil" conta só 08h–18h de segunda a sexta.
   ===================================================================== */

// ----- Dias úteis e feriados -----
const chaveDia = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
const FERIADOS_ANO = new Map();
function pascoa(a){ // domingo de Páscoa (algoritmo de Meeus)
  const b = a % 19, c = Math.floor(a / 100), e = a % 100, f = Math.floor(c / 4), g = c % 4, h = Math.floor((c + 8) / 25), i = Math.floor((c - h + 1) / 3);
  const j = (19 * b + c - f - i + 15) % 30, k = Math.floor(e / 4), l = e % 4, m = (32 + 2 * g + 2 * k - j - l) % 7, n = Math.floor((b + 11 * j + 22 * m) / 451);
  const mes = Math.floor((j + m - 7 * n + 114) / 31), dia = ((j + m - 7 * n + 114) % 31) + 1; return new Date(a, mes - 1, dia);
}
function feriados(a){ // conjunto 'dd/mm' dos feriados do ano a
  if(FERIADOS_ANO.has(a)) return FERIADOS_ANO.get(a);
  const F = CONFIG.FERIADOS, s = new Set(F.fixos), p = pascoa(a), mov = n => s.add(chaveDia(diaSoma(p, n)));
  if(F.carnaval){ mov(-48); mov(-47); } if(F.sextaSanta) mov(-2); if(F.corpusChristi) mov(60);
  for(const x of F.extras || []){ const [d, m, y] = String(x).split('/'); if(!y || +y === a) s.add(d.padStart(2, '0') + '/' + m.padStart(2, '0')); }
  FERIADOS_ANO.set(a, s); return s;
}
const ehDiaUtil = d => { if(!(d instanceof Date) || isNaN(d)) return false; const w = d.getDay(); return w >= 1 && w <= 5 && !feriados(d.getFullYear()).has(chaveDia(d)); }; // segunda a sexta, menos feriados
function minutosUteis(ini, fim){ // minutos entre ini e fim que caem no expediente (08h–18h) de dias úteis
  if(!ini || !fim || fim <= ini) return 0;
  const E = CONFIG.EXPEDIENTE; let total = 0;
  for(let dia = diaSoma(ini, 0); dia < fim; dia = diaSoma(dia, 1)){
    if(!ehDiaUtil(dia)) continue;
    const a = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), E.ini), b = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), E.fim);
    const s0 = Math.max(a, ini), s1 = Math.min(b, fim); if(s1 > s0) total += (s1 - s0) / 6e4; }
  return total;
}
const FAIXAS = { dentro: 'Dentro do expediente', fim: 'Perto do fim do expediente', fora: 'Fora do expediente', naoUtil: 'Fim de semana ou feriado' };
function faixaAbertura(t){ // em que faixa do expediente o chamado foi aberto
  if(!(t instanceof Date) || isNaN(t)) return 'naoUtil';
  if(!ehDiaUtil(t)) return 'naoUtil';
  const E = CONFIG.EXPEDIENTE, h = t.getHours() + t.getMinutes() / 60;
  return h < E.ini || h >= E.fim ? 'fora' : h >= E.pertoDoFim ? 'fim' : 'dentro';
}

// ----- Tempo de cada NF e médias -----
const inicioPrazo = d => d.inicio || d.chamadoEm || d.agenda; // de quando o prazo é contado
const inicioDe = d => d.inicio || d.agenda; // usado só para mostrar "aberta há" (sem INI DIV, conta da agenda)
// Início para as MÉDIAS de tempo: INI DIV da planilha; sem ele, a hora em que o status virou "Chamado aberto" no painel.
// Sem nenhum dos dois, a NF fica fora das médias (a agenda pode ser horas antes do chamado e inflaria o tempo).
const inicioTempo = d => d.inicio || d.chamadoEm || null;
// Tempo corrido até encerrar, em horas: pelos horários (início -> encerramento); sem eles, numa NF já encerrada,
// usa o TEMPO DIV COM/TRIB que o próprio Continuum mediu. O tempo útil precisa dos horários (sem eles, fica fora).
const horas = d => { const i = inicioTempo(d); return i && d.resolucao && d.resolucao >= i ? (d.resolucao - i) / 36e5 : d.encerrada && d.tempoDivContinuum ? d.tempoDivContinuum : null; };
const horasUteis = d => { // só dentro do expediente (guardado por NF a cada atualização da tela: é usado em vários gráficos)
  if(CICLO.uteis.has(d)) return CICLO.uteis.get(d);
  const i = inicioTempo(d), h = i && d.resolucao && d.resolucao >= i ? minutosUteis(i, d.resolucao) / 60 : null;
  CICLO.uteis.set(d, h); return h;
};
let METRICA = lerTexto(CHAVES.metrica) === 'util' ? 'util' : 'corrido'; // "Tempo nas médias": corrido ou útil (lembrado neste computador)
const tempoDe = d => METRICA === 'util' ? horasUteis(d) : horas(d); // tempo usado nas médias, conforme a escolha "Corrido / Útil"
const NOME_METRICA = { corrido: 'tempo corrido', util: 'tempo útil (expediente)' };
function resumoTempo(lista){ // tempo POR CHAMADO dos resolvidos: média corrida, média útil, menor e maior (corrido) e quantos ficaram de fora
  const c = [], u = []; let semInicio = 0;
  for(const d of lista){ if(d.status !== 'resolvida') continue; const t = horas(d); if(t == null){ semInicio++; continue; } c.push(t); const x = horasUteis(d); if(x != null) u.push(x); }
  const med = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  return { n: c.length, nUtil: u.length, corrido: med(c), util: med(u), min: c.length ? Math.min(...c) : null, max: c.length ? Math.max(...c) : null, semInicio };
}
function mediaTempo(lista){ // média só dos chamados RESOLVIDOS com início registrado; informa quantos ficaram de fora
  let soma = 0, n = 0, semInicio = 0;
  for(const d of lista){ if(d.status !== 'resolvida') continue; const t = tempoDe(d); if(t == null){ semInicio++; continue; } soma += t; n++; }
  return { media: n ? soma / n : null, n, semInicio };
}

/* =====================================================================
   6. NF: STATUS, PRAZO E MOTIVO
   Cada registro guarda o que veio da planilha (…Arquivo) e o que foi escolhido na tela (…Manual).
   aplicar() calcula o que aparece: tipo, categoria, status, prazo e motivo.
   ===================================================================== */
// Cada registro guarda o que veio da planilha (…Arquivo) e o que foi escolhido na tela (…Manual).
// Esta função calcula o que aparece: o que a planilha diz vale mais que a escolha manual.
function aplicar(d){
  d.tipo = d.tipoArquivo !== 'nd' ? d.tipoArquivo : (d.tipoManual || 'nd');
  const plan = categoriaDaPlanilha(d.categoriaArquivo), manual = canonCategoria(d.categoriaManual); // planilha: só vale se for uma categoria da lista (ou um grupo)
  d.categoriaAuto = manual || plan ? null : categoriaAutomatica(d); // sugestão (arquivo de produtos ou regra)
  d.categoria = manual || plan || d.categoriaAuto?.cat || canonCategoria(d.categoriaArquivo) || SEM_CATEGORIA;
  d.categoriaOrigem = d.categoriaManual ? 'manual' : plan ? 'planilha' : d.categoriaAuto?.origem || (d.categoriaArquivo ? 'planilha' : '');
  d.confianca = manual ? { nivel: 'manual', pct: 1, det: 'Escolhida na tela' } : plan ? { nivel: 'alta', pct: 1, det: 'Veio da planilha' }
    : d.categoriaAuto?.origem === 'programacao' ? { nivel: 'programacao', pct: 1, det: d.categoriaAuto.det || '' } // senha achada na programação: sem nível de confiança
    : d.categoriaAuto ? { nivel: nivelConfianca(d.categoriaAuto.conf), pct: d.categoriaAuto.conf, det: d.categoriaAuto.det || '' } : null;
  d.chamado = d.chamadoManual || '';
  // Status: o desfecho escolhido na tela > o desfecho da planilha (FINALIZADO, RECUSADO) > FIM DIV preenchido > a etapa escolhida na tela
  d.status = FINAIS.has(d.statusManual) ? d.statusManual : FINAIS.has(d.statusArquivo) ? d.statusArquivo
    : d.resolucaoArquivo || d.resolucaoManual ? 'resolvida' : (d.statusManual || (d.chamado ? 'chamado' : ''));
  d.encerrada = FINAIS.has(d.status); // resolvida ou recusada (mesmo sem a data de encerramento)
  d.resolucao = d.encerrada ? (d.resolucaoManual || d.resolucaoArquivo || null) : null; // data do encerramento, quando se sabe
  d.deArquivo = !!d.resolucaoArquivo || FINAIS.has(d.statusArquivo);
  d.motivo = motivoDe(d.descricao);
  d.cdCod = codigoDoCD(d.cd);
  return d;
}
const STATUS = { '': 'Sem chamado', chamado: 'Chamado aberto', prioridade: 'Prioridade solicitada', resolvida: 'Resolvida', recusa_total: 'Recusa total', recusa_parcial: 'Recusa parcial' };
const FINAIS = new Set(['resolvida', 'recusa_total', 'recusa_parcial']);
const recusada = d => d.status === 'recusa_total' || d.status === 'recusa_parcial'; // recusa total ou parcial
const RE_MOTIVOS = CONFIG.MOTIVOS.map(([nome, re]) => [nome, new RegExp(re)]);
function motivoDe(t){ const n = norm(t); if(!n) return 'Sem descrição'; return RE_MOTIVOS.find(([, re]) => re.test(n))?.[0] || 'Outros'; } // texto de DIVERGÊNCIA DOS PEDIDOS -> motivo padronizado (CONFIG.MOTIVOS)
const NIVEL_ORDEM = { recusar: 0, vencido: 1, avaliar: 2, atencao: 3, aguardando: 4, ok: 5, '': 6, fim: 7 };
const FORA_DO_PRAZO = new Set(['vencido', 'avaliar', 'recusar']);
// Minutos que contam para o prazo entre a e b: só os do expediente (PRAZO_SO_EXPEDIENTE) ou todos
const minutosDePrazo = (a, b) => CONFIG.PRAZO_SO_EXPEDIENTE ? minutosUteis(a, b) : Math.max(0, (b - a) / 6e4);
const noExpediente = t => ['dentro', 'fim'].includes(faixaAbertura(t)); // agora é horário comercial (dia útil, 08h–18h)?
function prazo(d, agora = new Date()){ // em que pé está o prazo da NF: nível (cor) e texto
  if(d.encerrada) return { nivel: 'fim', texto: '' };
  const pausa = CONFIG.PRAZO_SO_EXPEDIENTE && !noExpediente(agora) ? ' (parado fora do expediente)' : ''; // fora do horário comercial o prazo não corre
  if(d.status === 'prioridade'){
    const t0 = d.prioridadeEm || agora, dec = minutosDePrazo(t0, agora), falta = CONFIG.PRAZO_RECUSA_MIN - dec;
    if(falta <= 0) return { nivel: 'recusar', texto: 'Recusar NF', det: 'prioridade pedida há ' + minutos(dec) };
    return { nivel: dec >= CONFIG.AVISO_RECUSA_MIN ? 'avaliar' : 'aguardando', texto: dec >= CONFIG.AVISO_RECUSA_MIN ? 'Avaliar recusa' : 'Aguardando prioridade', det: 'recusar em ' + minutos(falta) + pausa };
  }
  const ini = inicioPrazo(d); if(!ini) return { nivel: '', texto: '' };
  const falta = CONFIG.PRAZO_PRIORIDADE[d.tipo] - minutosDePrazo(ini, agora);
  if(falta <= 0) return { nivel: 'vencido', texto: 'Pedir prioridade', det: 'vencido há ' + minutos(-falta) };
  return { nivel: falta <= CONFIG.AVISO_ANTES_MIN ? 'atencao' : 'ok', texto: 'No prazo', det: 'vence em ' + minutos(falta) + pausa };
}
function definirStatus(d, s){ // muda o status e guarda os horários de cada etapa
  const agora = new Date(); d.statusManual = s || null;
  if(s === 'chamado' || s === 'prioridade') d.chamadoEm = d.chamadoEm || agora;
  if(s === 'prioridade') d.prioridadeEm = d.prioridadeEm || agora; else if(!FINAIS.has(s)) d.prioridadeEm = null;
  d.resolucaoManual = FINAIS.has(s) ? (d.resolucaoManual || agora) : null;
  const sv = lerSalvo(CHAVES.status), res = lerSalvo(), iso = x => x ? x.toISOString() : null;
  if(s || d.chamadoEm) sv[d.id] = { s: s || '', c: iso(d.chamadoEm), p: iso(d.prioridadeEm) }; else delete sv[d.id];
  if(d.resolucaoManual) res[d.id] = iso(d.resolucaoManual); else delete res[d.id];
  gravarSalvo(sv, CHAVES.status); gravarSalvo(res);
}
function aplicarSalvosLocais(d){ // devolve o que este navegador já tinha marcado (vale também sem banco de dados)
  const res = lerSalvo(), cats = lerSalvo(CHAVES.categorias), tps = lerSalvo(CHAVES.tipos), chs = lerSalvo(CHAVES.chamados), sts = lerSalvo(CHAVES.status);
  if(chs[d.id]) d.chamadoManual = chs[d.id];
  if(sts[d.id]){ d.statusManual = sts[d.id].s || null; d.chamadoEm = sts[d.id].c ? new Date(sts[d.id].c) : null; d.prioridadeEm = sts[d.id].p ? new Date(sts[d.id].p) : null; }
  if(res[d.id]) d.resolucaoManual = new Date(res[d.id]);
  if(cats[d.id]) d.categoriaManual = cats[d.id];
  if(NOME_TIPO[tps[d.id]] && tps[d.id] !== 'nd') d.tipoManual = tps[d.id];
  return aplicar(d);
}

/* =====================================================================
   7. LEITURA DA PLANILHA DO CONTINUUM
   Lê CSV, Excel ou página HTML; acha a linha do cabeçalho; transforma cada linha numa NF.
   Entram todas as senhas dos CDs do CONFIG que TIVERAM divergência (abertas ou já encerradas); canceladas ficam de fora.
   O botão "Carregar planilha" também reconhece a Programação de agendas (seção 10).
   ===================================================================== */

// ----- Ler o arquivo -----
let DATAS_INVALIDAS = 0; // datas com dia ou mês impossível (ex.: 31/02) na última planilha lida
function paraData(v){ // aceita Date, número do Excel, 15/03/2026 14:30 e 2026-03-15; data impossível (31/02, 25:00) vira vazio e é contada
  if(v === '' || v == null) return null;
  if(v instanceof Date) return isNaN(v) ? null : new Date(Math.round(+v / 6e4) * 6e4); // arredonda ao minuto
  if(typeof v === 'number'){ const u = new Date(Math.round((v - 25569) * 864e5)); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes()); }
  const s = String(v).trim(), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ T]+(\d{1,2}):(\d{2}))?/);
  if(m){ let a = +m[3]; if(a < 100) a += 2000; const h = +(m[4] || 0), mi = +(m[5] || 0), d = new Date(a, m[2]-1, m[1], h, mi);
    if(d.getDate() !== +m[1] || d.getMonth() !== m[2] - 1 || h > 23 || mi > 59){ DATAS_INVALIDAS++; return null; } // o JavaScript "rolaria" 31/02 para março
    return d; }
  const d = new Date(s); return isNaN(d) ? null : d;
}
function duracaoHoras(v){ // "06:38:46", número do Excel (fração de dia) ou hora do Excel (Date de 1899) -> horas; vazio/zero -> 0
  if(v === '' || v == null) return 0;
  if(typeof v === 'number') return v > 0 ? v * 24 : 0;
  if(v instanceof Date){ if(isNaN(v)) return 0; const h = (v - new Date(1899, 11, 30)) / 36e5; return h > 0 && h < 24 * 365 ? h : v.getHours() + v.getMinutes() / 60 + v.getSeconds() / 3600; }
  const m = String(v).trim().match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/); return m ? +m[1] + m[2] / 60 + (+m[3] || 0) / 3600 : 0;
}
function lerCSV(t){ // leitor de CSV simples: separador ; , ou tabulação (o mais usado nas primeiras linhas) e campos entre aspas
  const amostra = t.split('\n').slice(0, 40).join('\n'), conta = c => amostra.split(c).length - 1;
  const sep = ['\t', ';', ','].reduce((a, c) => conta(c) > conta(a) ? c : a, ','); // decide por várias linhas: a 1ª pode ser só um título
  const rows = []; let r = [], c = '', q = false;
  for(let i = 0; i < t.length; i++){ const ch = t[i];
    if(q){ if(ch === '"'){ if(t[i+1] === '"'){ c += '"'; i++; } else q = false; } else c += ch; }
    else if(ch === '"') q = true;
    else if(ch === sep){ r.push(c); c = ''; }
    else if(ch === '\n' || ch === '\r'){ if(ch === '\r' && t[i+1] === '\n') i++; r.push(c); c = ''; rows.push(r); r = []; }
    else c += ch; }
  if(c || r.length){ r.push(c); rows.push(r); }
  return rows;
}
function lerTabelaHtml(t){ // .xls que na verdade é página HTML (comum em exportações de sistemas)
  const doc = new DOMParser().parseFromString(t, 'text/html');
  const tab = [...doc.querySelectorAll('table')].sort((a,b) => b.rows.length - a.rows.length)[0]; // a maior tabela da página
  if(!tab){
    const capa = doc.querySelector('link#shLink[href]') || /Excel Workbook Frameset/i.test(t); // "capa" de uma Página da Web do Excel
    throw new Error(capa
      ? 'Este arquivo é só a “capa” de uma página do Excel: os dados ficam na pasta “' + ((doc.querySelector('link#shLink[href]')?.getAttribute('href') || '').split('/')[0] || 'de mesmo nome, terminada em _arquivos') + '”, no arquivo sheet001.htm. Carregue esse sheet001.htm, ou abra o .xls no Excel e use Salvar como > Pasta de Trabalho do Excel (.xlsx).'
      : 'O arquivo não tem nenhuma tabela.');
  }
  return [...tab.rows].map(r => [...r.cells].flatMap(c => { // mantém o alinhamento quando há células mescladas
    const v = c.textContent.replace(/\s+/g, ' ').trim(); return [v, ...Array(Math.max(0, (c.colSpan || 1) - 1)).fill('')]; }));
}
async function lerPlanilha(f, achar){ // linhas de um CSV, página HTML ou Excel (no Excel, a 1ª aba em que achar() encontra o cabeçalho)
  const buf = await f.arrayBuffer(), inicio = new TextDecoder('windows-1252').decode(buf.slice(0, 2048)).replace(/^﻿|^ï»¿/, '').trim();
  if(/\.csv$/i.test(f.name)) return lerCSV(decodificar(buf));
  if(/^</.test(inicio) && /<(html|table)\b/i.test(inicio) || /\.html?$/i.test(f.name)) return lerTabelaHtml(decodificar(buf));
  const wb = XLSX.read(buf, {type:'array', cellDates:true}), ler = (ws, rg) => XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:'', range: rg});
  for(const n of wb.SheetNames){ // testa o cabeçalho só nas primeiras linhas de cada aba; converte inteira apenas a aba certa
    const ws = wb.Sheets[n]; if(!ws['!ref']) continue;
    const rg = XLSX.utils.decode_range(ws['!ref']); rg.e.r = Math.min(rg.e.r, rg.s.r + CONFIG.LINHAS_PARA_ACHAR_CABECALHO);
    if(achar(ler(ws, rg))) return ler(ws); }
  return ler(wb.Sheets[wb.SheetNames[0]]);
}

// ----- Cabeçalho e linhas -----
const NOME_COLUNA = { senha: 'SENHA', agenda: 'DATA/HORA AGENDA', cd: 'CD', fornecedor: 'FORNECEDOR' };
function acharCabecalho(rows){ // procura a linha que tem as colunas obrigatórias e pelo menos uma coluna de divergência
  let melhor = null; // a linha mais parecida com um cabeçalho, para explicar o que faltou
  for(let i = 0; i < Math.min(rows.length, CONFIG.LINHAS_PARA_ACHAR_CABECALHO); i++){
    const cab = (rows[i] || []).map(norm), idx = {};
    for(const k in CONFIG.COLUNAS) idx[k] = cab.findIndex(h => CONFIG.COLUNAS[k].map(norm).includes(h));
    const ok = CONFIG.OBRIGATORIAS.filter(k => idx[k] >= 0), temDiv = CONFIG.COLUNAS_DIVERGENCIA.some(k => idx[k] >= 0);
    if(ok.length === CONFIG.OBRIGATORIAS.length && temDiv) return { linha: i, idx };
    const nota = ok.length + (temDiv ? 1 : 0);
    if(!melhor || nota > melhor.nota) melhor = { nota, linha: i, faltam: CONFIG.OBRIGATORIAS.filter(k => idx[k] < 0).map(k => NOME_COLUNA[k] || k), temDiv,
      titulos: (rows[i] || []).map(x => String(x ?? '').trim()).filter(Boolean).slice(0, 12) };
  }
  acharCabecalho.melhor = melhor; return null;
}
function erroCabecalho(rows){ // explica por que o cabeçalho não foi reconhecido
  const m = acharCabecalho.melhor;
  if(!rows.length || !m || !m.titulos.length) return 'A planilha está vazia ou não tem uma linha de títulos nas primeiras ' + CONFIG.LINHAS_PARA_ACHAR_CABECALHO + ' linhas.';
  if(m.titulos.length === 1 && /[;,\t]/.test(m.titulos[0])) return 'As colunas parecem estar todas numa célula só (separador do arquivo não reconhecido). Abra no Excel e salve como .xlsx, ou exporte de novo.';
  const faltam = [...m.faltam, ...(m.temDiv ? [] : ['uma coluna de divergência (DIVERGÊNCIA DOS PEDIDOS, INI/FIM DIV ou TEMPO DIV)'])];
  return `Não encontrei o cabeçalho completo. Na linha ${m.linha + 1} da planilha faltou: ${faltam.join(', ')}. Títulos encontrados nessa linha: ${m.titulos.join(' | ')}${m.titulos.length === 12 ? ' …' : ''}. Se a coluna existe com outro nome, ele pode ser incluído em COLUNAS no código.`;
}
function desfechoDoStatus(st, tipoRecusa){ // STATUS da planilha -> '' (em aberto/indefinido), 'resolvida', 'recusa_total' ou 'recusa_parcial'
  const s = norm(st); if(!s) return '';
  for(const [trecho, desfecho] of CONFIG.STATUS_DESFECHO) if(s.includes(norm(trecho)))
    return desfecho === 'recusa' ? (/parc/.test(norm(tipoRecusa)) || /parc/.test(s) ? 'recusa_parcial' : 'recusa_total') : desfecho;
  return '';
}
function montarRegistros(rows){ // converte linhas da planilha em objetos padronizados
  const c = acharCabecalho(rows);
  if(!c) throw new Error(erroCabecalho(rows));
  const idx = c.idx, reTrib = new RegExp(CONFIG.REGEX_TRIBUTARIA);
  const sem = CONFIG.SEM_DIVERGENCIA.map(norm), stDiv = CONFIG.STATUS_DIVERGENTE.map(norm), cdsVistos = new Set();
  DATAS_INVALIDAS = 0;
  // Todas as linhas com senha dos CDs configurados; depois, separa as que TIVERAM divergência (abertas ou já encerradas)
  const linhas = rows.slice(c.linha + 1).filter(r => { if(String(r[idx.senha] ?? '').trim() === '') return false; // linha sem senha (rodapé, total) é ignorada
    cdsVistos.add(String(r[idx.cd] ?? '').trim()); return !!codigoDoCD(r[idx.cd]); }).map(converter);
  // Canceladas não entram. Se já estavam no histórico (de uma base anterior), passam a ficar escondidas.
  const validas = linhas.filter(x => x.teveDivergencia && !x.cancelada), outras = linhas.filter(x => !x.teveDivergencia || x.cancelada);
  const canceladas = linhas.filter(x => x.cancelada).length;
  const lista = unirRepetidas(validas);
  lista.outras = outras; lista.datasInvalidas = DATAS_INVALIDAS; lista.canceladas = canceladas;
  lista.semDivergentes = !validas.length && ('Nenhuma senha com divergência (aberta ou já encerrada) dos CDs ' + nomesCDs()
    + ' nesta planilha' + (canceladas ? ` (${canceladas} ${canceladas === 1 ? 'cancelada ficou' : 'canceladas ficaram'} de fora)` : '') + '. CDs na planilha: ' + ([...cdsVistos].filter(Boolean).join(', ') || 'nenhum') + '.');
  return lista;
  function converter(r){
    const g = k => idx[k] < 0 ? '' : (r[idx[k]] ?? '');
    const ag = paraData(g('agenda')), div = String(g('divergencia')).trim(), divValida = !!div && !sem.includes(norm(div));
    const ic = paraData(g('iniCom')), fc = paraData(g('fimCom')), it = paraData(g('iniTri')), ft = paraData(g('fimTri'));
    const tCom = duracaoHoras(g('tempoDivCom')), tTri = duracaoHoras(g('tempoDivTri'));
    const temCom = !!(ic || fc || tCom), temTri = !!(it || ft || tTri);
    // Tipo: 1º pelo texto de DIVERGÊNCIA DOS PEDIDOS; vazio, pelas colunas de horário/tempo de divergência (INI/FIM/TEMPO DIV).
    // Se os dois tipos tiverem registro, vale o que ainda está aberto (sem FIM); empate fica tributária.
    const tipo = divValida ? (reTrib.test(norm(div)) ? 'tri' : 'com')
      : temCom && temTri ? (fc && !ft ? 'tri' : ft && !fc ? 'com' : 'tri')
      : temTri ? 'tri' : temCom ? 'com' : 'nd';
    const inicio = (tipo === 'tri' ? it : tipo === 'com' ? ic : null) || it || ic; // início da tratativa
    const re = paraData(g('resolucao')) || (tipo === 'tri' ? ft : tipo === 'com' ? fc : null) || ft || fc; // resolução: coluna própria ou FIM DIV
    const st = String(g('status')).trim(), tipoRecusa = String(g('tipoRecusa')).trim();
    // A NF TEVE divergência se: STATUS "Divergente", horário de INI/FIM DIV, TEMPO DIV maior que zero ou texto em DIVERGÊNCIA DOS PEDIDOS.
    // Não depende do STATUS atual: uma NF que já foi finalizada ou recusada continua no painel (o STATUS só diz o desfecho).
    const cancelada = CONFIG.STATUS_IGNORAR.some(x => norm(st).includes(norm(x)));
    const teveDivergencia = stDiv.includes(norm(st)) || !!(ic || fc || it || ft) || tCom > 0 || tTri > 0 || divValida;
    const senha = String(g('senha')).trim(), nfTexto = String(g('nf')).replace(/\s+/g, ' ').trim(); // texto inteiro da célula (ex.: "1602192 a 195")
    const nfNum = (nfTexto.match(/\d+/) || [''])[0].replace(/^0+/, ''); // 1º número: só para a identificação (mantém o que já foi salvo)
    const txt = k => String(g(k) ?? '').replace(/\s+/g, ' ').trim();
    return aplicar({ id: senha + '|' + nfNum, senha, nf: nfTexto, cd: String(g('cd')).trim() || '(sem CD)', status: st, statusPlanilha: st,
      statusArquivo: desfechoDoStatus(st, tipoRecusa), // desfecho que a planilha informa (vazio = em aberto ou não informado)
      fornecedor: String(g('fornecedor')).trim() || '(sem fornecedor)', cnpj: String(g('cnpj')).replace(/\D/g, ''), categoriaArquivo: String(g('categoria')).trim(),
      tipoArquivo: tipo, tipoPorColuna: !divValida && tipo !== 'nd', // tipoArquivo: o que a planilha disse ('nd' = nada)
      agenda: ag, inicio, resolucaoArquivo: re, descricao: divValida ? div : '', chegada: paraData(g('chegada')), liberacao: paraData(g('liberacao')),
      tempoDivContinuum: tCom + tTri || null, tipoRecusa, setorRecusa: txt('setorRecusa'), motivoRecusa: txt('motivoRecusa'), detalheRecusa: txt('detalheRecusa'),
      pedidos: [txt('pedidos'), txt('pedidosNf')].filter(Boolean).join(' '), teveDivergencia, cancelada });
  }
}
function unirRepetidas(lista){ // mesma senha e NF em mais de uma linha: vira um registro só (o campo vazio é completado pela outra linha)
  const por = new Map(); let unidas = 0;
  for(const r of lista){ const h = por.get(r.id);
    if(!h){ por.set(r.id, r); continue; }
    unidas++;
    for(const k of ['agenda', 'inicio', 'resolucaoArquivo', 'chegada', 'liberacao', 'descricao', 'categoriaArquivo', 'cnpj', 'status', 'statusArquivo', 'tempoDivContinuum',
      'tipoRecusa', 'setorRecusa', 'motivoRecusa', 'detalheRecusa', 'pedidos', 'statusPlanilha']) if((h[k] == null || h[k] === '') && r[k] != null && r[k] !== '') h[k] = r[k];
    if(h.tipoArquivo === 'nd' && r.tipoArquivo !== 'nd'){ h.tipoArquivo = r.tipoArquivo; h.tipoPorColuna = r.tipoPorColuna; } }
  const res = [...por.values()].map(aplicar); res.unidas = unidas; return res;
}

// ----- Carregar -----
async function carregarArquivo(f){
  let regs, rows;
  try{ rows = await lerPlanilha(f, r => acharCabecalho(r) || acharCabecalhoProg(r) || acharCabecalhoItens(r));
    if(!acharCabecalho(rows) && acharCabecalhoProg(rows)) return await carregarProgramacao(rows, f.name); // é a programação de agendas
    if(!acharCabecalho(rows) && acharCabecalhoItens(rows)) return await carregarItens(rows, f.name); // são os itens dos agendamentos
    regs = montarRegistros(rows); }
  catch(e){ $('aviso').textContent = 'Não foi possível ler a planilha. ' + e.message; return; }
  try{ await definirDados(regs, 'Arquivo: ' + f.name, true); }
  catch(e){ console.error(e); $('aviso').textContent = 'A planilha foi lida, mas houve um erro ao montar a tela: ' + e.message + '. Avise quem mantém o painel.'; }
}

async function definirDados(registros, origem, real = false){ // real: veio de um arquivo (entra no banco); o CSV_INICIAL não entra
  registros.forEach(aplicarSalvosLocais);
  DADOS = registros; BASE_REAL = real; CAT_SUJO = true;
  let noBanco = '';
  if(real && BANCO.ok){ const r = juntarBase(DADOS, registros.outras); noBanco = ` · banco: ${r.novas} ${r.novas === 1 ? 'nova' : 'novas'}, ${r.atualizadas} ${r.atualizadas === 1 ? 'atualizada' : 'atualizadas'}`; }
  if(!real) VISAO = 'base'; // dados embutidos nunca se misturam com o histórico
  const rep = registros.unidas || 0, inval = registros.datasInvalidas || 0; // linhas repetidas unidas e datas impossíveis ignoradas
  const porCD = CONFIG.CDS.map(c => [c, registros.filter(d => d.cdCod === c.codigo).length]).filter(([, n]) => n).map(([c, n]) => c.codigo + ' ' + c.nome + ': ' + n).join(', ');
  const enc = registros.filter(d => d.encerrada).length, rcs = registros.filter(recusada).length, canc = registros.canceladas || 0;
  $('aviso').textContent = registros.semDivergentes || (origem + ' · ' + registros.length + ' NFs com divergência' + (porCD ? ' (' + porCD + ')' : '')
    + ` · ${registros.length - enc} em aberto, ${enc - rcs} resolvidas, ${rcs} recusadas` + (canc ? ` · ${canc} ${canc === 1 ? 'cancelada ficou' : 'canceladas ficaram'} de fora` : '')
    + (rep ? ' · ' + rep + (rep === 1 ? ' linha repetida (mesma senha e NF) foi unida' : ' linhas repetidas (mesma senha e NF) foram unidas') : '')
    + (inval ? ' · atenção: ' + inval + (inval === 1 ? ' data impossível foi ignorada' : ' datas impossíveis foram ignoradas') + ' (ex.: 31/02)' : '')) + noBanco;
  redesenhar();
  if(real && BANCO.ok) await enviarPendentes();
}

/* =====================================================================
   8. FORNECEDORES UNIFICADOS
   Nomes diferentes do mesmo fornecedor viram um só. Automático, em 3 regras:
   1) mesmo nome sem LTDA, S.A., DISTRIBUIDORA etc. (PALAVRAS_EMPRESA) e sem espaços: "AMBEV" = "AMBEV S.A";
   2) nome cortado pelo sistema: "LACTALIS" = "LACTALIS DO BR COM IMP E EXP LATIC LTDA", só se houver UM fornecedor que começa assim;
   3) abreviação e 1 letra trocada: "BLUE BEVARAGES" = "BLUE BEVERAGES ENVASADORA" (a 1ª palavra igual ou com 1 letra trocada).
   Além disso: uniões manuais (aba Categorias e FORNECEDOR_UNIR no CONFIG) e "separados" (nomes que não devem ser unidos).
   ===================================================================== */
const PALAVRAS_EMPRESA = new Set(CONFIG.PALAVRAS_EMPRESA.map(norm));
const CACHE_NUCLEO = new Map();
function nucleo(f){ // nome do fornecedor sem código na frente e sem LTDA, S.A., COMERCIO, DISTRIBUIDORA...: "0123 - NESTLE BRASIL LTDA" -> "nestle"
  const s = String(f ?? ''); let k = CACHE_NUCLEO.get(s);
  if(k === undefined){ const n = norm(s).replace(/^\d+\s+/, ''), t = n.split(' ').filter(p => p.length > 1 && !PALAVRAS_EMPRESA.has(p) && !/^\d+$/.test(p)); // letras soltas (S A, S/A) também saem
    k = t.join(' ') || n; CACHE_NUCLEO.set(s, k); }
  return k;
}
let UNIOES = lerSalvo(CHAVES.fornecedores); // { manuais: [[nome1, nome2]], separados: [nome] }
if(!Array.isArray(UNIOES?.manuais)) UNIOES = { manuais: [], separados: [] };
const FORMA_JURIDICA = new Set(['ltda', 'sa', 's', 'a', 'me', 'epp', 'eireli', 'cia', 'ltd', 'inc']);
const tokensForn = f => norm(f).replace(/^\d+\s+/, '').split(' ').filter(t => t && !FORMA_JURIDICA.has(t)); // palavras do nome do fornecedor, sem código na frente e sem LTDA, S.A....
function umaLetra(a, b){ // a e b diferem em no máximo 1 letra (trocada, a mais ou a menos)
  if(a === b) return true; const la = a.length, lb = b.length; if(Math.abs(la - lb) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while(i < la && j < lb){ if(a[i] === b[j]){ i++; j++; continue; } if(++dif > 1) return false; if(la > lb) i++; else if(lb > la) j++; else { i++; j++; } }
  return dif + (la - i) + (lb - j) <= 1;
}
// Mesma palavra, com 1 letra trocada (palavras longas) ou abreviada (menos a 1ª palavra)
const palavraIgual = (a, b, primeira) => a === b || (Math.min(a.length, b.length) >= 5 && umaLetra(a, b))
  || (!primeira && Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))); // abreviação ("ind" = "industria"), menos na 1ª palavra
const comecaCom = (curto, longo) => curto.length > 0 && curto.length <= longo.length && curto.every((t, i) => palavraIgual(t, longo[i], i === 0)); // o nome curto é o começo do longo, palavra por palavra
let FORN_GRUPO = new Map(), FORN_INFO = []; // nome da planilha -> nome mostrado; grupos com mais de um nome (para a aba Categorias)
function unificarFornecedores(){ // refaz FORN_GRUPO (nome da planilha -> nome mostrado) e d.forn de cada NF
  const cont = new Map(), todos = todosRegistros();
  for(const d of todos){ const f = String(d.fornecedor || '').trim(); if(f) cont.set(f, (cont.get(f) || 0) + 1); }
  const nomes = [...cont.keys()], pai = nomes.map((_, i) => i), manual = new Set(), pos = new Map(nomes.map((n, i) => [norm(n), i]));
  const raiz = i => { while(pai[i] !== i){ pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const unir = (a, b) => { a = raiz(a); b = raiz(b); if(a !== b) pai[b] = a; };
  const separados = new Set((UNIOES.separados || []).map(norm)), auto = i => !separados.has(norm(nomes[i]));
  // 1) mesmo nome sem palavras genéricas e sem espaços
  const porChave = new Map();
  nomes.forEach((n, i) => { if(!auto(i)) return; const k = nucleo(n).replace(/ /g, ''); if(!k) return; if(porChave.has(k)) unir(porChave.get(k), i); else porChave.set(k, i); });
  // 2) e 3) nome cortado, abreviado ou com 1 letra trocada: une só quando há um único fornecedor candidato
  const toks = nomes.map(tokensForn), balde = new Map();
  toks.forEach((t, i) => { if(!t.length || !auto(i)) return; const k = t[0].slice(0, 3); if(!balde.has(k)) balde.set(k, []); balde.get(k).push(i); });
  [...toks.keys()].sort((a, b) => toks[b].length - toks[a].length).forEach(i => { const t = toks[i]; if(!t.length || !auto(i)) return; // os mais longos primeiro
    const cands = (balde.get(t[0].slice(0, 3)) || []).filter(j => j !== i && toks[j].length >= t.length && comecaCom(t, toks[j]));
    const grupos = new Set(cands.map(raiz)); grupos.delete(raiz(i));
    if(grupos.size === 1) unir(i, cands.find(j => raiz(j) === [...grupos][0])); });
  // 4) uniões manuais e fixas
  for(const [a, b] of [...CONFIG.FORNECEDOR_UNIR, ...(UNIOES.manuais || [])]){ const ia = pos.get(norm(a)), ib = pos.get(norm(b));
    if(ia != null && ib != null){ unir(ia, ib); manual.add(raiz(ia)); } }
  // nome mostrado: a grafia mais usada (empate: a mais completa)
  const grupos = new Map(); nomes.forEach((n, i) => { const r = raiz(i); if(!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(n); });
  FORN_GRUPO = new Map(); FORN_INFO = [];
  for(const [r, l] of grupos){ const nome = [...l].sort((a, b) => cont.get(b) - cont.get(a) || b.length - a.length)[0];
    for(const n of l) FORN_GRUPO.set(n, nome);
    if(l.length > 1) FORN_INFO.push({ nome, variantes: l.map(n => ({ n, qtd: cont.get(n) })).sort((a, b) => b.qtd - a.qtd), manual: [...manual].some(m => raiz(m) === raiz(r)) }); }
  for(const d of todos) d.forn = FORN_GRUPO.get(String(d.fornecedor || '').trim()) || d.fornecedor;
}
const nomeForn = d => d.forn || d.fornecedor; // nome do fornecedor já unificado
const variantesForn = nome => FORN_INFO.find(g => g.nome === nome)?.variantes.map(v => v.n) || [nome]; // todos os nomes da planilha unidos sob este nome
function salvarUnioes(){ // guarda neste navegador e no banco (para o time todo) e recalcula
  gravarSalvo(UNIOES, CHAVES.fornecedores);
  if(BANCO.ok) enviarConfiguracao('fornecedores', UNIOES).catch(e => falhaBanco(e, true));
  CAT_SUJO = true; redesenhar();
}
// Une dois nomes à mão (aba Categorias)
function unirManual(a, b){ a = String(a || '').trim(); b = String(b || '').trim(); if(!a || !b || norm(a) === norm(b)) return false;
  UNIOES.manuais = (UNIOES.manuais || []).concat([[a, b]]); UNIOES.separados = (UNIOES.separados || []).filter(x => ![a, b].map(norm).includes(norm(x))); salvarUnioes(); return true; }
function separarNome(n){ // tira este nome das uniões automáticas e das manuais
  UNIOES.separados = [...new Set([...(UNIOES.separados || []), n])]; UNIOES.manuais = (UNIOES.manuais || []).filter(([a, b]) => norm(a) !== norm(n) && norm(b) !== norm(n)); salvarUnioes(); }

/* =====================================================================
   9. CATEGORIAS
   Lista de categorias (do arquivo de PLUs e da programação, ou a do CONFIG) e a categoria automática de cada NF.
   Ordem das evidências (a escolha feita na tela sempre vale mais; a da planilha também, se for uma categoria da lista):
   1) itens da senha na programação de agendas; 2) itens do mesmo pedido na programação;
   3) escolhas do time para o fornecedor (3 ou mais e 80% iguais); 4) o que o fornecedor entrega nas programações;
   5) produtos do fornecedor no arquivo de PLUs; 6) regra do fornecedor; 7) histórico do time com poucas escolhas.
   ===================================================================== */

// ----- Lista de categorias -----
// Categorias do arquivo de PLUs: "Bazar2 (Faça você mesmo)" vira "Bazar2". A mesma categoria escrita de jeitos diferentes
// ("BAZAR 2", "Bazar2") vira uma só, com a grafia mais comum no arquivo. Sem arquivo de PLUs, vale a lista CATEGORIAS do CONFIG.
const limparCategoria = t => String(t ?? '').replace(/\s*\([^)]*\)/g, ' ').replace(/\s*\([^)]*$/, '').replace(/\s+[–—-]\s+.*$/, '').replace(/\s+/g, ' ').trim(); // também tira "(DESCART" cortado no fim
// Raiz da categoria: as letras do código (com os sinônimos do CONFIG: BAZ = BAZAR) e o número. Sem número, a primeira palavra.
// "BAZ9(ACES/LIMP)" e "Bazar 9" -> bazar + 9; "Suplementação de Energia Diária" e "SUPLEMENTACAO" -> suplementacao; "IMPORTACAO ALIM" -> importacao.
const SINONIMOS_CAT = new Map(Object.entries(CONFIG.CATEGORIA_SINONIMOS || {}).map(([a, b]) => [norm(a), norm(b).replace(/ /g, '')]));
function raizCategoria(t){
  const n = norm(limparCategoria(t)), m = n.match(/^([a-z]+) ?(\d+)\b/), letras = m ? m[1] : n.split(' ')[0];
  return { letras: SINONIMOS_CAT.get(letras) || letras, num: m ? m[2] : '' };
}
const CACHE_CHAVE_CAT = new Map();
const chaveCategoria = t => { // chave para comparar categorias: "BAZAR 2 (X)", "Bazar2" e "BAZ2" -> "bazar2" (guardada: os textos se repetem muito)
  const s = String(t ?? ''); let k = CACHE_CHAVE_CAT.get(s);
  if(k === undefined){ const r = raizCategoria(s); k = r.letras + r.num; CACHE_CHAVE_CAT.set(s, k); }
  return k;
};
let CANON = new Map(), CATS = null; // chave -> nome padrão; lista { grupo: [categorias] } (refeita quando o arquivo muda)
function mapearCategoria(t){ // texto do cadastro -> categoria da lista (pelo nome completo ou só pelo começo, ex.: "LIQUIDA 4"); senão, o próprio texto
  const n = norm(t); if(!n) return '';
  for(const [g, l] of Object.entries(CONFIG.CATEGORIAS)){
    if(n === norm(g)) return g;
    for(const c of l) if(n === norm(c) || n === norm(c.split('–')[0])) return c;
  }
  return String(t).trim();
}
function canonCategoria(t){ // nome padrão de uma categoria (o do arquivo de PLUs)
  if(!t) return '';
  return PRODUTOS.total || PROG.size ? (CANON.get(chaveCategoria(t)) || limparCategoria(t)) : mapearCategoria(t);
}
const grupoDaCategoria = c => { const r = raizCategoria(c); return r.num ? r.letras.toUpperCase() : (limparCategoria(c) || String(c)).toUpperCase(); }; // "Bazar2" e "BAZ9" -> "BAZAR"
function listaCategorias(){ // { grupo: [categorias] }, em ordem alfabética (Bazar2 antes de Bazar10)
  garantirProg();
  if(CATS) return CATS;
  if(!PRODUTOS.total && !PROG.size) return CATS = CONFIG.CATEGORIAS;
  const por = new Map(), ord = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
  for(const c of new Set(CANON.values())){ const g = grupoDaCategoria(c); if(!por.has(g)) por.set(g, []); por.get(g).push(c); }
  return CATS = Object.fromEntries([...por].sort((a, b) => ord(a[0], b[0])).map(([g, l]) => [g, l.sort(ord)]));
}
function categoriaDaPlanilha(t){ const c = canonCategoria(t), cats = listaCategorias(); return c && (Object.values(cats).flat().includes(c) || c in cats) ? c : ''; } // categoria da planilha só vale se estiver na lista (ou for um grupo)

// ----- Arquivo de produtos (PLUs) -----
let PRODUTOS = { nome: '', total: 0, resumo: [], porForn: new Map(), porCnpj: new Map() };
const CACHE_FORN = new Map(); // fornecedor -> categoria mais comum no cadastro (evita refazer a busca a cada desenho)
const NAO_E_NOME = /^(cod|codigo|cd|id|cnpj|num|numero|n|qtd|seq)\b/; // colunas de código não servem como nome
function acharCabecalhoProdutos(rows){ // mesma ideia de acharCabecalho, mas cada coluna pega o primeiro nome da lista que existir
  for(let i = 0; i < Math.min(rows.length, CONFIG.LINHAS_PARA_ACHAR_CABECALHO); i++){
    const cab = rows[i].map(norm), idx = {};
    for(const [k, nomes] of Object.entries(CONFIG.COLUNAS_PRODUTOS)) idx[k] = nomes.map(norm).map(x => cab.indexOf(x)).find(x => x >= 0) ?? -1;
    for(const [k, raiz] of [['fornecedor', 'fornec'], ['categoria', 'categ']]) // nome parecido: "DESC FORNECEDOR", "CATEGORIA NIVEL 2"...
      if(idx[k] < 0) idx[k] = cab.findIndex(h => h.includes(raiz) && !NAO_E_NOME.test(h));
    if(idx.categoria >= 0 && (idx.fornecedor >= 0 || idx.cnpj >= 0 || idx.plu >= 0)) return { linha: i, idx }; // com PLU já serve (liga os itens das senhas)
  }
  return null;
}
function resumirProdutos(lista){ // [plu, ean, fornecedor, categoria, cnpj] por produto -> [fornecedor, categoria, cnpj, quantidade]
  const m = new Map();
  for(const [, , fo, cat, cnpj] of lista){ if(!cat) continue; const k = fo + '\u0000' + cat + '\u0000' + (cnpj || ''); m.set(k, (m.get(k) || 0) + 1); }
  return [...m].map(([k, n]) => [...k.split('\u0000'), n]);
}
function indexarProdutos(nome, resumo){ // resumo: [fornecedor, categoria, cnpj, quantidade de produtos]
  const porForn = new Map(), porCnpj = new Map(), grafias = new Map();
  for(const [, c, , n = 1] of resumo){ const l = limparCategoria(c), k = chaveCategoria(l); if(!k) continue; // grafia mais comum de cada categoria
    if(!grafias.has(k)) grafias.set(k, new Map()); grafias.get(k).set(l, (grafias.get(k).get(l) || 0) + n); }
  CANON = new Map([...grafias].map(([k, m]) => [k, maisFrequente(m)])); CATS = null; somarCategoriasProg();
  resumo = resumo.map(([fo, c, cnpj, n]) => [fo, CANON.get(chaveCategoria(c)) || '', cnpj, n]);
  const somar = (mapa, k, fo, cat, n) => { if(!mapa.has(k)) mapa.set(k, { nome: fo, cats: new Map() }); const m = mapa.get(k).cats; m.set(cat, (m.get(cat) || 0) + n); };
  let total = 0;
  for(const [fo, cat, cnpj, n = 1] of resumo){ if(!cat) continue; total += n;
    if(fo) somar(porForn, nucleo(fo), fo, cat, n);
    if(cnpj) somar(porCnpj, cnpj, fo || cnpj, cat, n); }
  PRODUTOS = { nome, total, resumo, porForn, porCnpj }; CACHE_FORN.clear(); CAT_SUJO = true;
}
async function carregarProdutos(f){ // arquivo de produtos (PLUs) escolhido na aba Categorias
  try{
    const rows = await lerPlanilha(f, acharCabecalhoProdutos), c = acharCabecalhoProdutos(rows);
    if(!c) throw new Error('Não encontrei as colunas. O arquivo precisa de uma coluna Categoria e de uma coluna PLU (código do item), Fornecedor ou CNPJ.');
    const g = (r, k) => c.idx[k] < 0 ? '' : r[c.idx[k]];
    const lista = rows.slice(c.linha + 1).map(r => [codigo(g(r, 'plu')), codigo(g(r, 'ean')), String(g(r, 'fornecedor') ?? '').trim(), limparCategoria(g(r, 'categoria')), String(g(r, 'cnpj') ?? '').replace(/\D/g, '')])
      .filter(x => x[3] && (x[0] || x[2] || x[4]));
    if(!lista.length) throw new Error('Nenhuma linha com categoria.');
    const cab = rows[c.linha], usadas = Object.entries(c.idx).filter(([, i]) => i >= 0).map(([k, i]) => k.toUpperCase() + ' = "' + String(cab[i]).trim() + '"');
    indexarProdutos(f.name, resumirProdutos(lista)); PRODUTOS.colunas = usadas.join(', ');
    await idbGravar('produtos', { nome: f.name, resumo: PRODUTOS.resumo, colunas: PRODUTOS.colunas }); $('erroProdutos').textContent = '';
    await usarPlus({ nome: f.name, carregado: new Date().toISOString(), lista: lista.filter(x => x[0]).map(x => [x[0], x[3]]) }, BANCO.ok); // PLU -> categoria (itens das senhas)
    redesenhar();
    if(BANCO.ok) await enviarProdutos(); // o time todo passa a usar este arquivo
  } catch(e){ $('erroProdutos').textContent = 'Não foi possível ler o arquivo de produtos. ' + e.message; }
}
async function removerProdutos(){ indexarProdutos('', []); await idbGravar('produtos', null); await usarPlus(null); redesenhar(); } // botão "Remover" do arquivo de produtos
function acharNoCadastro(f){ // fornecedor da base -> fornecedor do arquivo de produtos, pelo nome (sem LTDA, S.A., etc.)
  const k = nucleo(f); if(!k) return null;
  const exato = PRODUTOS.porForn.get(k); if(exato) return exato;
  const tk = new Set(k.split(' ')); let melhor = null, nota = 0;
  for(const [kk, v] of PRODUTOS.porForn){
    const t2 = kk.split(' '), comuns = t2.filter(x => tk.has(x) && x.length >= 3).length; if(!comuns) continue;
    let s = comuns / Math.max(tk.size, t2.length); // parte das palavras em comum
    if(Math.min(k.length, kk.length) >= 4 && ((' ' + kk + ' ').includes(' ' + k + ' ') || (' ' + k + ' ').includes(' ' + kk + ' '))) s = Math.max(s, .8); // um nome contém o outro
    if(s > nota){ nota = s; melhor = v; } }
  return nota >= .5 ? melhor : null;
}
function categoriaDoCadastro(f, cnpj){ // categoria mais comum dos produtos do fornecedor no arquivo: { cat, nome, share, top, total } ou null
  if(!PRODUTOS.porForn.size && !PRODUTOS.porCnpj.size) return null;
  const chave = (cnpj || '') + '|' + norm(f);
  if(!CACHE_FORN.has(chave)){ const e = (cnpj && PRODUTOS.porCnpj.get(cnpj)) || acharNoCadastro(f), dist = e && distribuicao(e.cats);
    CACHE_FORN.set(chave, dist ? { ...dist, nome: e.nome } : null); }
  return CACHE_FORN.get(chave);
}

// ----- Regras por fornecedor -----
let REGRAS = lerSalvo(CHAVES.regras); if(!Array.isArray(REGRAS)) REGRAS = []; // [{ forn, cat, origem: 'tela'|'aprendida', alterado, removida }]
const todasRegras = () => REGRAS.filter(r => !r.removida).concat(Object.entries(CONFIG.FORNECEDOR_CATEGORIA).map(([forn, cat]) => ({ forn, cat, origem: 'config' }))); // as da tela e as fixas do CONFIG
function regraDoFornecedor(f){ // regra cujo texto está contido no nome do fornecedor; a mais específica (texto mais longo) ganha
  const n = norm(f); if(!n) return null; let melhor = null;
  const lista = todasRegras();
  for(const r of lista){ const k = norm(r.forn); if(k && n.includes(k) && (!melhor || k.length > norm(melhor.forn).length)) melhor = r; }
  return melhor;
}
function salvarRegra(forn, cat, origem){ // cria ou troca a regra deste fornecedor (cat vazio = remove)
  const k = norm(forn); if(!k) return; let r = REGRAS.find(x => norm(x.forn) === k);
  if(!r){ if(!cat) return; r = { forn: String(forn).trim() }; REGRAS.push(r); }
  Object.assign(r, { cat: cat || r.cat, origem: cat ? origem : r.origem, removida: !cat, alterado: new Date().toISOString() });
  gravarSalvo(REGRAS, CHAVES.regras); REGRAS_PENDENTES.add(k); CAT_SUJO = true; if(BANCO.ok) salvarBanco();
}
function juntarRegras(lista){ // regras vindas do banco: em cada fornecedor vale a alteração mais recente
  let mudou = 0;
  for(const r of Array.isArray(lista) ? lista : []){ const h = REGRAS.find(x => norm(x.forn) === norm(r.forn));
    if(!h){ REGRAS.push({ ...r }); mudou++; } else if((r.alterado || '') > (h.alterado || '')){ Object.assign(h, r); mudou++; } }
  if(mudou){ gravarSalvo(REGRAS, CHAVES.regras); CAT_SUJO = true; }
  return mudou;
}

// ----- Histórico de escolhas do time -----
// Histórico do time: categorias escolhidas à mão para cada fornecedor (refeito a cada recálculo das categorias)
let HIST_CATS = new Map();
function montarHistoricoCategorias(){ // fornecedor -> categorias escolhidas à mão pelo time
  HIST_CATS = new Map();
  for(const d of todosRegistros()){ const c = canonCategoria(d.categoriaManual); if(!c) continue;
    const k = nucleo(d.fornecedor); if(!HIST_CATS.has(k)) HIST_CATS.set(k, new Map()); const m = HIST_CATS.get(k); m.set(c, (m.get(c) || 0) + 1); }
}
const historicoCategoria = f => { const m = HIST_CATS.get(nucleo(f)); return m ? distribuicao(m) : null; }; // categoria que o time mais escolhe para o fornecedor

// ----- Categoria automática -----
const nivelConfianca = c => c >= CONFIG.CONFIANCA.alta ? 'alta' : c >= CONFIG.CONFIANCA.media ? 'media' : 'baixa';
const ORIGEM_AUTO = { regra: 'pela regra do fornecedor', cadastro: 'pelo fornecedor no arquivo de produtos', historico: 'pelo histórico de escolhas do time',
  programacao: 'pelos itens da senha', pedido: 'pelos itens do pedido na programação', aprendido: 'pelo que o fornecedor entrega (programações)' };
const NOME_CONF = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa: conferir', manual: 'Escolhida na tela' };
// Categoria sugerida, com a confiança (0 a 1) e a explicação. A ordem das evidências está no topo desta seção.
function categoriaAutomatica(d){
  const pg = categoriaPelaProgramacao(d); if(pg) return pg; // itens da senha (ou do pedido) na programação: a fonte mais precisa
  const h = historicoCategoria(d.fornecedor), c = categoriaDoCadastro(d.fornecedor, d.cnpj), hDet = h && `${h.top} de ${h.total} escolhas do time para este fornecedor`;
  if(h && h.total >= 3 && h.share >= CONFIG.CONFIANCA.alta) return { cat: h.cat, origem: 'historico', conf: h.share, det: hDet };
  const ap = categoriaAprendida(d); if(ap && (!c?.cat || ap.conf >= c.share)) return ap; // o que o fornecedor entrega de fato (programações)
  if(c?.cat){ let conf = c.share, det = `${c.top} de ${c.total} produtos de ${c.nome} no arquivo de PLUs são desta categoria`;
    if(h && h.cat === c.cat){ conf = Math.min(.95, Math.max(conf, conf + .15 * h.share)); det += ' · confirmado pelo histórico do time'; }
    else if(h) det += ` · o time já escolheu ${h.cat} ${h.top} vez(es)`;
    return { cat: c.cat, nome: c.nome, origem: 'cadastro', conf, det }; }
  const r = regraDoFornecedor(d.fornecedor);
  if(r) return { cat: canonCategoria(r.cat), origem: 'regra', conf: r.origem === 'aprendida' ? .7 : .9, det: r.origem === 'aprendida' ? 'Regra aprendida de uma escolha' : 'Regra do fornecedor' };
  if(h) return { cat: h.cat, origem: 'historico', conf: h.share * Math.min(1, h.total / 3), det: hDet };
  return null;
}
function recalcularCategorias(){ unificarFornecedores(); montarHistoricoCategorias(); for(const d of DADOS) aplicar(d); for(const d of HIST.values()) aplicar(d); CAT_SUJO = false; } // refaz fornecedores unificados, histórico e a categoria de todas as NFs

/* =====================================================================
   10. PROGRAMAÇÃO DE AGENDAS (itens por senha)
   A planilha "Programação de agendas" traz, item a item, a SENHA, o PEDIDO, o COD. PRODUTO e a CATEGORIA.
   O painel guarda um resumo por senha (quantos itens de cada categoria) e aprende com ele:
   - a categoria da divergência pelos itens da própria senha (a fonte mais precisa);
   - pelo PEDIDO (o Continuum traz PEDIDOS C5/NF), quando a senha não está na programação;
   - o que cada fornecedor costuma entregar, para senhas que não estão em nenhuma programação;
   - o código do produto -> categoria, para completar itens que venham sem categoria.
   ===================================================================== */
const COLUNAS_PROG = {
  loja: ['loja'], nomeLoja: ['nome da loja'], senha: ['senha'], agenda: ['data da agenda', 'data agenda'], fornecedor: ['fornecedor'],
  pedido: ['pedido'], plu: ['cod produto', 'codigo produto', 'codigo do produto', 'plu', 'cod plu'], categoria: ['categoria'],
  statusItem: ['status item'], statusSenha: ['status senha']
};
let PROG = new Map(), PROG_ULT = '', PROG_CUR = null;           // senha -> { s, d, cd, f, p: [pedidos], c: { categoria: itens }, n }; hora do servidor da última atualização recebida
let PLU_APRENDIDO = new Map();                // código do produto -> categoria (aprendido das programações)
let PED_CATS = new Map(), FORN_PROG = new Map(); // pedido -> categorias; fornecedor -> categorias (índices refeitos a cada mudança)
// PLU -> categoria do arquivo de produtos (aba Categorias). Fica no banco (configuração "plus") e é o que dá a categoria
// aos itens da planilha de agendamentos. Vale mais que o aprendido das programações.
let PLU_CAT = new Map(), PLU_INFO = { nome: '', carregado: '' };
let CATS_SENHA = new Map(), PLUS_SEM_CAT = new Set(); // senha -> { categoria: itens }; PLUs dos itens que não estão no arquivo de PLUs
const catDoPlu = plu => PLU_CAT.get(plu) || PLU_APRENDIDO.get(plu) || '';
const catsDe = p => { garantirProg(); return CATS_SENHA.get(p.s) || p.c || {}; }; // categorias dos itens de uma senha
function catsDaSenha(p){ // programação: as categorias que vieram nela; agendamentos: a categoria de cada PLU
  if(p.c && Object.keys(p.c).length) return p.c;
  const c = {}; for(const plu of p.plus || []){ const cat = catDoPlu(plu); if(cat) c[cat] = (c[cat] || 0) + 1; else PLUS_SEM_CAT.add(plu); }
  return c;
}
function juntarNaProg(novo){ // junta uma senha nova com o que já se sabe dela (programação + agendamentos), sem perder nada
  const h = PROG.get(novo.s); if(!h){ PROG.set(novo.s, novo); return novo; }
  if(novo.c && Object.keys(novo.c).length){ h.c = novo.c; h.n = novo.n; }
  h.plus = [...new Set([...(h.plus || []), ...(novo.plus || [])])]; h.p = [...new Set([...(h.p || []), ...(novo.p || [])])];
  h.d = h.d || novo.d; h.cd = h.cd || novo.cd; h.f = h.f || novo.f;
  return h;
}
async function usarPlus(v, enviar){ // passa a usar uma lista PLU -> categoria (do arquivo carregado ou do banco); null apaga
  PLU_CAT = new Map(v?.lista || []); PLU_INFO = { nome: v?.nome || '', carregado: v?.carregado || '' };
  await idbGravar('plus', v?.lista?.length ? v : null);
  if(PROG.size) indexarProgramacao();
  if(enviar && v?.lista?.length) await enviarConfiguracao('plus', v);
}
function acharCabecalhoProg(rows){ // linha do cabeçalho da programação (precisa de SENHA, COD. PRODUTO e CATEGORIA)
  for(let i = 0; i < Math.min(rows.length, CONFIG.LINHAS_PARA_ACHAR_CABECALHO); i++){
    const cab = (rows[i] || []).map(norm), idx = {};
    for(const [k, nomes] of Object.entries(COLUNAS_PROG)) idx[k] = nomes.map(norm).map(x => cab.indexOf(x)).find(x => x >= 0) ?? -1;
    if(idx.senha >= 0 && idx.plu >= 0 && idx.categoria >= 0) return { linha: i, idx };
  }
  return null;
}
function lerProgramacao(rows){ // linhas da planilha -> resumo por senha (cada produto conta uma vez por senha)
  const c = acharCabecalhoProg(rows), g = (r, k) => c.idx[k] < 0 ? '' : (r[c.idx[k]] ?? ''), por = new Map();
  let itens = 0, cancelados = 0, foraCD = 0, semCat = 0;
  for(const r of rows.slice(c.linha + 1)){
    const senha = String(g(r, 'senha')).trim(); if(!senha) continue;
    if(/cancel/.test(norm(g(r, 'statusItem'))) || /cancel/.test(norm(g(r, 'statusSenha')))){ cancelados++; continue; }
    const cd = codigoDoCD(g(r, 'loja')) || codigoDoCD(g(r, 'nomeLoja')); if(!cd){ foraCD++; continue; }
    const plu = codigo(g(r, 'plu')); let cat = limparCategoria(g(r, 'categoria'));
    if(cat && plu) PLU_APRENDIDO.set(plu, cat); else if(!cat && plu) cat = PLU_APRENDIDO.get(plu) || '';
    if(!cat){ semCat++; continue; }
    let p = por.get(senha);
    if(!p){ const ag = paraData(g(r, 'agenda')); p = { s: senha, d: ag ? ag.toISOString() : null, cd, f: String(g(r, 'fornecedor')).trim(), p: [], c: {}, _plus: new Set() }; por.set(senha, p); }
    const ped = String(g(r, 'pedido')).replace(/\D/g, '').replace(/^0+/, ''); if(ped && !p.p.includes(ped)) p.p.push(ped);
    if(plu){ if(p._plus.has(plu)) continue; p._plus.add(plu); }
    p.c[cat] = (p.c[cat] || 0) + 1; itens++;
  }
  const lista = [...por.values()].map(({ _plus, ...x }) => ({ ...x, n: Object.values(x.c).reduce((a, b) => a + b, 0) }));
  return { lista, itens, cancelados, foraCD, semCat };
}
const somaCats = (m, c, peso = 1) => { for(const [k, n] of Object.entries(c)){ const cat = canonCategoria(k) || k; m.set(cat, (m.get(cat) || 0) + n * peso); } return m; }; // soma { categoria: itens } num Map (com o nome padrão da categoria)
let PROG_SUJO = false; // a programação ou os PLUs mudaram: os índices são refeitos na próxima vez que forem usados
function indexarProgramacao(){ PROG_SUJO = true; CACHE_FORN.clear(); CAT_SUJO = true; } // marca para refazer (ver garantirProg)
function garantirProg(){ if(PROG_SUJO){ PROG_SUJO = false; refazerIndicesProg(); } }
function refazerIndicesProg(){ // refaz as categorias de cada senha e os índices por pedido e por fornecedor; inclui as categorias na lista
  PED_CATS = new Map(); FORN_PROG = new Map(); CATS_SENHA = new Map(); PLUS_SEM_CAT = new Set();
  for(const p of PROG.values()){
    const c = catsDaSenha(p); CATS_SENHA.set(p.s, c); if(!Object.keys(c).length) continue;
    for(const ped of p.p || []){ if(!PED_CATS.has(ped)) PED_CATS.set(ped, new Map()); somaCats(PED_CATS.get(ped), c); }
    const k = nucleo(p.f); if(k){ if(!FORN_PROG.has(k)) FORN_PROG.set(k, { nome: p.f, cats: new Map(), senhas: 0 }); const x = FORN_PROG.get(k); somaCats(x.cats, c); x.senhas++; } }
  somarCategoriasProg(); CACHE_FORN.clear(); CAT_SUJO = true;
}
function somarCategoriasProg(){ // categorias que só aparecem na programação entram na lista de categorias do painel
  let novas = 0;
  for(const p of PROG.values()) for(const k of Object.keys(catsDe(p))){ const ch = chaveCategoria(k); if(ch && !CANON.has(ch)){ CANON.set(ch, limparCategoria(k)); novas++; } }
  if(novas) CATS = null;
}
const divisaoTxt = m => [...m].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${Math.round(n)} ${c}`).join(' · '); // "2 MERC4 · 1 BAZAR2"
function categoriaPelaProgramacao(d){ // 1) itens da própria senha; 2) itens do mesmo pedido
  garantirProg(); const ps = PROG.get(String(d.senha || '').trim());
  if(ps){ const m = somaCats(new Map(), catsDe(ps)), x = distribuicao(m);
    if(x) return { cat: x.cat, origem: 'programacao', conf: x.share, det: `${x.top} de ${x.total} itens da senha são desta categoria` + (x.share < 1 ? ` (${divisaoTxt(m)})` : '') }; }
  const peds = [...new Set((String(d.pedidos || '').match(/\d{5,}/g) || []).map(x => x.replace(/^0+/, '')))], m = new Map();
  for(const ped of peds){ const c = PED_CATS.get(ped); if(c) for(const [k, n] of c) m.set(k, (m.get(k) || 0) + n); }
  const x = distribuicao(m);
  return x ? { cat: x.cat, origem: 'pedido', conf: x.share * .95, det: `${x.top} de ${x.total} itens do pedido ${peds.join(', ')} são desta categoria` + (x.share < 1 ? ` (${divisaoTxt(m)})` : '') } : null;
}
function categoriaAprendida(d){ // o que o fornecedor costuma entregar, pelas programações carregadas
  garantirProg(); const e = FORN_PROG.get(nucleo(d.fornecedor)) || FORN_PROG.get(nucleo(nomeForn(d))); if(!e) return null;
  const x = distribuicao(e.cats); if(!x || x.total < 3) return null;
  return { cat: x.cat, origem: 'aprendido', conf: Math.min(.95, x.share), det: `${x.top} de ${x.total} itens que ${e.nome} entregou em ${e.senhas} ${e.senhas === 1 ? 'senha' : 'senhas'} das programações` + (x.share < 1 ? ` (${divisaoTxt(e.cats)})` : '') };
}
async function salvarProgLocal(){ await idbGravar('programacao', { url: CONFIG.SUPABASE.url, ult: PROG_ULT, cur: BANCO.cur.programacao || PROG_CUR, lista: [...PROG.values()], plu: [...PLU_APRENDIDO] }); } // guarda a programação neste navegador
async function carregarProgramacao(rows, nome){ // planilha da programação escolhida em "Carregar planilha"
  const r = lerProgramacao(rows);
  if(!r.lista.length){ $('aviso').textContent = `Programação ${nome}: nenhuma senha dos CDs ${nomesCDs()} com item e categoria` + (r.cancelados ? ` (${r.cancelados} itens cancelados ignorados)` : '') + '.'; return; }
  const juntos = r.lista.map(juntarNaProg); // não perde os PLUs que vieram da planilha de agendamentos
  indexarProgramacao(); await salvarProgLocal();
  redesenhar();
  const comItens = todosRegistros().filter(d => d.categoriaOrigem === 'programacao' || d.categoriaOrigem === 'pedido').length;
  $('aviso').textContent = `Programação ${nome}: ${r.lista.length} ${r.lista.length === 1 ? 'senha' : 'senhas'}, ${r.itens} itens`
    + (r.cancelados ? ` · ${r.cancelados} itens cancelados ignorados` : '') + (r.foraCD ? ` · ${r.foraCD} itens de outros CDs ignorados` : '') + (r.semCat ? ` · ${r.semCat} itens sem categoria` : '')
    + ` · ${comItens} ${comItens === 1 ? 'NF com divergência tem' : 'NFs com divergência têm'} agora a categoria pelos itens da senha ou do pedido.`;
  if(BANCO.ok) await enviarProgramacao(juntos);
}
// Planilha de itens dos agendamentos: uma linha por item (ID de Agendamento = senha, Código do Item = PLU, Unidade Destino = CD).
// Não traz a categoria: ela sai do arquivo de PLUs. Itens cancelados ou excluídos e de outros destinos ficam de fora.
const COLUNAS_ITENS = { senha: ['id de agendamento'], plu: ['codigo do item'], pedido: ['codigo do pedido', 'numero do pedido'], fornecedor: ['fornecedor'],
  destino: ['unidade destino'], agenda: ['data de agendamento'], status: ['status'], excluido: ['excluido'] };
function acharCabecalhoItens(rows){ // linha do cabeçalho da planilha de agendamentos (precisa de ID de Agendamento e Código do Item)
  for(let i = 0; i < Math.min(rows.length, CONFIG.LINHAS_PARA_ACHAR_CABECALHO); i++){
    const cab = (rows[i] || []).map(norm), idx = {};
    for(const [k, nomes] of Object.entries(COLUNAS_ITENS)) idx[k] = nomes.map(norm).map(x => cab.indexOf(x)).find(x => x >= 0) ?? -1;
    if(idx.senha >= 0 && idx.plu >= 0) return { linha: i, idx };
  }
  return null;
}
function lerItens(rows){ // linhas -> uma entrada por senha com os PLUs (cada PLU uma vez) e os pedidos
  const c = acharCabecalhoItens(rows), g = (r, k) => c.idx[k] < 0 ? '' : (r[c.idx[k]] ?? ''), por = new Map();
  let itens = 0, cancelados = 0, foraCD = 0;
  for(const r of rows.slice(c.linha + 1)){
    const senha = String(g(r, 'senha')).trim(), plu = codigo(g(r, 'plu')); if(!senha || !plu) continue; // linha vazia
    if(/cancel/.test(norm(g(r, 'status'))) || norm(g(r, 'excluido')) === 'sim'){ cancelados++; continue; }
    const cd = codigoDoCD(g(r, 'destino')); if(!cd){ foraCD++; continue; }
    let p = por.get(senha);
    if(!p){ const ag = paraData(g(r, 'agenda')); p = { s: senha, d: ag ? ag.toISOString() : null, cd, f: String(g(r, 'fornecedor')).trim(), p: [], c: {}, plus: [] }; por.set(senha, p); }
    const ped = String(g(r, 'pedido')).split('-')[0].replace(/\D/g, '').replace(/^0+/, ''); if(ped && !p.p.includes(ped)) p.p.push(ped); // "21316674-915" -> 21316674
    if(!p.plus.includes(plu)){ p.plus.push(plu); itens++; }
  }
  return { lista: [...por.values()], itens, cancelados, foraCD };
}
async function carregarItens(rows, nome){ // planilha de itens dos agendamentos escolhida em "Carregar planilha"
  const r = lerItens(rows);
  if(!r.lista.length){ $('aviso').textContent = `Itens por senha ${nome}: nenhuma senha dos CDs ${nomesCDs()} com item` + (r.cancelados ? ` (${r.cancelados} itens cancelados ignorados)` : '') + '.'; return; }
  const juntos = r.lista.map(juntarNaProg);
  indexarProgramacao(); await salvarProgLocal();
  redesenhar();
  const semCat = r.lista.reduce((a, p) => a + p.plus.filter(plu => !catDoPlu(plu)).length, 0);
  const comItens = todosRegistros().filter(d => d.categoriaOrigem === 'programacao' || d.categoriaOrigem === 'pedido').length;
  $('aviso').textContent = `Itens por senha ${nome}: ${r.lista.length} ${r.lista.length === 1 ? 'senha' : 'senhas'}, ${r.itens} itens`
    + (r.cancelados ? ` · ${r.cancelados} itens cancelados ou excluídos ignorados` : '') + (r.foraCD ? ` · ${r.foraCD} itens de outros destinos ignorados` : '')
    + (!PLU_CAT.size && !PLU_APRENDIDO.size ? ' · carregue o arquivo de PLUs (aba Categorias) para os itens ganharem categoria'
      : semCat ? ` · ${semCat} itens com PLU fora do arquivo de PLUs (atualize o arquivo na aba Categorias)` : '')
    + ` · ${comItens} ${comItens === 1 ? 'NF com divergência tem' : 'NFs com divergência têm'} agora a categoria pelos itens da senha ou do pedido.`;
  if(BANCO.ok) await enviarProgramacao(juntos);
}
async function enviarProgramacao(lista){ // grava os resumos no banco (em lotes); sem a tabela, fica só neste navegador
  if(!BANCO.ok || BANCO.semProg) return;
  try{ for(let i = 0; i < lista.length; i += 500) await gravarNoBanco('programacao', 'senha', lista.slice(i, i + 500).map(p => ({ senha: p.s, dados: p }))); }
  catch(e){ if(tabelaFaltando(e)){ BANCO.semProg = true; desenharProgramacao(); } else falhaBanco(e, true); }
}
async function buscarProgramacao(pronta){ // traz do banco os resumos novos (os colegas também carregam programações)
  if(BANCO.semProg) return 0;
  try{ let l = pronta;
    if(!l) l = BANCO.cur.programacao ? await baixarNovidades('programacao', 'senha,dados,alterado', 'senha') : await baixarTudo('programacao', 'senha,dados,alterado', 'senha', filtroDesde(PROG_ULT));
    if(!BANCO.cur.programacao) guardarCursor('programacao', 'senha', l.length ? l : (PROG_ULT ? [{ alterado: PROG_ULT, senha: '' }] : []));
    let mudou = 0;
    for(const x of l){ if(x.dados?.c || x.dados?.plus){ PROG.set(x.senha, x.dados); mudou++; } if(x.alterado > PROG_ULT) PROG_ULT = x.alterado; }
    if(mudou){ indexarProgramacao(); salvarProgLocal(); }
    return mudou; }
  catch(e){ if(tabelaFaltando(e)){ BANCO.semProg = true; return 0; } throw e; }
}

/* =====================================================================
   11. RESPONSÁVEIS POR CATEGORIA
   Arquivo com Categoria, Assistente e Comprador (e-mails), usado no e-mail de prioridade.
   Fica no banco para o time todo.
   ===================================================================== */
let RESPONSAVEIS = { nome: '', lista: [] }; // [{ categoria, assistente: { nome, email }, comprador: { nome, email } }]
// E-mails da ADM (sempre em cópia) e da ADM Tributária (divergências tributárias). Ficam no banco (configuração "adm"),
// e não no código, que é público no GitHub e no site. Preenchidos na aba Categorias, no quadro de responsáveis.
let ADM_EMAILS = { adm: '', admTributaria: '' };
const emailAdm = k => ADM_EMAILS[k] || CONFIG.EMAIL[k] || '';
async function salvarAdm(){ // botão "Salvar" dos e-mails da ADM
  const adm = emailsDe($('inAdm').value).join('; '), trib = emailsDe($('inAdmTrib').value).join('; ');
  const invalidos = [$('inAdm').value, $('inAdmTrib').value].join(';').split(/[;,\s]+/).filter(t => t && !emailsDe(t).length);
  if(invalidos.length){ $('msgAdm').textContent = 'Confira: ' + invalidos.join(', ') + (invalidos.length === 1 ? ' não é um e-mail válido.' : ' não são e-mails válidos.'); return; }
  ADM_EMAILS = { adm, admTributaria: trib, alterado: new Date().toISOString() }; await idbGravar('adm', ADM_EMAILS);
  if(BANCO.ok){ await enviarConfiguracao('adm', ADM_EMAILS); $('msgAdm').textContent = BANCO.semConfig ? 'Salvo só neste computador (o banco ainda não tem a tabela de configurações).' : 'Salvo no banco, para o time todo.'; }
  else $('msgAdm').textContent = 'Salvo neste computador. Entre no banco para valer para o time todo.';
  desenharResponsaveis();
}
const emailsDe = t => String(t ?? '').split(/[;,\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)); // e-mails válidos de um texto (separados por ; , ou espaço)
function acharColunasResponsaveis(rows){ // cabeçalho com Categoria e pelo menos Assistente ou Comprador
  for(let i = 0; i < Math.min(rows.length, CONFIG.LINHAS_PARA_ACHAR_CABECALHO); i++){
    const cab = rows[i].map(norm), achar = raiz => cab.map((h, j) => h.includes(raiz) && !NAO_E_NOME.test(h) ? j : -1).filter(j => j >= 0);
    const cat = cab.findIndex(h => h.includes('categ') && !NAO_E_NOME.test(h)), as = achar('assist'), co = achar('compr');
    if(cat >= 0 && (as.length || co.length)) return { linha: i, cat, as, co };
  }
  return null;
}
function papel(rows, c, cols){ // entre as colunas do papel (ex.: assistente), a que tem e-mails e a que tem o nome
  if(!cols.length) return () => ({ nome: '', email: '' });
  const corpo = rows.slice(c.linha + 1), arrobas = j => corpo.filter(r => emailsDe(r[j]).length).length;
  const ordem = [...cols].sort((a, b) => arrobas(b) - arrobas(a)), jE = ordem[0], jN = cols.find(j => j !== jE && !arrobas(j));
  return r => ({ email: emailsDe(r[jE]).join('; '), nome: jN != null ? String(r[jN] ?? '').trim() : (emailsDe(r[jE]).length ? '' : String(r[jE] ?? '').trim()) });
}
async function carregarResponsaveis(f){ // arquivo de responsáveis escolhido na aba Categorias
  try{
    const rows = await lerPlanilha(f, acharColunasResponsaveis), c = acharColunasResponsaveis(rows);
    if(!c) throw new Error('Não encontrei as colunas. O arquivo precisa de uma coluna Categoria e de colunas de Assistente e/ou Comprador (com os e-mails).');
    const as = papel(rows, c, c.as), co = papel(rows, c, c.co);
    const lista = rows.slice(c.linha + 1).map(r => ({ categoria: limparCategoria(r[c.cat]), assistente: as(r), comprador: co(r) }))
      .filter(x => x.categoria && (x.assistente.email || x.comprador.email));
    if(!lista.length) throw new Error('Nenhuma linha com categoria e e-mail.');
    RESPONSAVEIS = { nome: f.name, lista, carregado: new Date().toISOString() };
    await idbGravar('responsaveis', RESPONSAVEIS); $('erroResp').textContent = '';
    if(BANCO.ok) await enviarConfiguracao('responsaveis', RESPONSAVEIS);
    desenharResponsaveis();
  } catch(e){ $('erroResp').textContent = 'Não foi possível ler o arquivo de responsáveis. ' + (e.message || e); }
}
// Código da categoria: a primeira palavra, com o número junto ("BAS1 LTE,AC,TRI" -> "bas1", "BAZAR1 (DESCART" -> "bazar1", "Bazar 2" -> "bazar2").
// O arquivo de responsáveis costuma trazer a descrição grudada e cortada; o código é o que bate com a categoria da NF.
const codigoCategoria = t => chaveCategoria(t); // o código é a própria chave da categoria (ver raizCategoria)
function responsavelDe(cat){ // pela categoria exata; depois pelo código; por fim por uma linha do grupo (ex.: "BAZAR" vale para Bazar2, Bazar10...)
  const L = RESPONSAVEIS.lista, k = chaveCategoria(cat), cod = codigoCategoria(cat), g = chaveCategoria(grupoDaCategoria(cat));
  return L.find(r => chaveCategoria(r.categoria) === k) || (cod && L.find(r => codigoCategoria(r.categoria) === cod))
    || L.find(r => chaveCategoria(r.categoria) === g) || null;
}

/* =====================================================================
   12. FILTROS DO TOPO
   CD, período, turno, categoria, situação e fornecedor. Valem para o Painel e a Base detalhada
   (datas e turno pela DATA/HORA AGENDA).
   ===================================================================== */
const FILTRO = { periodo: 'tudo', de: null, ate: null, turno: '', cat: '', sit: '', tipo: '', forn: '', cd: '' };
function lerFiltros(){ // lê os campos do topo e calcula o intervalo de datas (de: inclusive, ate: exclusive)
  const p = $('fPeriodo').value, hoje = diaSoma(new Date(), 0), amanha = diaSoma(hoje, 1);
  const deCampo = v => v ? new Date(v + 'T00:00') : null;
  const faixas = { tudo: [null, null], hoje: [hoje, amanha], ontem: [diaSoma(hoje, -1), hoje], d7: [diaSoma(hoje, -6), amanha], d30: [diaSoma(hoje, -29), amanha],
    mes: [new Date(hoje.getFullYear(), hoje.getMonth(), 1), amanha], mesant: [new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1), new Date(hoje.getFullYear(), hoje.getMonth(), 1)],
    custom: [deCampo($('fDe').value), $('fAte').value ? diaSoma(deCampo($('fAte').value), 1) : null] };
  [FILTRO.de, FILTRO.ate] = faixas[p] || faixas.tudo;
  Object.assign(FILTRO, { periodo: p, turno: $('fTurno').value, cat: $('fCat').value, sit: $('fSit').value, tipo: $('fTipo').value, forn: norm($('fForn').value), cd: $('fCD').value });
  gravarTexto(CHAVES.cd, FILTRO.cd); // lembra o CD neste computador
  $('fDatas').classList.toggle('hidden', p !== 'custom');
}
const filtroAtivo = () => !!(FILTRO.de || FILTRO.ate || FILTRO.turno !== '' || FILTRO.cat || FILTRO.sit || FILTRO.tipo || FILTRO.forn); // algum filtro além do CD?
const SITUACOES = { // filtro "Situação": o que entra em cada opção
  abertas: d => !d.encerrada, encerradas: d => d.encerrada, fora: d => FORA_DO_PRAZO.has(prazoC(d).nivel), pedir: d => prazoC(d).nivel === 'vencido',
  recusar: d => ['avaliar', 'recusar'].includes(prazoC(d).nivel), conferir: d => d.confianca?.nivel === 'baixa', sem: d => !d.status, chamado: d => d.status === 'chamado', prioridade: d => d.status === 'prioridade',
  resolvida: d => d.status === 'resolvida', recusa: recusada, recusa_total: d => d.status === 'recusa_total', recusa_parcial: d => d.status === 'recusa_parcial' };
function noTurno(data, t){ const h = data.getHours(); return t.ini < t.fim ? h >= t.ini && h < t.fim : h >= t.ini || h < t.fim; } // a hora da data cai no turno? (turno que passa da meia-noite também)
function passaFiltro(d){ // a senha entra nos filtros do topo? (datas e turno pela DATA/HORA AGENDA)
  const f = FILTRO, ag = d.agenda;
  if((f.de || f.ate) && (!ag || (f.de && ag < f.de) || (f.ate && ag >= f.ate))) return false;
  if(f.turno !== '' && (!ag || !noTurno(ag, CONFIG.TURNOS[+f.turno]))) return false;
  if(f.sit && SITUACOES[f.sit] && !SITUACOES[f.sit](d)) return false;
  if(f.tipo && d.tipo !== f.tipo) return false; // comercial, tributária ou não informado
  if(f.forn && !norm(nomeForn(d)).includes(f.forn) && !norm(d.fornecedor).includes(f.forn)) return false;
  if(f.cd && d.cdCod !== f.cd) return false;
  if(f.cat){
    if(f.cat === SEM_CATEGORIA) return d.categoria === SEM_CATEGORIA;
    if(f.cat.startsWith('grupo:')){ const g = f.cat.slice(6); return d.categoria === g || (listaCategorias()[g] || []).includes(d.categoria); }
    return d.categoria === f.cat;
  }
  return true;
}
function passaFiltroSemFornecedor(d){ const f = FILTRO.forn; FILTRO.forn = ''; try{ return passaFiltro(d); } finally{ FILTRO.forn = f; } } // para listar os fornecedores do filtro
function passaFiltroSemData(d){ const f = { ...FILTRO }; FILTRO.de = FILTRO.ate = null; try{ return passaFiltro(d); } finally{ Object.assign(FILTRO, f); } } // para a exportação (as datas são as do quadro de exportação)
function aplicarFiltros(){ LIMITE_BASE = CONFIG.MAX_LINHAS_BASE; lerFiltros(); redesenhar(); } // depois de mudar um filtro: Base volta ao começo e a tela é refeita
function limparFiltro(id){ // tira um filtro (ou todos, menos o CD)
  const ids = id === 'todos' ? ['fPeriodo', 'fTurno', 'fCat', 'fSit', 'fTipo', 'fForn'] : [id];
  for(const x of ids){ if(x === 'fPeriodo'){ $('fPeriodo').value = 'tudo'; $('fDe').value = $('fAte').value = ''; } else $(x).value = ''; }
  aplicarFiltros();
}

/* =====================================================================
   13. BANCO DE DADOS (Supabase)
   Login único do time. O painel baixa o histórico, grava cada alteração e, a cada poucos segundos,
   busca o que os colegas mudaram. Cada base carregada é juntada ao histórico, sem repetir a mesma senha e NF.
   Uma cópia do histórico fica neste navegador: ao abrir, o painel baixa só o que mudou.
   As tabelas são criadas pelo arquivo supabase/schema.sql.
   ===================================================================== */

// ----- Estado e formato dos registros -----
const BANCO = { ok: false, erro: '', sessao: null, timer: null, sincronizado: null, conectando: false, enviando: false, deNovo: false,
  ult: { registros: '', regras: '', produtos: '', configuracoes: '' }, // ult: hora (do servidor) da alteração mais recente já recebida de cada tabela
  cur: {} }; // cur: { tabela: { t: hora, k: chave } } da última linha recebida, para buscar só o que veio depois (sem baixar de novo)
const PENDENTES = new Set(), REGRAS_PENDENTES = new Set(); // senhas e regras alteradas aqui que ainda não foram gravadas no banco
const CAMPOS_ARQUIVO = ['senha','nf','cd','status','statusPlanilha','statusArquivo','cancelada','fornecedor','cnpj','categoriaArquivo','tipoArquivo','tipoPorColuna','agenda','inicio','resolucaoArquivo','descricao',
  'chegada','liberacao','tempoDivContinuum','tipoRecusa','setorRecusa','motivoRecusa','detalheRecusa','pedidos'];
const CAMPOS_MANUAIS = ['tipoManual','categoriaManual','resolucaoManual','chamadoManual','statusManual','chamadoEm','prioridadeEm'];
const CAMPOS_DATA = ['agenda','inicio','resolucaoArquivo','resolucaoManual','chamadoEm','prioridadeEm','primeiraVez','ultimaVez','chegada','liberacao'];
// NF -> objeto gravado no banco (datas em texto ISO)
function paraJson(d){ const o = { id: d.id, alterado: d.alterado };
  for(const k of [...CAMPOS_ARQUIVO, ...CAMPOS_MANUAIS, 'primeiraVez', 'ultimaVez']) if(d[k] != null && d[k] !== '') o[k] = d[k] instanceof Date ? d[k].toISOString() : d[k];
  return o; }
// Objeto do banco -> NF
function deJson(o, emLote){ const d = { ...o }; for(const k of CAMPOS_DATA) d[k] = d[k] ? new Date(d[k]) : null; // emLote: o recálculo geral vem depois
  d.tipoArquivo = d.tipoArquivo || 'nd'; return emLote ? d : aplicar(d); }
const marcar = d => { d.alterado = new Date().toISOString(); PENDENTES.add(d.id); }; // marca a senha como alterada (vai para o banco)

function alterou(d){ // depois de uma escolha na tela: recalcula, guarda no banco e redesenha o painel
  marcar(d); aplicar(d); if(BANCO.ok && HIST.has(d.id)) salvarBanco(); novoCiclo(); desenharPainel(); desenharBanco();
}

// ----- Juntar base, banco e backup -----
function juntarDoArquivo(regs){ // junta registros vindos do banco (ou de um backup) com os da tela: em cada senha vale a alteração mais recente
  let mudou = 0;
  for(const r of regs){ const h = HIST.get(r.id);
    if(!h){ HIST.set(r.id, r); mudou++; }
    else if((r.alterado || '') > (h.alterado || '')){ Object.assign(h, r); aplicar(h); mudou++; } // mantém o mesmo objeto (a tabela aponta para ele)
    else if(r.alteradoPor){ h.alteradoPor = r.alteradoPor; h.alteradoEm = r.alteradoEm; } }
  return mudou;
}
function juntarBase(regs, outras){ // junta a base carregada ao histórico; devolve quantas senhas são novas e quantas foram atualizadas
  const agora = new Date(); let novas = 0, atualizadas = 0;
  regs.forEach((r, i) => { const h = HIST.get(r.id);
    if(!h){ r.primeiraVez = agora; r.ultimaVez = agora; marcar(r); HIST.set(r.id, r); novas++; return; }
    const resolvida = !!h.resolucaoArquivo;
    for(const k of CAMPOS_ARQUIVO){ // o que veio da planilha é atualizado, mas vazio não apaga o que o banco já sabe (ex.: base antiga carregada depois)
      const vazio = r[k] == null || r[k] === '' || (k === 'tipoArquivo' && r[k] === 'nd');
      if(vazio || (k === 'status' && resolvida)) continue;
      if(k === 'tipoPorColuna' && r.tipoArquivo === 'nd') continue;
      h[k] = r[k]; }
    for(const k of CAMPOS_MANUAIS) if(h[k] == null && r[k] != null) h[k] = r[k]; // escolha manual: mantém a do banco
    h.ultimaVez = agora; marcar(h); aplicar(h); regs[i] = h; atualizadas++; });
  for(const o of outras || []){ const h = HIST.get(o.id); if(!h) continue; // senha do histórico que hoje não está mais divergente
    h.status = o.status;
    if(o.cancelada !== undefined && !!h.cancelada !== !!o.cancelada) h.cancelada = !!o.cancelada; // cancelada depois: sai do painel (e volta se a base seguinte não disser mais)
    if(FINAIS.has(o.statusArquivo) && !FINAIS.has(h.statusArquivo)){ h.statusArquivo = o.statusArquivo; for(const k of ['tipoRecusa', 'setorRecusa', 'motivoRecusa', 'detalheRecusa', 'liberacao']) if(o[k]) h[k] = o[k]; }
    if(o.resolucaoArquivo && !h.resolucaoArquivo){ h.resolucaoArquivo = o.resolucaoArquivo; h.inicio = h.inicio || o.inicio; }
    if(h.tipoArquivo === 'nd' && o.tipoArquivo !== 'nd'){ h.tipoArquivo = o.tipoArquivo; h.tipoPorColuna = o.tipoPorColuna; h.inicio = h.inicio || o.inicio; }
    h.ultimaVez = agora; marcar(h); aplicar(h); atualizadas++; }
  return { novas, atualizadas };
}

// ----- Conversa com o Supabase (API REST, sem biblioteca) -----
// --- Conversa com o Supabase (API REST, sem biblioteca) ---
const bancoConfigurado = () => !!(CONFIG.SUPABASE.url && CONFIG.SUPABASE.chave);
class ErroBanco extends Error { constructor(msg, status, codigo){ super(msg); this.status = status; this.codigo = codigo; } }
const tabelaFaltando = e => e.codigo === 'PGRST205' || e.codigo === '42P01' || e.status === 404; // tabela ainda não criada pelo schema.sql
async function sb(caminho, { metodo = 'GET', corpo, prefer, semSessao } = {}){ // uma chamada ao Supabase; erro vira ErroBanco
  if(!semSessao) await garantirSessao();
  const cab = { apikey: CONFIG.SUPABASE.chave, 'Content-Type': 'application/json' };
  if(!semSessao) cab.Authorization = 'Bearer ' + BANCO.sessao.access_token;
  if(prefer) cab.Prefer = prefer;
  let r;
  try{ r = await fetch(CONFIG.SUPABASE.url.replace(/\/+$/, '') + caminho, { method: metodo, headers: cab, body: corpo == null ? undefined : JSON.stringify(corpo) }); }
  catch(e){ throw new ErroBanco(String(e?.message || e), 0, 'rede'); }
  const t = await r.text(); let j = null; try{ j = t ? JSON.parse(t) : null; } catch(e){}
  if(!r.ok) throw new ErroBanco(j?.msg || j?.message || j?.error_description || j?.error || t || r.statusText, r.status, j?.code || j?.error_code || (typeof j?.error === 'string' ? j.error : ''));
  return j;
}
function guardarSessao(s){ // s: resposta do login ou da renovação (o acesso vale 1 hora e é renovado sozinho)
  BANCO.sessao = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expira: Date.now() + (s.expires_in || 3600) * 1000,
    email: s.user?.email || s.email || BANCO.sessao?.email || '' } : null;
  try{ if(BANCO.sessao) localStorage.setItem(CHAVES.sessao, JSON.stringify(BANCO.sessao)); else localStorage.removeItem(CHAVES.sessao); } catch(e){}
}
async function garantirSessao(){ // renova o acesso ao banco quando está para vencer
  if(!BANCO.sessao) throw new ErroBanco('sem sessão', 401, 'sem_sessao');
  if(BANCO.sessao.expira - Date.now() > 60000) return;
  if(!BANCO.renovando) BANCO.renovando = sb('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: BANCO.sessao.refresh_token }, semSessao: true })
    .then(guardarSessao).catch(e => { if(e.codigo !== 'rede') guardarSessao(null); throw e.codigo === 'rede' ? e : new ErroBanco('sessão expirada', 401, 'sessao_expirada'); })
    .finally(() => { BANCO.renovando = null; });
  await BANCO.renovando;
}
const gravarNoBanco = (tabela, conflito, linhas) => // insere ou atualiza linhas (a coluna "conflito" identifica a linha)
  sb(`/rest/v1/${tabela}?on_conflict=${conflito}`, { metodo: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', corpo: linhas });
async function baixarTudo(tabela, campos, ordem, filtro = ''){ // lê a tabela (ou só o que o filtro pede), de 1000 em 1000 linhas, 4 páginas de cada vez
  const pag = ini => sb(`/rest/v1/${tabela}?select=${campos}&order=${ordem}&limit=1000&offset=${ini}${filtro}`);
  const tudo = await pag(0); if(tudo.length < 1000) return tudo;
  for(let ini = 1000; ; ini += 4000){
    const ls = await Promise.all([0, 1000, 2000, 3000].map(o => pag(ini + o)));
    for(const l of ls) tudo.push(...l);
    if(ls.some(l => l.length < 1000)) return tudo;
  }
}
// Novidades de uma tabela: só as linhas depois da última recebida (pela hora e, no empate, pela chave), em ordem, de 1000 em 1000.
// Antes era "os últimos 30 s de novo", o que baixava as mesmas linhas a cada 15 s e podia travar depois de uma carga grande.
const valorFiltro = v => encodeURIComponent('"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
function filtroCursor(tabela, chave){
  const c = BANCO.cur[tabela]; if(!c) return desde(tabela); // primeira vez: pela hora, com folga
  return `&or=(alterado.gt.${valorFiltro(c.t)},and(alterado.eq.${valorFiltro(c.t)},${chave}.gt.${valorFiltro(c.k)}))`;
}
function guardarCursor(tabela, chave, linhas, emOrdem){ // a linha mais recente vira o ponto de partida da próxima busca
  // emOrdem: as linhas vieram ordenadas pelo banco (hora, chave) e a última marca o ponto exato. Fora de ordem, guarda só a hora:
  // a próxima busca relê as linhas daquele mesmo instante (o banco pode ordenar textos diferente do navegador).
  const c = BANCO.cur[tabela], u = linhas[linhas.length - 1];
  if(emOrdem){ if(u?.alterado) BANCO.cur[tabela] = { t: u.alterado, k: String(u[chave]) }; }
  else { let t = ''; for(const l of linhas) if(l.alterado > t) t = l.alterado;
    if(t && (!c || t > c.t)) BANCO.cur[tabela] = { t, k: '' }; }
  anotar(tabela, linhas);
}
async function baixarNovidades(tabela, campos, chave){
  const tudo = [];
  for(;;){ const l = await sb(`/rest/v1/${tabela}?select=${campos}&order=alterado.asc,${chave}.asc&limit=1000${filtroCursor(tabela, chave)}`);
    tudo.push(...l); guardarCursor(tabela, chave, l, true); if(l.length < 1000) return tudo; }
}
function deLinha(l, emLote){ const d = deJson({ ...l.dados, id: l.id }, emLote); d.alteradoPor = l.alterado_por || ''; d.alteradoEm = l.alterado ? new Date(l.alterado) : null; return d; } // linha da tabela registros -> NF (com quem alterou e quando)
function anotar(tabela, linhas){ for(const l of linhas) if(l.alterado && l.alterado > BANCO.ult[tabela]) BANCO.ult[tabela] = l.alterado; } // guarda a hora da alteração mais recente recebida de cada tabela
const filtroDesde = iso => iso ? '&alterado=gt.' + encodeURIComponent(new Date(Date.parse(iso) - 30000).toISOString()) : ''; // só o que mudou depois de iso (30 s de folga)
const desde = tabela => filtroDesde(BANCO.ult[tabela]); // filtro "só o que mudou" de uma tabela

// ----- Cópia do histórico neste navegador -----
// Cópia do histórico neste navegador: ao abrir, o painel mostra a cópia e baixa do banco só o que mudou desde então.
// Assim o painel abre rápido e gasta pouco do plano gratuito do Supabase, mesmo com muitas pessoas e anos de histórico.
let esperaCache = null;
function salvarCache(){ clearTimeout(esperaCache); esperaCache = setTimeout(() => { if(!BANCO.ok || !BANCO.ult.registros) return; // sem a hora do servidor, a cópia não serve
  idbGravar('cacheHist', { url: CONFIG.SUPABASE.url, ult: BANCO.ult.registros, cur: BANCO.cur.registros || null,
    regs: [...HIST.values()].map(d => ({ ...paraJson(d), _por: d.alteradoPor || '', _em: d.alteradoEm ? d.alteradoEm.toISOString() : '' })) }); }, 3000); }

// ----- Entrar, sair e abrir -----
async function iniciarBanco(){ // ao abrir a página: volta ao banco se o login estiver guardado
  if(!bancoConfigurado()){ desenharBanco(); return; }
  try{ BANCO.sessao = JSON.parse(localStorage.getItem(CHAVES.sessao) || 'null'); } catch(e){}
  if(BANCO.sessao?.refresh_token) await abrirBancoSupabase(); else desenharBanco();
}
async function entrarBanco(email, senha){ // login com e-mail e senha
  BANCO.erro = ''; BANCO.ultimoEmail = email; BANCO.conectando = true; desenharBanco('', true);
  try{ guardarSessao(await sb('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email, password: senha }, semSessao: true })); await abrirBancoSupabase(); }
  catch(e){ BANCO.conectando = false; falhaBanco(e); }
}
async function sairBanco(){ // botão "Sair" do banco
  try{ if(BANCO.sessao) await sb('/auth/v1/logout', { metodo: 'POST' }); } catch(e){}
  guardarSessao(null); clearInterval(BANCO.timer); BANCO.ok = false; BANCO.erro = ''; HIST.clear(); PENDENTES.clear(); REGRAS_PENDENTES.clear();
  clearTimeout(esperaCache); await idbGravar('cacheHist', null); // ao sair, a cópia do histórico é apagada deste computador
  BANCO.ult = { registros: '', regras: '', produtos: '', configuracoes: '' }; BANCO.cur = {}; BANCO.copia = false; VISAO = 'base'; redesenhar();
}
async function abrirBancoSupabase(){ // depois do login (ou com o login guardado): baixa tudo e passa a usar o banco
  BANCO.conectando = true; BANCO.cur = {};
  try{
    const cache = await idbLer('cacheHist'), temCache = cache?.url === CONFIG.SUPABASE.url && cache.ult && Array.isArray(cache.regs);
    HIST.clear(); BANCO.ult = { registros: temCache ? cache.ult : '', regras: '', produtos: '', configuracoes: '' };
    if(temCache){ // mostra na hora a cópia guardada neste computador; as novidades do banco chegam em seguida
      juntarDoArquivo(cache.regs.map(o => { const d = deJson(o, true); d.alteradoPor = o._por || ''; d.alteradoEm = o._em ? new Date(o._em) : null; return d; }));
      BANCO.copia = true; VISAO = 'hist'; CAT_SUJO = true; redesenhar(); }
    desenharBanco('', true);
    const filtro = temCache ? filtroDesde(cache.ult) : ''; // com cópia: só o que mudou
    if(temCache && cache.cur?.t) BANCO.cur.registros = cache.cur; // com o ponto exato da última leitura, só vem o que é novo de verdade
    if(PROG_CUR?.t && PROG_ULT) BANCO.cur.programacao = PROG_CUR;
    const semTabela = (p, marca) => p.catch(e => { if(tabelaFaltando(e)){ BANCO[marca] = true; return null; } throw e; });
    const [linhas, regras, prod, configs, progLinhas] = await Promise.all([ // tudo ao mesmo tempo (antes era um depois do outro)
      BANCO.cur.registros ? baixarNovidades('registros', 'id,dados,alterado,alterado_por', 'id') : baixarTudo('registros', 'id,dados,alterado,alterado_por', 'id', filtro),
      baixarTudo('regras', 'forn_chave,dados,alterado', 'forn_chave'), sb('/rest/v1/produtos?select=nome,colunas,resumo,alterado&id=eq.1'),
      semTabela(sb('/rest/v1/configuracoes?select=chave,valor,alterado'), 'semConfig'),
      semTabela(BANCO.cur.programacao ? baixarNovidades('programacao', 'senha,dados,alterado', 'senha') : baixarTudo('programacao', 'senha,dados,alterado', 'senha', filtroDesde(PROG_ULT)), 'semProg')]);
    juntarDoArquivo(linhas.map(l => deLinha(l, true))); guardarCursor('registros', 'id', linhas);
    if(juntarRegras(regras.map(r => r.dados))) CACHE_FORN.clear(); guardarCursor('regras', 'forn_chave', regras);
    if(prod[0]){ usarProdutosDoBanco(prod[0]); anotar('produtos', prod); }
    else if(PRODUTOS.total) await enviarProdutos(); // arquivo de produtos que só estava neste navegador vai para o banco
    if(!(configs ? await buscarConfiguracoes(true, configs) : 0) && !BANCO.semConfig){ // configurações que só estavam neste navegador vão para o banco
      if(RESPONSAVEIS.lista.length) await enviarConfiguracao('responsaveis', RESPONSAVEIS);
      if((UNIOES.manuais || []).length || (UNIOES.separados || []).length) await enviarConfiguracao('fornecedores', UNIOES); }
    if(!BANCO.semConfig && !BANCO.temAdm && (ADM_EMAILS.adm || ADM_EMAILS.admTributaria)) await enviarConfiguracao('adm', ADM_EMAILS); // e-mails da ADM que só estavam neste navegador
    if(!BANCO.semConfig && !BANCO.temPlus && PLU_CAT.size) await enviarConfiguracao('plus', { ...PLU_INFO, lista: [...PLU_CAT] }); // PLUs que só estavam neste navegador
    const progAntes = PROG_ULT; if(progLinhas) await buscarProgramacao(progLinhas); // resumos das programações que o time já carregou
    if(!BANCO.semProg && PROG.size && !progAntes && !PROG_ULT) await enviarProgramacao([...PROG.values()]); // programação que só estava neste navegador
    BANCO.ok = true; BANCO.copia = false; BANCO.erro = ''; BANCO.conectando = false; VISAO = 'hist';
    if(BASE_REAL) juntarBase(DADOS, DADOS.outras); // a base que já estava aberta entra no histórico
    CAT_SUJO = true; // fornecedores unificados e categorias consideram o histórico do banco
    for(const r of REGRAS) if(!regras.some(x => x.forn_chave === norm(r.forn))) REGRAS_PENDENTES.add(norm(r.forn)); // regras criadas antes do banco
    redesenhar(); await enviarPendentes(); vigiarBanco(); salvarCache();
  } catch(e){ BANCO.conectando = false; BANCO.copia = false; falhaBanco(e); }
}

// ----- Gravar -----
let esperaGravar = null;
const salvarBanco = () => { clearTimeout(esperaGravar); esperaGravar = setTimeout(enviarPendentes, 600); }; // junta cliques seguidos numa gravação só
async function enviarPendentes(){ // grava no banco, em lotes, as senhas e as regras alteradas aqui
  if(!BANCO.ok) return;
  if(BANCO.enviando){ BANCO.deNovo = true; return; }
  BANCO.enviando = true;
  try{
    do{ BANCO.deNovo = false;
      const ids = [...PENDENTES].filter(id => HIST.has(id)); PENDENTES.clear();
      for(let i = 0; i < ids.length; i += 500){
        try{ await gravarNoBanco('registros', 'id', ids.slice(i, i + 500).map(id => ({ id, dados: paraJson(HIST.get(id)) }))); }
        catch(e){ ids.slice(i).forEach(id => PENDENTES.add(id)); throw e; } } // o que não foi gravado tenta de novo depois
      const ks = [...REGRAS_PENDENTES]; REGRAS_PENDENTES.clear();
      const linhas = ks.map(k => REGRAS.find(r => norm(r.forn) === k)).filter(Boolean).map(r => ({ forn_chave: norm(r.forn), dados: r }));
      if(linhas.length) try{ await gravarNoBanco('regras', 'forn_chave', linhas); }
        catch(e){ ks.forEach(k => REGRAS_PENDENTES.add(k)); throw e; }
    } while(BANCO.deNovo);
    BANCO.sincronizado = new Date(); BANCO.erro = ''; desenharBanco(); salvarCache();
  } catch(e){ falhaBanco(e, true); }
  finally{ BANCO.enviando = false; }
}
async function enviarConfiguracao(chave, valor){ // grava uma configuração do time (ex.: responsáveis)
  try{ await gravarNoBanco('configuracoes', 'chave', [{ chave, valor }]); BANCO.semConfig = false; }
  catch(e){
    if(!tabelaFaltando(e)) throw e;
    BANCO.semConfig = true;
    $('erroResp').textContent = 'O arquivo foi lido e vale neste computador, mas o banco ainda não tem a tabela de configurações: '
      + 'rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase para o time todo receber.';
  }
}
async function enviarProdutos(){ // grava o resumo do arquivo de produtos para o time todo
  if(!PRODUTOS.total) return;
  await gravarNoBanco('produtos', 'id', [{ id: 1, nome: PRODUTOS.nome, colunas: PRODUTOS.colunas || '', resumo: PRODUTOS.resumo }]);
}

// ----- Buscar o que os colegas mudaram -----
function vigiarBanco(){ clearInterval(BANCO.timer); BANCO.timer = setInterval(buscarNovidades, CONFIG.SUPABASE.intervaloSeg * 1000); }
async function buscarNovidades(){ // traz o que os colegas gravaram desde a última busca
  if(!BANCO.ok) return;
  try{
    if(PENDENTES.size || REGRAS_PENDENTES.size) await enviarPendentes();
    const depoisDe = BANCO.ult.produtos ? '&alterado=gt.' + encodeURIComponent(BANCO.ult.produtos) : ''; // produtos é uma linha só
    const [linhas, regras, prod] = await Promise.all([
      baixarNovidades('registros', 'id,dados,alterado,alterado_por', 'id'),
      baixarNovidades('regras', 'forn_chave,dados,alterado', 'forn_chave'),
      sb(`/rest/v1/produtos?select=nome,colunas,resumo,alterado&id=eq.1${depoisDe}`)]);
    let mudou = juntarDoArquivo(linhas.map(l => deLinha(l))) + juntarRegras(regras.map(r => r.dados));
    if(prod[0] && prod[0].alterado > BANCO.ult.produtos){ usarProdutosDoBanco(prod[0]); anotar('produtos', prod); mudou++; }
    mudou += await buscarConfiguracoes(false) + await buscarProgramacao();
    if(mudou){ CACHE_FORN.clear(); CAT_SUJO = true; redesenharSemAtrapalhar(); salvarCache(); }
    BANCO.sincronizado = new Date(); if(BANCO.erro){ BANCO.erro = ''; } desenharBanco();
  } catch(e){ falhaBanco(e, true); }
}
async function buscarConfiguracoes(tudo, pronta){ // traz as configurações do time (tudo, ou só as novas); sem a tabela, só avisa (não derruba o banco)
  if(BANCO.semConfig && !tudo) return 0;
  try{ const l = pronta || (tudo ? await sb('/rest/v1/configuracoes?select=chave,valor,alterado') : await baixarNovidades('configuracoes', 'chave,valor,alterado', 'chave'));
    if(tudo) guardarCursor('configuracoes', 'chave', l);
    let mudou = 0;
    for(const c of l){
      if(c.chave === 'responsaveis' && Array.isArray(c.valor?.lista)){ RESPONSAVEIS = c.valor; idbGravar('responsaveis', RESPONSAVEIS); mudou++; }
      if(c.chave === 'adm' && c.valor && typeof c.valor === 'object'){ BANCO.temAdm = true; ADM_EMAILS = c.valor; idbGravar('adm', c.valor); mudou++; }
      if(c.chave === 'plus' && Array.isArray(c.valor?.lista)){ BANCO.temPlus = true; await usarPlus(c.valor); mudou++; }
      if(c.chave === 'fornecedores' && Array.isArray(c.valor?.manuais)){ UNIOES = c.valor; gravarSalvo(UNIOES, CHAVES.fornecedores); CAT_SUJO = true; mudou++; } }
    BANCO.semConfig = false; return mudou; }
  catch(e){ if(tabelaFaltando(e)){ BANCO.semConfig = true; return 0; } throw e; }
}
// Arquivo de produtos que veio do banco
function usarProdutosDoBanco(p){ if(!p?.resumo?.length) return; indexarProdutos(p.nome || 'arquivo de produtos', p.resumo); PRODUTOS.colunas = p.colunas || '';
  idbGravar('produtos', { nome: PRODUTOS.nome, resumo: p.resumo, colunas: PRODUTOS.colunas }); }

// ----- Erros -----
function explicarErroBanco(e){ // traduz os erros para o que a pessoa pode fazer
  const m = String(e?.message || e || ''), c = String(e?.codigo || ''), st = e?.status;
  if(c === 'rede') return 'Sem conexão com o banco (Supabase). Confira a internet. Se a rede da empresa bloquear o endereço supabase.co, peça à TI para liberar. Se o painel ficou uma semana sem uso, o projeto pode ter sido pausado: reative em supabase.com.';
  if(c === 'invalid_credentials' || /invalid login|invalid credentials|invalid_grant/i.test(m)) return 'E-mail ou senha incorretos.';
  if(/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado. No Supabase, em Authentication > Users, confirme o usuário (ou crie de novo marcando Auto Confirm User).';
  if(c === 'sem_sessao' || c === 'sessao_expirada' || (st === 401 && /jwt|token/i.test(m))) return 'Seu acesso expirou. Entre de novo.';
  if(c === '42P01' || c === 'PGRST205' || /does not exist|could not find the table/i.test(m)) return 'As tabelas do banco ainda não foram criadas. Rode o arquivo supabase/schema.sql no SQL Editor do Supabase.';
  if(c === '42501' || st === 403) return 'Sem permissão no banco. Rode o arquivo supabase/schema.sql (ele cria as regras de acesso) e confira se você entrou com um usuário do time.';
  if(st >= 500) return 'O Supabase não respondeu agora (o projeto pode estar pausado por falta de uso: reative em supabase.com). Tente de novo em instantes.';
  return 'Não foi possível usar o banco: ' + m + (st ? ' (' + st + ')' : '') + '.';
}
function falhaBanco(e, manter){ // manter: erro ao gravar ou buscar com o banco já aberto (o painel segue e tenta de novo)
  console.error('Banco de dados:', e);
  const sair = ['sem_sessao', 'sessao_expirada'].includes(e?.codigo) || (e?.status === 401 && e?.codigo !== 'rede');
  if(sair){ guardarSessao(null); clearInterval(BANCO.timer); BANCO.ok = false; }
  else if(!manter) BANCO.ok = false;
  BANCO.erro = explicarErroBanco(e) + (BANCO.ok && (PENDENTES.size || REGRAS_PENDENTES.size) ? ' As alterações ficam guardadas aqui e são enviadas quando a conexão voltar.' : '');
  if(BANCO.ok) desenharBanco(); else redesenhar();
}

// ----- Backup -----
function exportarBackup(){ // baixa tudo num arquivo .json (mesmo formato do antigo banco do OneDrive)
  const j = { versao: 2, atualizado: new Date().toISOString(), registros: [...HIST.values()].map(paraJson), regras: REGRAS };
  baixar(new Blob([JSON.stringify(j, null, 1)], { type: 'application/json' }), 'backup-senhas-' + new Date().toISOString().slice(0, 10) + '.json');
}
async function importarBackup(f){ // traz um historico-senhas.json (OneDrive) ou um backup para o banco
  try{
    const j = JSON.parse(await f.text()); if(!Array.isArray(j.registros)) throw new Error('o arquivo não é um banco deste painel');
    const regs = j.registros.map(deJson), n = juntarDoArquivo(regs);
    for(const r of regs) PENDENTES.add(r.id);
    if(juntarRegras(j.regras)) CACHE_FORN.clear();
    for(const r of Array.isArray(j.regras) ? j.regras : []) REGRAS_PENDENTES.add(norm(r.forn));
    CAT_SUJO = true; $('aviso').textContent = `Importado ${f.name}: ${regs.length} senhas no arquivo, ${n} novas ou mais recentes que as do banco.`;
    redesenhar(); await enviarPendentes();
  } catch(e){ BANCO.erro = 'Não foi possível importar ' + f.name + ': ' + (e?.message || e) + '.'; desenharBanco(); }
}

/* =====================================================================
   14. DESENHO DA TELA: GERAL
   redesenhar() refaz tudo; as outras desenham o indicador do banco e os filtros do topo.
   ===================================================================== */
function redesenhar(manterBase = false){ // refaz a tela inteira (e as categorias, se algo mudou); manterBase: não mexe na tabela da Base
  if(CAT_SUJO) recalcularCategorias();
  novoCiclo(); desenharBanco(); desenharFiltros(); desenharPainel();
  if(!manterBase) desenharBase();
  desenharCategorias(); desenharResponsaveis(); desenharUnioes(); desenharProgramacao();
}
function redesenharSemAtrapalhar(){ // depois de receber novidades do banco: não mexe na tabela enquanto alguém digita ou escolhe algo nela
  CAT_SUJO = true; redesenhar($('corpo').contains(document.activeElement));
}
function desenharBanco(msg = BANCO.erro, forcar){ // indicador pequeno no topo; clicar abre o login ou os detalhes
  const el = $('banco');
  if(!forcar && el.querySelector('form')?.contains(document.activeElement) && el.dataset.msg === msg) return; // não apaga o que está sendo digitado
  el.dataset.msg = msg;
  const aberto = el.querySelector('details')?.open, btn = (id, t, cls = '') => `<button type="button" id="${id}" class="${cls}">${t}</button>`;
  let estado, rotulo, corpo;
  if(!bancoConfigurado()){ estado = 'off'; rotulo = 'Banco não configurado';
    corpo = '<p>Preencha <code>SUPABASE</code> (url e chave) no <code>CONFIG</code> do <code>script.js</code> para guardar o histórico e compartilhar com o time.</p>'; }
  else if(BANCO.ok){
    const n = HIST.size, ab = [...HIST.values()].filter(d => !d.encerrada).length, pend = PENDENTES.size + REGRAS_PENDENTES.size;
    estado = 'on'; rotulo = 'Banco conectado';
    corpo = `<p><b>${esc(BANCO.sessao?.email || '')}</b><br>${n} ${n === 1 ? 'senha' : 'senhas'} no histórico, ${ab} em aberto.`
      + `<br><span class="vazio">${pend ? pend + ' alteração(ões) aguardando envio' : BANCO.sincronizado ? 'Sincronizado às ' + BANCO.sincronizado.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</span></p>`
      + '<div class="pop-acoes">' + btn('bBackup', 'Exportar backup') + btn('bImportar', 'Importar arquivo…')
      + '<input type="file" id="arqImportar" accept=".json" class="hidden">' + btn('bSair', 'Sair', 'link') + '</div>';
  } else if(BANCO.conectando){ estado = 'espera'; rotulo = BANCO.copia ? 'Atualizando…' : 'Conectando…';
    corpo = BANCO.copia ? '<p>Mostrando a cópia guardada neste computador enquanto busca as novidades do banco…</p>' : '<p>Baixando o histórico do banco…</p>'; }
  else { estado = 'espera'; rotulo = 'Entrar no banco';
    corpo = '<p>Entre com o seu usuário para ver o histórico do time e gravar suas alterações.</p>'
      + `<form class="form-login" id="formLogin"><input type="email" id="loginEmail" placeholder="E-mail" autocomplete="username" required value="${esc(BANCO.ultimoEmail || CONFIG.SUPABASE.emailPadrao || '')}">`
      + '<input type="password" id="loginSenha" placeholder="Senha" autocomplete="current-password" required>'
      + '<button type="submit" class="primario">Entrar</button></form>'; }
  if(msg) estado = 'erro';
  el.innerHTML = `<details class="banco ${estado}"${aberto || msg ? ' open' : ''}><summary title="Banco de dados (histórico do time)"><span class="ponto"></span>${rotulo}</summary>`
    + `<div class="banco-pop">${corpo}${msg ? `<p class="erro">${esc(msg)}</p>` : ''}</div></details>`;
  const liga = (id, fn) => { const b = $(id); if(b) b.onclick = fn; };
  liga('bSair', sairBanco); liga('bBackup', exportarBackup); liga('bImportar', () => $('arqImportar').click());
  if($('arqImportar')) ligarArquivo(null, 'arqImportar', importarBackup);
  if($('formLogin')) $('formLogin').onsubmit = e => { e.preventDefault(); entrarBanco($('loginEmail').value.trim(), $('loginSenha').value); };
}

function desenharFiltros(){ // monta as listas de turno e categoria (mantém o que estava escolhido)
  const t = $('fTurno'), c = $('fCat'), vt = t.value, vc = c.value, opc = (v, txt) => `<option value="${esc(v)}">${esc(txt)}</option>`;
  if(!$('fCD').options.length){ // lista de CDs; volta ao CD que este computador usou da última vez
    $('fCD').innerHTML = opc('', 'Todos os CDs') + CONFIG.CDS.map(x => opc(x.codigo, x.codigo + ' ' + x.nome)).join('');
    const salvo = lerTexto(CHAVES.cd);
    $('fCD').value = CONFIG.CDS.some(x => x.codigo === salvo) ? salvo : ''; }
  if(!t.options.length) t.innerHTML = opc('', 'Todos os turnos') + CONFIG.TURNOS.map((x, i) => opc(i, x.nome)).join('');
  const cats = listaCategorias(), lista = Object.values(cats).flat(), grupos = Object.keys(cats);
  const outras = [...new Set(todas().map(d => d.categoria))].filter(x => x !== SEM_CATEGORIA && !lista.includes(x) && !grupos.includes(x)).sort();
  c.innerHTML = opc('', 'Todas as categorias') + opc(SEM_CATEGORIA, 'Sem categoria')
    + Object.entries(cats).map(([g, l]) => `<optgroup label="${esc(g)}">${l.length > 1 ? opc('grupo:' + g, 'Todo o grupo ' + g) : ''}${l.map(x => opc(x, x)).join('')}</optgroup>`).join('')
    + (outras.length ? `<optgroup label="Outras">${outras.map(x => opc(x, x)).join('')}</optgroup>` : '');
  t.value = vt; c.value = [...c.options].some(o => o.value === vc) ? vc : '';
  $('listaFiltroForn').innerHTML = [...new Set(todas().map(nomeForn))].sort().map(f => `<option value="${esc(f)}">`).join('');
  lerFiltros();
  desenharFiltrosAtivos();
  $('fVisao').innerHTML = !BANCO.ok ? '' : '<span class="visao" role="group" aria-label="O que mostrar">'
    + [['base', 'Base carregada'], ['hist', 'Histórico completo']].map(([v, txt]) => `<button type="button" data-visao="${v}" class="${VISAO === v ? 'on' : ''}">${txt}</button>`).join('') + '</span>';
}

const textoOpcao = id => { const s = $(id); return s.options[s.selectedIndex]?.text || ''; }; // texto da opção escolhida numa lista
function desenharFiltrosAtivos(){ // etiquetas com cada filtro aplicado (× tira) e destaque nos campos em uso
  const f = FILTRO, e = [];
  if(f.cd) e.push(['fCD', 'CD ' + nomeDoCD(f.cd)]);
  if(f.periodo !== 'tudo') e.push(['fPeriodo', f.periodo === 'custom' ? 'Período: ' + ($('fDe').value ? dataBR(f.de) : '…') + ' a ' + ($('fAte').value ? dataBR(diaSoma(f.ate, -1)) : '…') : 'Período: ' + textoOpcao('fPeriodo')]);
  if(f.turno !== '') e.push(['fTurno', textoOpcao('fTurno')]);
  if(f.cat) e.push(['fCat', 'Categoria: ' + textoOpcao('fCat')]);
  if(f.sit) e.push(['fSit', 'Situação: ' + textoOpcao('fSit')]);
  if(f.tipo) e.push(['fTipo', 'Tipo: ' + textoOpcao('fTipo')]);
  if(f.forn) e.push(['fForn', 'Fornecedor: ' + $('fForn').value]);
  const ativos = new Set(e.map(x => x[0]));
  for(const id of ['fCD', 'fPeriodo', 'fTurno', 'fCat', 'fSit', 'fTipo', 'fForn']) $(id).closest('.campo').classList.toggle('ativo', ativos.has(id));
  $('fDatas').classList.toggle('ativo', ativos.has('fPeriodo'));
  const semCD = e.filter(x => x[0] !== 'fCD').length;
  $('filtrosAtivos').innerHTML = !e.length ? '<span class="fa-rot">Sem filtros: mostrando tudo</span>'
    : '<span class="fa-rot">Filtros ativos:</span>' + e.map(([id, t]) => `<button type="button" class="chip-filtro" data-limpar="${id}" title="Tirar este filtro">${esc(t)} <span aria-hidden="true">×</span></button>`).join('')
      + (semCD ? '<button type="button" class="link" data-limpar="todos" title="Tira todos os filtros, menos o CD">Limpar filtros</button>' : '');
}
function desenharMetrica(){ document.querySelectorAll('#fMetrica button').forEach(b => { const on = b.dataset.metrica === METRICA; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); } // botões "Corrido / Útil"

/* =====================================================================
   15. ABA PAINEL
   Indicadores, fornecedores e tempo de resolução, gráfico quantidade × tempo, evolução,
   dias da semana, horário de abertura e categorias mais demoradas.
   ===================================================================== */
function linha(rotulo, valor, max, texto, cls, extra){ // uma barra de ranking
  return `<div class="row"><div class="top"><span title="${esc(rotulo)}">${esc(rotulo)}</span><b>${texto}</b></div>
    <div class="tr"><div class="fl ${cls}" style="width:${max ? valor / max * 100 : 0}%"></div></div>${extra || ''}</div>`;
}
function desenharPainel(){ // aba Painel inteira
  const dv = visiveis(), abertas = dv.filter(d => !d.encerrada).length, resolv = dv.filter(d => d.status === 'resolvida').length;
  const fora = dv.filter(d => FORA_DO_PRAZO.has(prazoC(d).nivel)).length, rec = dv.filter(recusada).length, conferir = dv.filter(SITUACOES.conferir).length;
  const temCat = dv.some(d => d.categoria !== SEM_CATEGORIA);
  $('estadoVazio').classList.toggle('hidden', todas().length > 0);
  $('avisoCat').innerHTML = !dv.length ? '' : !temCat ? 'Nenhuma NF tem categoria ainda. Carregue o arquivo de PLUs na aba Categorias ou escolha a categoria na Base detalhada.'
    : conferir ? `<span class="nota-conferir">⚠ ${conferir} ${conferir === 1 ? 'NF com categoria' : 'NFs com categoria'} a conferir (sugestão de confiança baixa) · <button type="button" class="link" data-sit="conferir">ver</button></span>` : '';
  $('avisoCat').classList.toggle('discreto', !!temCat && !!conferir);
  // Indicadores: os que filtram ficam marcados enquanto o filtro deles estiver valendo (clicar de novo tira o filtro)
  const kpis = [
    // resolvidas / total com divergência num quadro só (clicar mostra as resolvidas)
    { v: `${resolv}<i class="kpi-total">/${dv.length}</i>`, t: 'NFs com divergência', cor: 'pri', sit: 'resolvida', sub: `${resolv} resolvidas de ${dv.length} · ${abertas} em aberto · ${rec} recusadas` },
    { v: dv.filter(d => d.tipo === 'com').length, t: 'comerciais', cor: 'com', tipo: 'com' },
    { v: dv.filter(d => d.tipo === 'tri').length, t: 'tributárias', cor: 'tri', tipo: 'tri' },
    { v: abertas, t: 'em aberto', cor: 'mu', sit: 'abertas' },
    { v: fora, t: 'fora do prazo', cor: 'abx', sit: 'fora', cls: fora ? 'alerta' : '' },
    { v: rec, t: 'recusadas', cor: 'abx', sit: 'recusa' },
    { v: dv.filter(d => d.tipo === 'nd').length, t: 'tipo não informado', cor: 'mu', so: dv.some(d => d.tipo === 'nd') }];
  $('kpis').innerHTML = kpis.filter(k => k.so !== false).map(k => { // indicador com sit (situação) ou tipo é um botão que filtra
    const clica = k.sit || k.tipo, sel = k.sit ? FILTRO.sit === k.sit : k.tipo ? FILTRO.tipo === k.tipo : false;
    const ini = clica ? `<button type="button" ${k.sit ? `data-sit="${k.sit}"` : `data-tipo-kpi="${k.tipo}"`} aria-pressed="${sel}" title="${sel ? 'Filtro aplicado: clique para tirar' : 'Clique para ver estas NFs na Base detalhada'}"` : '<div';
    return `${ini} class="kpi ${k.cls || ''}${sel ? ' sel' : ''}" style="--cor:var(--${k.cor})"><span>${k.t}</span><b>${k.v}</b>${k.sub ? `<small>${esc(k.sub)}</small>` : ''}${sel ? '<em class="kpi-filtro">✓ filtrando</em>' : ''}</${clica ? 'button' : 'div'}>`; }).join('');

  desenharTopFornecedores(dv, temCat);
  desenharDispersao(dv); desenharFornecedorDetalhe(dv);
  for(const [id, t] of [['pCom','com'],['pTri','tri']]){
    const c = topCategoriasPorTempo(t), mx = c[0]?.valor || 0;
    $(id).innerHTML = (c.length ? c.map(x => linha(x.nome, x.valor, mx, hh(x.valor), t,
      `<div class="vazio" style="font-size:12px">média de ${x.n} ${x.n === 1 ? 'chamado resolvido' : 'chamados resolvidos'}</div>`)).join('')
      : '<p class="vazio">Nenhum chamado resolvido deste tipo com horário de início neste filtro.</p>')
      + (c.semInicio ? `<p class="vazio nota-mini">${c.semInicio} ${c.semInicio === 1 ? 'chamado resolvido sem horário de início ficou' : 'chamados resolvidos sem horário de início ficaram'} fora da média.</p>` : '');
  }
  $('rotMetricaCat').textContent = NOME_METRICA[METRICA];
  desenharTendencia(dv); desenharDiasSemana(dv); desenharAbertura(dv);
}

// ----- Fornecedores e tempo de resolução -----
function topFornecedores(tipo, ordem){ // fornecedores: quantidade de divergências e tempo médio de resolução
  const base = tipo === 'todos' ? visiveis() : visiveis().filter(d => d.tipo === tipo);
  const l = [...agrupar(base, nomeForn)].map(([nome, l]) => ({ nome, total: l.length, com: l.filter(x => x.tipo === 'com').length,
    tri: l.filter(x => x.tipo === 'tri').length, nd: l.filter(x => x.tipo === 'nd').length, rec: l.filter(recusada).length,
    rt: resumoTempo(l), cats: [...contar(l, x => x.categoria)].sort((a,b) => b[1] - a[1]).slice(0, 4) }));
  return (ordem === 'tempo' ? l.filter(x => x.rt.n).sort((a, b) => b.rt.corrido - a.rt.corrido || b.total - a.total) : l.sort((a,b) => b.total - a.total)).slice(0, CONFIG.TOP_N);
}
const tempoTxt = (r, curto) => r.n ? `${hh(r.corrido)} corrido · ${r.util != null ? hh(r.util) : '–'} útil` + (curto ? '' : ` <small>(${r.n} ${r.n === 1 ? 'resolvido' : 'resolvidos'})</small>`) : '–'; // "02:30 corrido · 01:10 útil (3 resolvidos)"
function desenharTopFornecedores(dv, temCat){ // "Fornecedores e tempo de resolução": resumo do tempo por chamado + ranking dos fornecedores
  // Filtros do quadro: são os mesmos do topo da página (mudar aqui muda lá, e vice-versa)
  const fs = $('tfForn'), fc = $('tfCat'), nomes = [...new Set(todas().filter(passaFiltroSemFornecedor).map(nomeForn))].sort();
  fs.innerHTML = '<option value="">Todos os fornecedores</option>' + nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  const atual = nomes.find(n => norm(n) === FILTRO.forn); if(FILTRO.forn && !atual) fs.insertAdjacentHTML('beforeend', `<option value="${esc($('fForn').value)}">${esc($('fForn').value)} (texto)</option>`);
  fs.value = FILTRO.forn ? (atual || $('fForn').value) : ''; fc.innerHTML = $('fCat').innerHTML; fc.value = $('fCat').value;
  fs.closest('.campo').classList.toggle('ativo', !!FILTRO.forn); fc.closest('.campo').classList.toggle('ativo', !!FILTRO.cat);
  // Resumo do tempo por chamado (todos os fornecedores do filtro)
  const r = resumoTempo(dv);
  $('tfResumo').innerHTML = !r.n ? `<p class="vazio">Nenhum chamado resolvido com horário de início neste filtro${r.semInicio ? ` (${r.semInicio} sem horário de início)` : ''}.</p>`
    : `<div class="tf-card principal"><span>Tempo médio por chamado</span><b>${hh(r.corrido)}</b><small>tempo corrido (da abertura à resolução)</small></div>`
    + `<div class="tf-card"><span>Tempo útil por chamado</span><b>${r.util != null ? hh(r.util) : '–'}</b><small>só dentro do expediente (08h–18h, seg. a sex.)</small></div>`
    + `<div class="tf-card"><span>Menor / maior</span><b>${hh(r.min)} <i>/</i> ${hh(r.max)}</b><small>tempo corrido de um chamado</small></div>`
    + `<div class="tf-card"><span>Chamados na conta</span><b>${r.n}</b><small>resolvidos${r.semInicio ? ` · ${r.semInicio} sem horário de início, fora` : ''}</small></div>`;
  // Ranking dos fornecedores
  const tipo = $('filtroTipo').value, ordem = $('fornOrdem').value, f = topFornecedores(tipo, ordem);
  const maxF = Math.max(0, ...f.map(x => x.total)), maxT = Math.max(0, ...f.map(x => x.rt.corrido || 0));
  $('pForn').innerHTML = f.length ? f.map(x => {
    const chips = !temCat ? '' : '<div class="chips">' + x.cats.map(([c,n]) => `<span class="chip">${esc(c)} (${n})</span>`).join('') + '</div>';
    const barra = ordem === 'tempo' ? `<div class="tr"><div class="fl tempo" style="width:${x.rt.corrido / maxT * 100}%"></div></div>`
      : tipo === 'todos' ? `<div class="tr" style="display:flex;width:${x.total / maxF * 100}%">` + [['com', x.com], ['tri', x.tri], ['nd', x.nd]]
          .filter(([, n]) => n).map(([c, n]) => `<div class="fl ${c}" style="width:${n / x.total * 100}%;border-radius:0"></div>`).join('') + '</div>'
      : `<div class="tr"><div class="fl ${tipo}" style="width:${x.total / maxF * 100}%"></div></div>`;
    const partes = '<span class="por-tipo">' + (tipo !== 'todos' ? [] : [['com', x.com, 'com.'], ['tri', x.tri, 'trib.'], ['nd', x.nd, 'sem tipo']]).concat([['rec', x.rec, x.rec === 1 ? 'recusa' : 'recusas']])
      .filter(([, n]) => n).map(([c, n, t]) => `<i class="${c}">${n} ${t}</i>`).join('') + '</span>';
    const tempo = `<div class="t-linha${x.rt.n ? '' : ' vazio'}" title="${x.rt.n ? `Menor ${hh(x.rt.min)} · maior ${hh(x.rt.max)}` : 'Nenhum chamado resolvido com horário de início'}">⏱ Por chamado: ${x.rt.n ? tempoTxt(x.rt) : 'sem chamado resolvido com horário'}</div>`;
    return `<div class="row forn-row${norm(x.nome) === FILTRO.forn ? ' sel' : ''}"><div class="top"><button type="button" class="link nome-forn" data-forn="${esc(x.nome)}" title="Ver só este fornecedor">${esc(x.nome)}</button>`
      + `<span class="dir">${partes}<b title="Divergências">${x.total}</b></span></div>${barra}${tempo}${chips}</div>`;
  }).join('') : '<p class="vazio">' + (ordem === 'tempo' ? 'Nenhum fornecedor com chamado resolvido e horário de início neste filtro.' : 'Sem dados para este filtro.') + '</p>';
  const datas = dv.map(d => d.agenda).filter(Boolean).sort((a, b) => a - b);
  const escopo = (VISAO === 'hist' && BANCO.ok ? '<b>Histórico completo</b>' : '<b>Base carregada</b>') + (FILTRO.cd ? ' · CD ' + esc(nomeDoCD(FILTRO.cd)) : ' · todos os CDs') + (filtroAtivo() ? ' (com filtros)' : '') + `: ${dv.length} ${dv.length === 1 ? 'senha' : 'senhas'}`
    + (datas.length ? (dataBR(datas[0]) === dataBR(datas.at(-1)) ? ' de ' + dataBR(datas[0]) : ` de ${dataBR(datas[0])} a ${dataBR(datas.at(-1))}`) : '') + '.';
  $('pForn').insertAdjacentHTML('afterbegin', `<p class="vazio legenda">${escopo} O número à direita é a quantidade de divergências; "por chamado" é o tempo médio de cada chamado resolvido (corrido e útil). Clique no nome para ver só o fornecedor.</p>`);
}
function desenharFornecedorDetalhe(dv){ // com um fornecedor filtrado: desempenho dele por categoria
  const ativo = !!FILTRO.forn; $('painelFornDet').classList.toggle('hidden', !ativo); if(!ativo) return;
  const nomes = [...new Set(dv.map(nomeForn))], m = mediaTempo(dv), por = agrupar(dv, d => d.categoria);
  $('tituloFornDet').textContent = 'Desempenho: ' + (nomes.length === 1 ? nomes[0] : $('fForn').value + ' (' + nomes.length + ' fornecedores)');
  const grafias = nomes.length === 1 ? variantesForn(nomes[0]) : [];
  $('tituloFornDet').title = grafias.length > 1 ? 'Nomes unificados: ' + grafias.join(' · ') : '';
  $('pFornDet').innerHTML = `<div class="mini-kpis"><span><b>${dv.length}</b> divergências</span><span><b>${dv.filter(d => d.tipo === 'com').length}</b> comerciais</span><span><b>${dv.filter(d => d.tipo === 'tri').length}</b> tributárias</span>`
    + `<span><b>${dv.filter(recusada).length}</b> recusadas</span><span><b>${m.media != null ? hh(m.media) : '–'}</b> ${NOME_METRICA[METRICA]} médio (${m.n})</span></div>`
    + `<table class="tab-simples"><thead><tr><th>Categoria</th><th>NFs</th><th>Recusas</th><th>Tempo médio</th></tr></thead><tbody>`
    + [...por].sort((a, b) => b[1].length - a[1].length).map(([c, l]) => { const t = mediaTempo(l);
      return `<tr><td>${esc(c)}</td><td>${l.length}</td><td>${l.filter(recusada).length}</td><td>${t.media != null ? hh(t.media) + ` <small class="vazio">(${t.n})</small>` : '<span class="vazio">–</span>'}</td></tr>`; }).join('') + '</tbody></table>'
    + '<p class="vazio legenda-mini">Use o Período e a Categoria do topo para comparar o desempenho em outros intervalos. A Evolução abaixo também mostra só este fornecedor.</p>';
}

// ----- Gráfico quantidade × tempo -----
function passoHoras(max){ for(const s of [.25, .5, 1, 2, 3, 4, 6, 8, 12, 24, 48, 72, 168]) if(max / s <= 5) return s; return Math.ceil(max / 5 / 168) * 168; }
const CLASSES_DISP = { crit: ['Muitas e demoradas', 'abx'], lento: ['Poucas e demoradas', 'tri'], muitas: ['Muitas e rápidas', 'com'], ok: ['Poucas e rápidas', 'mu'] };
function desenharDispersao(dv){ // fornecedores: quantidade de divergências (x) × tempo médio por chamado (y), com legenda e lista dos que precisam de atenção
  const todosPts = [...agrupar(dv, nomeForn)].map(([nome, l]) => ({ nome, total: l.length, t: mediaTempo(l) })).filter(p => p.t.media != null);
  const min = CONFIG.DISPERSAO_MIN_DIV, pts = todosPts.filter(p => p.total >= min || norm(p.nome) === FILTRO.forn).sort((a, b) => b.total - a.total).slice(0, 30), ocultos = todosPts.length - pts.length;
  if(pts.length < 2){ $('pDisp').innerHTML = `<p class="vazio">É preciso de pelo menos 2 fornecedores com ${min} ou mais divergências e chamados resolvidos (com horário de início) neste filtro.</p>`; return; }
  const W = 720, H = 330, L = 58, R = 20, T = 18, B = 46;
  const mx = Math.max(...pts.map(p => p.total)) * 1.06; // eixo da quantidade em raiz quadrada: espalha os fornecedores com poucas divergências
  const sy = passoHoras(Math.max(...pts.map(p => p.t.media))), my = Math.ceil(Math.max(...pts.map(p => p.t.media)) / sy) * sy || sy;
  const X = v => L + Math.sqrt(v / mx) * (W - L - R), Y = v => H - B - v / my * (H - T - B);
  const medX = mediana(pts.map(p => p.total)), medY = mediana(pts.map(p => p.t.media));
  const classe = p => p.total >= medX && p.t.media >= medY ? 'crit' : p.t.media >= medY ? 'lento' : p.total >= medX ? 'muitas' : 'ok';
  let grade = '';
  for(const v of [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v <= mx)) grade += `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}" class="grade"/><text x="${X(v)}" y="${H - B + 16}" class="eixo" text-anchor="middle">${Math.round(v)}</text>`;
  for(let v = 0; v <= my + 1e-9; v += sy) grade += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grade"/><text x="${L - 8}" y="${Y(v) + 4}" class="eixo" text-anchor="end">${hh(v)}</text>`;
  // pontos no mesmo lugar ficam lado a lado (senão um esconde o outro)
  const ocup = new Map();
  for(const p of pts){ const k = Math.round(X(p.total) / 6) + ',' + Math.round(Y(p.t.media) / 6), i = ocup.get(k) || 0; ocup.set(k, i + 1);
    p.cx = X(p.total) + (i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 7 : 0); p.cy = Y(p.t.media); p.cl = classe(p); }
  // nomes só dos mais críticos, sem sair do gráfico e sem encavalar
  const atencao = pts.filter(p => p.cl === 'crit').sort((a, b) => b.total / mx + b.t.media / my - a.total / mx - a.t.media / my);
  const caixas = [], rotulos = atencao.slice(0, 4).map(p => { const nome = p.nome.length > 20 ? p.nome.slice(0, 19) + '…' : p.nome, w = nome.length * 6.3;
    const dir = p.cx + 10 + w < W - R, x = dir ? p.cx + 10 : p.cx - 10; let y = Math.max(T + 10, p.cy + 4);
    for(let tent = 0; tent < 6 && caixas.some(c => Math.abs(c.y - y) < 13 && (dir ? x : x - w) < c.x2 && (dir ? x + w : x) > c.x1); tent++) y += 13;
    caixas.push({ y, x1: dir ? x : x - w, x2: dir ? x + w : x });
    return `<text x="${x}" y="${y}" class="pt-nome" text-anchor="${dir ? 'start' : 'end'}">${esc(nome)}</text>`; }).join('');
  const conta = c => pts.filter(p => p.cl === c).length;
  // Nome de cada canto do gráfico (quem cai ali) e o valor das linhas do meio, escritos dentro do gráfico
  const cantos = [['lento', L + 8, T + 14, 'start'], ['crit', W - R - 8, T + 14, 'end'], ['ok', L + 8, H - B - 8, 'start'], ['muitas', W - R - 8, H - B - 8, 'end']]
    .map(([c, x, y, a]) => `<text x="${x}" y="${y}" class="quad-nome ${c}" text-anchor="${a}">${CLASSES_DISP[c][0].toUpperCase()}</text>`).join('');
  const meios = `<text x="${X(medX) + 4}" y="${H - B - 22}" class="med-rot">meio: ${nf(medX)} div.</text><text x="${L + 4}" y="${Y(medY) - 5}" class="med-rot">meio: ${hh(medY)}</text>`;
  $('pDisp').innerHTML = '<p class="disp-como"><b>Como ler:</b> cada bolinha é um fornecedor. Quanto <b>mais à direita</b>, mais divergências; quanto <b>mais alto</b>, mais tempo para resolver cada chamado. '
    + 'As linhas tracejadas dividem os fornecedores ao meio. O canto de <b>cima à direita</b> (fundo avermelhado) reúne os que mais precisam de atenção: eles estão listados ao lado. Clique numa bolinha para ver só aquele fornecedor.</p>'
    + '<div class="disp-legenda">' + Object.entries(CLASSES_DISP).map(([c, [t, cor]]) => `<span><i style="background:var(--${cor})"></i>${t} <b>${conta(c)}</b></span>`).join('') + '</div>'
    + '<div class="disp-grade"><svg viewBox="0 0 ' + W + ' ' + H + '" class="dispersao" role="img" aria-label="Fornecedores: quantidade de divergências e tempo médio por chamado">'
    + `<rect x="${X(medX)}" y="${T}" width="${Math.max(0, W - R - X(medX))}" height="${Math.max(0, Y(medY) - T)}" class="quad-crit"/>` + grade
    + `<line x1="${X(medX)}" x2="${X(medX)}" y1="${T}" y2="${H - B}" class="mediana"/><line x1="${L}" x2="${W - R}" y1="${Y(medY)}" y2="${Y(medY)}" class="mediana"/>`
    + `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="base"/><line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" class="base"/>`
    + `<text x="${(L + W - R) / 2}" y="${H - 8}" class="eixo-rot" text-anchor="middle">Quantidade de divergências →</text>`
    + `<text x="14" y="${(T + H - B) / 2}" class="eixo-rot" text-anchor="middle" transform="rotate(-90 14 ${(T + H - B) / 2})">Tempo médio por chamado →</text>`
    + cantos + meios
    + pts.map(p => { const sel = norm(p.nome) === FILTRO.forn; // um círculo por fornecedor (o filtrado fica maior)
      return `<circle cx="${p.cx}" cy="${p.cy}" r="${sel ? 8 : 5.5}" class="pt ${p.cl}${sel ? ' sel' : ''}" data-forn="${esc(p.nome)}" tabindex="0">`
        + `<title>${esc(p.nome)}: ${p.total} divergências · ${NOME_METRICA[METRICA]} médio por chamado ${hh(p.t.media)} (${p.t.n} resolvidos). Clique para ver só este fornecedor.</title></circle>`; }).join('')
    + rotulos + '</svg>'
    + '<aside class="disp-lista"><h3>Precisam de atenção</h3>' + (atencao.length ? atencao.slice(0, 6).map((p, i) => `<button type="button" class="disp-item" data-forn="${esc(p.nome)}" title="Ver só este fornecedor">`
      + `<span class="disp-n">${i + 1}</span><span class="disp-nome">${esc(p.nome)}</span><span class="disp-det">${p.total} div. · ${hh(p.t.media)} por chamado</span></button>`).join('')
      : '<p class="vazio">Nenhum fornecedor com muitas divergências e tempo alto ao mesmo tempo.</p>') + '</aside></div>'
    + `<p class="vazio legenda-mini">Mostrando ${pts.length} fornecedores com ${min} ou mais divergências` + (ocultos ? ` (${ocultos} com menos ficaram de fora)` : '')
    + `. Tempo: ${NOME_METRICA[METRICA]}. A escala da quantidade é comprimida para separar os fornecedores com poucas divergências. Passe o mouse numa bolinha para ver o nome e os números.</p>`;
}

// ----- Evolução e dias da semana -----
const DIAS_SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function tendencia(dv, modo){ // divergências por dia (ou por semana), separadas por tipo; modo: 'auto' | 'dia' | 'semana'
  const datas = dv.map(d => d.agenda).filter(Boolean); if(!datas.length) return null;
  const ini = diaSoma(new Date(Math.min(...datas)), 0), fim = diaSoma(new Date(Math.max(...datas)), 0), dias = Math.round((fim - ini) / 864e5) + 1;
  const semana = modo === 'semana' || (modo !== 'dia' && dias > 45), passo = semana ? 7 : 1, base = semana ? diaSoma(ini, -((ini.getDay() + 6) % 7)) : ini; // semanas começam na segunda
  const n = Math.floor(Math.round((fim - base) / 864e5) / passo) + 1, col = Array.from({ length: n }, (_, i) => ({ dia: diaSoma(base, i * passo), com: 0, tri: 0, nd: 0, rec: 0 }));
  for(const d of dv) if(d.agenda){ const i = Math.floor(Math.round((diaSoma(d.agenda, 0) - base) / 864e5) / passo); col[i][d.tipo]++; if(recusada(d)) col[i].rec++; }
  const ult = dv.filter(d => d.agenda && d.agenda >= diaSoma(fim, -6)).length, ant = dv.filter(d => d.agenda && d.agenda >= diaSoma(fim, -13) && d.agenda < diaSoma(fim, -6)).length;
  return { col, semana, ult, ant, fim };
}
function desenharTendencia(dv){ // gráfico de colunas: divergências por dia (com o dia da semana) ou por semana
  const t = tendencia(dv, $('tendAgrupar').value);
  if(!t){ $('pTend').innerHTML = '<p class="vazio">Sem datas de agenda para montar o gráfico.</p>'; $('resumoTend').textContent = ''; return; }
  const mx = Math.max(1, ...t.col.map(c => c.com + c.tri + c.nd)), passoRot = Math.ceil(t.col.length / (t.semana ? 12 : 16));
  const dif = t.ant ? Math.round((t.ult - t.ant) / t.ant * 100) : null;
  $('resumoTend').innerHTML = `Últimos 7 dias (até ${dataBR(t.fim)}): <b>${t.ult}</b> · 7 dias anteriores: <b>${t.ant}</b>`
    + (dif == null ? '' : ` <span class="var ${dif > 0 ? 'sobe' : dif < 0 ? 'desce' : ''}">${dif > 0 ? '▲ +' : dif < 0 ? '▼ ' : ''}${dif}%</span>`);
  $('pTend').innerHTML = `<div class="colunas" style="--n:${t.col.length}">` + t.col.map((c, i) => { const tot = c.com + c.tri + c.nd, w = c.dia.getDay(), fds = !t.semana && (w === 0 || w === 6);
    const rot = t.semana ? 'Semana de ' + dataBR(c.dia) : dataBR(c.dia) + ' — ' + DIAS_SEMANA[w], dica = `${rot}: ${tot} (${c.com} com., ${c.tri} trib.${c.nd ? ', ' + c.nd + ' sem tipo' : ''}${c.rec ? ', ' + c.rec + ' recusadas' : ''})`;
    const mostra = !(i % passoRot), dd = c.dia.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return `<div class="coluna${fds ? ' fds' : ''}" title="${esc(dica)}">${tot ? `<b>${tot}</b>` : ''}<div class="pilha" style="height:${tot / mx * 78}%">`
      + [['tri', c.tri], ['nd', c.nd], ['com', c.com]].filter(([, n]) => n).map(([k, n]) => `<i class="${k}" style="flex:${n}"></i>`).join('')
      + `</div><span class="rot">${mostra ? dd + (t.semana ? '' : `<br><em>${DIAS_CURTOS[w]}</em>`) : ''}</span></div>`; }).join('') + '</div>'
    + `<p class="vazio legenda-mini">${t.semana ? 'Por semana (de segunda a domingo)' : 'Por dia, com o dia da semana (sábados e domingos em destaque)'}, pela DATA/HORA AGENDA. Azul: comerciais. Âmbar: tributárias. Passe o mouse para ver a data completa.</p>`;
}
function desenharDiasSemana(dv){ // comparação entre os dias da semana: total e média por dia
  const datas = dv.map(d => d.agenda).filter(Boolean);
  if(!datas.length){ $('pDias').innerHTML = '<p class="vazio">Sem datas de agenda.</p>'; return; }
  const ini = diaSoma(new Date(Math.min(...datas)), 0), fim = diaSoma(new Date(Math.max(...datas)), 0), ocorr = Array(7).fill(0), tot = Array.from({ length: 7 }, () => ({ com: 0, tri: 0, nd: 0 }));
  for(let d = ini; d <= fim; d = diaSoma(d, 1)) ocorr[d.getDay()]++; // quantas segundas, terças... existem no período
  for(const d of dv) if(d.agenda) tot[d.agenda.getDay()][d.tipo]++;
  const ordem = [1, 2, 3, 4, 5, 6, 0], med = w => ocorr[w] ? (tot[w].com + tot[w].tri + tot[w].nd) / ocorr[w] : 0, mx = Math.max(...ordem.map(med)) || 1, maior = ordem.reduce((a, w) => med(w) > med(a) ? w : a, 1);
  $('pDias').innerHTML = ordem.map(w => { const t = tot[w], n = t.com + t.tri + t.nd, m = med(w);
    return `<div class="row dia-row${w === maior && n ? ' maior' : ''}"><div class="top"><span>${DIAS_SEMANA[w]}</span><b>${Math.round(m)} <small>por dia, em média · ${n} no total (${ocorr[w]} ${ocorr[w] === 1 ? 'dia' : 'dias'})</small></b></div>`
      + `<div class="tr" style="display:flex;width:${m / mx * 100}%">` + [['com', t.com], ['tri', t.tri], ['nd', t.nd]].filter(([, x]) => x).map(([k, x]) => `<div class="fl ${k}" style="width:${x / n * 100}%;border-radius:0"></div>`).join('') + '</div></div>'; }).join('')
    + '<p class="vazio legenda-mini">Média = divergências daquele dia da semana ÷ quantas vezes ele aparece no período. Assim um período com mais segundas não distorce a comparação. Para olhar dias específicos, use o Período do topo (Escolher datas…).</p>';
}

// ----- Horário de abertura -----
function desenharAbertura(dv){ // horário de abertura do chamado × tempo de resolução (corrido e útil)
  const eleg = dv.filter(d => d.status === 'resolvida' && inicioTempo(d) && horas(d) != null), abertos = dv.filter(d => inicioTempo(d)); // precisa do horário de início
  const ordemF = ['dentro', 'fim', 'fora', 'naoUtil'], por = Object.fromEntries(ordemF.map(f => [f, []]));
  for(const d of eleg) por[faixaAbertura(inicioTempo(d))].push(d);
  const media = (l, fn) => l.length ? l.reduce((a, d) => a + fn(d), 0) / l.length : null;
  const res = ordemF.map(f => ({ f, n: por[f].length, cor: media(por[f], horas), util: media(por[f], horasUteis) })), mx = Math.max(1e-9, ...res.map(r => r.cor || 0));
  const E = CONFIG.EXPEDIENTE, faixaTxt = { dentro: `${E.ini}h às ${E.pertoDoFim}h`, fim: `${E.pertoDoFim}h às ${E.fim}h`, fora: `${E.fim}h às ${E.ini}h`, naoUtil: 'sábado, domingo ou feriado' };
  $('pAbertura').innerHTML = !eleg.length ? '<p class="vazio">Nenhum chamado resolvido com horário de início neste filtro.</p>'
    : res.map(r => `<div class="row faixa-row f-${r.f}"><div class="top"><span><i class="bola f-${r.f}"></i>${FAIXAS[r.f]} <small class="vazio">(${faixaTxt[r.f]})</small></span><b>${r.n} ${r.n === 1 ? 'chamado' : 'chamados'}</b></div>`
      + (r.n ? `<div class="barra-dupla"><span class="rot-b">Corrido</span><div class="tr"><div class="fl corrido" style="width:${r.cor / mx * 100}%"></div></div><b>${hh(r.cor)}</b></div>`
        + `<div class="barra-dupla"><span class="rot-b">Útil</span><div class="tr"><div class="fl util" style="width:${r.util / mx * 100}%"></div></div><b>${hh(r.util)}</b></div>` : '') + '</div>').join('')
    + `<p class="vazio legenda-mini"><b>Tempo corrido</b>: da abertura à resolução. <b>Tempo útil</b>: só o que passou dentro do expediente (${E.ini}h às ${E.fim}h, de segunda a sexta, sem feriados). Uma grande diferença entre os dois indica que a demora vem do horário de abertura, e não do setor.</p>`;
  // Chamados abertos por hora do dia
  const porHora = Array(24).fill(0); for(const d of abertos) porHora[inicioTempo(d).getHours()]++;
  const mh = Math.max(1, ...porHora), corHora = h => h < E.ini || h >= E.fim ? 'fora' : h >= E.pertoDoFim ? 'fim' : 'dentro';
  $('pHoras').innerHTML = !abertos.length ? '' : '<div class="colunas horas" style="--n:24">'
    + porHora.map((n, h) => `<div class="coluna" title="${h}h: ${n} ${n === 1 ? 'chamado aberto' : 'chamados abertos'}">${n ? `<b>${n}</b>` : ''}`
      + `<div class="pilha f-${corHora(h)}" style="height:${n / mh * 78}%"></div><span class="rot">${h % 2 ? '' : h + 'h'}</span></div>`).join('') + '</div>'
    + '<p class="vazio legenda-mini">Chamados abertos em cada hora do dia (pelo início registrado). Verde: dentro do expediente. Âmbar: perto do fim. Vermelho: fora do expediente.</p>';
  // Categorias × faixa de abertura (tempo útil médio, com o corrido ao passar o mouse)
  const cats = [...agrupar(eleg, d => d.categoria)].sort((a, b) => b[1].length - a[1].length).slice(0, 12);
  $('pAberturaCat').innerHTML = !cats.length ? '' : `<table class="tab-simples"><thead><tr><th>Categoria</th>${ordemF.map(f => `<th><i class="bola f-${f}"></i>${FAIXAS[f]}${f === 'naoUtil' ? ' (qtd.)' : ''}</th>`).join('')}</tr></thead><tbody>`
    + cats.map(([c, l]) => `<tr><td>${esc(c)}</td>` + ordemF.map(f => { const x = l.filter(d => faixaAbertura(inicioTempo(d)) === f);
      if(f === 'naoUtil') return x.length ? `<td><b>${x.length}</b> <small class="vazio">${x.length === 1 ? 'chamado' : 'chamados'}</small></td>` : '<td class="vazio">–</td>'; // sem plantão conhecido: só a quantidade
      return x.length ? `<td title="Tempo corrido médio: ${hh(media(x, horas))}">${hh(media(x, horasUteis))} <small class="vazio">(${x.length})</small></td>` : '<td class="vazio">–</td>'; }).join('') + '</tr>').join('') + '</tbody></table>'
    + '<p class="vazio legenda-mini">Tempo útil médio por categoria e faixa de abertura (quantidade de chamados entre parênteses; passe o mouse para ver o tempo corrido). Em fim de semana e feriado aparece só a quantidade de chamados, porque não dá para saber quem estava de plantão.</p>';
}

function topCategoriasPorTempo(tipo){ // categorias com maior tempo MÉDIO de resolução: soma dos tempos ÷ quantidade de chamados resolvidos com início registrado
  const por = new Map(); let semInicio = 0;
  for(const d of visiveis()){ if(d.tipo !== tipo || d.status !== 'resolvida') continue;
    const t = tempoDe(d); if(t == null){ semInicio++; continue; }
    if(!por.has(d.categoria)) por.set(d.categoria, []); por.get(d.categoria).push(t); }
  const lista = [...por].map(([nome, v]) => { v.sort((a,b) => a - b);
      const media = v.reduce((a,b) => a + b, 0) / v.length, mediana = v.length % 2 ? v[(v.length-1)/2] : (v[v.length/2-1] + v[v.length/2]) / 2;
      return { nome, n: v.length, soma: v.reduce((a,b) => a + b, 0), valor: CONFIG.METRICA_TEMPO === 'mediana' ? mediana : media }; })
    .sort((a,b) => b.valor - a.valor).slice(0, CONFIG.TOP_N);
  lista.semInicio = semInicio; return lista;
}
// ----- Escolher os gráficos do Painel -----
// Cada gráfico é achado pelo id de um elemento dentro do quadro dele. O que fica escondido é lembrado neste computador.
const CHAVE_GRAFICOS = 'painel-senhas-graficos';
const GRAFICOS = [ // [chave, nome na lista, id dentro do quadro]
  ['forn', 'Fornecedores e tempo de resolução', 'pForn'],
  ['disp', 'Fornecedores: quantidade × tempo médio', 'pDisp'],
  ['tend', 'Evolução das divergências', 'pTend'],
  ['dias', 'Divergências por dia da semana', 'pDias'],
  ['abertura', 'Horário de abertura × tempo de resolução', 'pAbertura'],
  ['horas', 'Horário de abertura dos chamados', 'pHoras'],
  ['catcom', 'Tempo por categoria: comerciais', 'pCom'],
  ['cattri', 'Tempo por categoria: tributárias', 'pTri']
];
let GRAF_OCULTOS = new Set((lerSalvo(CHAVE_GRAFICOS).ocultos || []).filter(k => GRAFICOS.some(g => g[0] === k))); // só gráficos que ainda existem
function aplicarGraficos(){ // esconde os quadros desmarcados e atualiza o botão "Gráficos (7 de 9)"
  for(const [k, , id] of GRAFICOS) $(id)?.closest('.painel')?.classList.toggle('oculto', GRAF_OCULTOS.has(k));
  const nota = $('pCom')?.closest('.grid')?.nextElementSibling; // explicação do tempo médio por categoria
  if(nota?.classList.contains('nota-mini')) nota.classList.toggle('oculto', GRAF_OCULTOS.has('catcom') && GRAF_OCULTOS.has('cattri'));
  $('resumoGraficos').textContent = `Gráficos (${GRAFICOS.length - GRAF_OCULTOS.size} de ${GRAFICOS.length})`;
}
function desenharEscolhaGraficos(){ // lista com uma caixa de marcar por gráfico
  $('listaGraficos').innerHTML = GRAFICOS.map(([k, nome]) => `<label><input type="checkbox" data-grafico="${k}"${GRAF_OCULTOS.has(k) ? '' : ' checked'}> ${esc(nome)}</label>`).join('')
    + '<div class="graf-acoes"><button type="button" class="link" data-graficos="todos">Mostrar todos</button><button type="button" class="link" data-graficos="nenhum">Esconder todos</button></div>';
}
function salvarGraficos(){ gravarSalvo({ ocultos: [...GRAF_OCULTOS] }, CHAVE_GRAFICOS); aplicarGraficos(); }
$('listaGraficos').onchange = e => { const k = e.target.dataset?.grafico; if(!k) return;
  if(e.target.checked) GRAF_OCULTOS.delete(k); else GRAF_OCULTOS.add(k); salvarGraficos(); };
$('listaGraficos').onclick = e => { const v = e.target.dataset?.graficos; if(!v) return;
  GRAF_OCULTOS = new Set(v === 'todos' ? [] : GRAFICOS.map(g => g[0])); desenharEscolhaGraficos(); salvarGraficos(); };
document.addEventListener('click', e => { const g = document.querySelector('.escolher-graficos[open]'); if(g && !g.contains(e.target)) g.open = false; }); // fecha ao clicar fora
desenharEscolhaGraficos(); aplicarGraficos();

/* =====================================================================
   16. ABA BASE DETALHADA
   Tabela das NFs (mais urgentes primeiro), com as listas de status, tipo e categoria,
   e o botão "Voltar" dos atalhos do Painel.
   ===================================================================== */
function seletorStatus(d){ // lista de status de uma NF na Base detalhada
  const ops = d.deArquivo && !FINAIS.has(d.statusManual) ? ['resolvida', 'recusa_total', 'recusa_parcial'] : Object.keys(STATUS); // encerrada pela planilha: só muda entre os desfechos
  if(!ops.includes(d.status)) ops.unshift(d.status);
  const tit = (d.status === 'prioridade' && d.prioridadeEm ? 'Prioridade pedida em ' + dataHoraBR(d.prioridadeEm) : d.resolucao ? STATUS[d.status] + ' em ' + dataHoraBR(d.resolucao) : 'Status do chamado')
    + (d.motivoRecusa || d.detalheRecusa ? '\nRecusa: ' + [d.tipoRecusa, d.setorRecusa, d.motivoRecusa, d.detalheRecusa].filter(Boolean).join(' · ') : '')
    + (d.alteradoPor ? '\nÚltima alteração: ' + d.alteradoPor + (d.alteradoEm ? ', ' + dataHoraBR(d.alteradoEm) : '') : '');
  return `<select class="sel-status st-${d.status || 'sem'}" data-status="${esc(d.id)}" aria-label="Status da NF ${esc(d.nf)}" title="${esc(tit)}">`
    + ops.map(v => `<option value="${v}"${v === d.status ? ' selected' : ''}>${STATUS[v]}</option>`).join('') + '</select>';
}
function seletorTipo(d){ // lista de tipo, só para NFs em que a planilha não diz se é comercial ou tributária
  return `<select class="sel-tipo ${d.tipo}" data-tipo="${esc(d.id)}" aria-label="Tipo da divergência da NF ${esc(d.nf)}" title="A planilha não informa o tipo: escolha aqui">`
    + ['nd', 'com', 'tri'].map(v => `<option value="${v}"${v === d.tipo ? ' selected' : ''}>${v === 'nd' ? 'Escolha o tipo…' : NOME_TIPO[v]}</option>`).join('')
    + '</select>';
}
function seletorCategoria(d){ // caixa de seleção da categoria de uma NF na Base detalhada
  const atual = d.categoria === SEM_CATEGORIA ? '' : d.categoria, opc = o => `<option value="${esc(o)}"${o === atual ? ' selected' : ''}>${esc(o)}</option>`;
  const cats = listaCategorias(), naLista = Object.values(cats).some(l => l.includes(atual)), auto = ORIGEM_AUTO[d.categoriaOrigem];
  const cf = d.confianca, prog = d.categoriaOrigem === 'programacao'; // senha achada na programação: categoria certa, sem confiança nem "sugerida"
  const titulo = prog ? `Pelos itens da senha: ${atual}.\n${cf.det}.`
    : auto ? `Sugerida ${auto}: ${atual}.\n${NOME_CONF[cf.nivel]} (${pct(cf.pct)}). ${cf.det}.\nEscolha na lista para confirmar ou trocar.` : (atual || 'Escolha a categoria');
  const selo = auto && cf.nivel === 'baixa' ? '<span class="conf-icone" title="' + esc(titulo) + '" aria-label="Categoria a conferir">⚠</span>' : '';
  return `<span class="cel-cat">${selo}<select class="sel-cat${auto && !prog ? ' auto conf-' + cf.nivel : ''}" data-cat="${esc(d.id)}" aria-label="Categoria da NF ${esc(d.nf)}" title="${esc(titulo)}">`
    + `<option value="">Escolha a categoria…</option>`
    + (atual && !naLista ? `<optgroup label="${d.categoriaOrigem === 'planilha' ? 'Da planilha' : 'Outras'}">${opc(atual)}</optgroup>` : '') // valor fora da lista
    + Object.entries(cats).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(opc).join('')}</optgroup>`).join('')
    + '</select></span>';
}

function desenharBase(){ // tabela da Base detalhada: busca, ordem por urgência e "Mostrar mais"
  const q = norm($('busca').value), agora = CICLO.agora;
  desenharVoltar();
  const vs = visiveis(), l = vs.filter(d => !q || norm([d.senha, d.nf, d.fornecedor, nomeForn(d), d.categoria, d.descricao, d.chamado, d.motivo, STATUS[d.status], NOME_TIPO[d.tipo]].join(' ')).includes(q))
    .map(d => ({ d, p: prazoC(d) })) // mais urgentes primeiro; encerradas por último, as mais recentes antes
    .sort((a, b) => NIVEL_ORDEM[a.p.nivel] - NIVEL_ORDEM[b.p.nivel] || (a.p.nivel === 'fim' ? (b.d.resolucao || b.d.agenda || 0) - (a.d.resolucao || a.d.agenda || 0) : (inicioPrazo(a.d) || 0) - (inicioPrazo(b.d) || 0)));
  const mostra = Math.min(l.length, LIMITE_BASE);
  $('contaBase').textContent = l.length + ' de ' + vs.length + ' NFs com divergência' + (VISAO === 'hist' && BANCO.ok ? ' (histórico completo)' : '') + (filtroAtivo() ? ' (com filtros)' : '') + (l.length > mostra ? ' · mostrando ' + mostra : '');
  $('maisBase').classList.toggle('hidden', l.length <= mostra);
  $('maisBase').textContent = 'Mostrar mais ' + Math.min(CONFIG.MAX_LINHAS_BASE, l.length - mostra) + ' de ' + (l.length - mostra) + ' restantes';
  $('corpo').innerHTML = l.slice(0, mostra).map(({ d, p }) => { const h = horas(d);
    // Tempo: até encerrar (corrido e, se diferente, o útil) ou, em aberto, desde o início da tratativa
    const hu = horasUteis(d), tempo = h != null ? 'em ' + hh(h) + (hu != null && Math.abs(hu - h) > .02 ? ' (útil ' + hh(hu) + ')' : '')
      : d.encerrada ? (d.resolucao ? 'sem horário de início' : 'encerrada pela planilha') : inicioDe(d) ? 'aberta há ' + hh(Math.max(0, (agora - inicioDe(d)) / 36e5)) : '';
    const recusa = recusada(d) && (d.motivoRecusa || d.detalheRecusa) ? `<span class="prazo-det motivo-rec" title="${esc([d.setorRecusa, d.motivoRecusa, d.detalheRecusa].filter(Boolean).join(' · '))}">${esc(d.motivoRecusa || d.detalheRecusa)}</span>` : '';
    const celPrazo = p.nivel === 'fim' ? `<span class="fim">${STATUS[d.status]}</span><span class="prazo-det">${d.resolucao ? dataHoraBR(d.resolucao) : ''}${tempo ? (d.resolucao ? ' · ' : '') + tempo : ''}</span>${recusa}`
      : !p.nivel ? '<span class="vazio">Sem data</span>'
      : `<span class="prazo ${p.nivel}">${p.texto}</span><span class="prazo-det">${p.det}${tempo ? ' · ' + tempo : ''}</span>`
        + (p.nivel === 'vencido' ? `<button type="button" class="btn-prioridade" data-email="${esc(d.id)}" title="Monta o e-mail de prioridade para os responsáveis da categoria (com prévia)">Solicitar prioridade ✉</button>`
          : d.status === 'prioridade' ? `<button type="button" class="link btn-email" data-email="${esc(d.id)}" title="Abrir a prévia do e-mail de prioridade de novo">✉ E-mail de prioridade</button>` : '');
    // Tipo: lista para escolher (a planilha não diz) ou etiqueta; passar o mouse mostra o texto da divergência e de onde veio o tipo
    const dicaTipo = (d.descricao ? 'Divergência: ' + d.descricao + '\nMotivo: ' + d.motivo + '\n' : '')
      + (d.tipoPorColuna ? 'Definido pelas colunas INI/FIM DIV (divergência sem texto)' : d.tipo === 'nd' ? 'DIVERGÊNCIA DOS PEDIDOS e colunas INI/FIM DIV vazias' : 'Definido pelo texto de DIVERGÊNCIA DOS PEDIDOS');
    const tipo = d.tipoArquivo === 'nd' ? seletorTipo(d) : `<span class="tag ${d.tipo}" title="${esc(dicaTipo)}">${NOME_TIPO[d.tipo]}${d.tipoPorColuna ? '*' : ''}</span>`;
    return `<tr class="${d.encerrada ? (recusada(d) ? 'recusada' : 'encerrada') : 'aberta nv-' + (p.nivel || 'sem')}">`
      + `<td data-rot="Status">${seletorStatus(d)}</td>`
      + `<td data-rot="Senha / NF"><span class="senha">${esc(d.senha)}</span><span class="sub-cel">NF ${esc(d.nf) || '–'}</span></td>`
      + `<td data-rot="Fornecedor"><span class="forn" title="${esc(nomeForn(d) !== d.fornecedor ? 'Na planilha: ' + d.fornecedor : d.fornecedor)}">${esc(nomeForn(d))}</span><span class="sub-cel">${tipo}</span></td>`
      + `<td data-rot="Categoria">${seletorCategoria(d)}</td>`
      + `<td data-rot="Agenda">${d.agenda ? dataBR(d.agenda) + `<span class="sub-cel">${d.agenda.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>` : ''}</td>`
      + `<td data-rot="Prazo" class="cel-prazo">${celPrazo}</td>`
      + `<td data-rot="Nº Chamado"><input type="text" class="in-chamado" inputmode="numeric" data-chamado="${esc(d.id)}" value="${esc(d.chamado)}" placeholder="Nº do chamado" aria-label="Número do chamado da NF ${esc(d.nf)}"></td></tr>`; }).join('');
}

// ----- Atalhos do Painel para a Base e o "Voltar" -----
const IDS_FILTROS = ['fCD', 'fPeriodo', 'fDe', 'fAte', 'fTurno', 'fCat', 'fSit', 'fTipo', 'fForn'];
let VOLTAR = null, TROCA_PROGRAMADA = false; // tela de onde a pessoa veio (aba e filtros), para o botão "Voltar"
const abaAtual = () => document.querySelector('.tab.on')?.dataset.aba || 'painel';
const NOME_ABA = { painel: 'Painel', base: 'Base detalhada', categorias: 'Categorias', ia: 'Perguntas', ajuda: 'Como usar' };
function irParaAba(a){ TROCA_PROGRAMADA = true; document.querySelector(`.tab[data-aba="${a}"]`).click(); TROCA_PROGRAMADA = false; } // troca de aba pelo código (sem apagar o "Voltar")
function irParaBase(sit, forn, rotulo, tipo){ // atalho dos indicadores e fornecedores: guarda a tela atual, filtra e abre a Base detalhada
  VOLTAR = { aba: abaAtual(), vals: Object.fromEntries(IDS_FILTROS.map(id => [id, $(id).value])), rotulo };
  if(sit != null) $('fSit').value = sit; if(forn != null) $('fForn').value = forn; if(tipo != null) $('fTipo').value = tipo;
  aplicarFiltros(); irParaAba('base'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function voltar(){ // volta para a aba e os filtros de antes do atalho
  if(!VOLTAR) return; const v = VOLTAR; VOLTAR = null;
  for(const [id, x] of Object.entries(v.vals)) $(id).value = x;
  lerFiltros(); redesenhar(); irParaAba(v.aba);
}
function desenharVoltar(){ // barra "← Voltar" no topo da Base detalhada
  $('barraVoltar').classList.toggle('hidden', !VOLTAR);
  if(VOLTAR) $('barraVoltar').innerHTML = `<button type="button" class="btn-voltar" id="btnVoltar">← Voltar ao ${esc(NOME_ABA[VOLTAR.aba])}</button>`
    + `<span>Você abriu esta lista a partir do ${esc(NOME_ABA[VOLTAR.aba])}${VOLTAR.rotulo ? ': <b>' + esc(VOLTAR.rotulo) + '</b>' : ''}. Os filtros de antes voltam ao clicar em Voltar.</span>`;
}
function filtrarFornecedor(nome){ $('fForn').value = norm(nome) === FILTRO.forn ? '' : nome; lerFiltros(); redesenhar(); } // clicar de novo tira o filtro

/* =====================================================================
   17. ABA CATEGORIAS
   Resumos do arquivo de produtos, regras, responsáveis, fornecedores unificados e programação.
   ===================================================================== */
function desenharCategorias(){ // aba Categorias: resumo do cadastro, regras e quantas NFs receberam categoria sugerida
  const vs = todas(), conta = o => vs.filter(d => d.categoriaOrigem === o).length;
  $('resumoProdutos').innerHTML = PRODUTOS.total ? `<b>${esc(PRODUTOS.nome)}</b>: ${PRODUTOS.total} produtos` + (PRODUTOS.porForn.size ? ` de ${PRODUTOS.porForn.size} fornecedores` : '') + '.'
    + (PRODUTOS.colunas ? `<br><span class="mini">Colunas usadas: ${esc(PRODUTOS.colunas)}</span>` : '') : 'Nenhum arquivo de produtos carregado.';
  const diasPlu = PLU_INFO.carregado ? Math.floor((Date.now() - Date.parse(PLU_INFO.carregado)) / 864e5) : null; // lembrete de atualizar a cada 6 meses
  if(PLU_CAT.size) $('resumoProdutos').innerHTML += `<br><span class="mini"><b>${PLU_CAT.size}</b> PLUs com categoria (ligam os itens das senhas à categoria)`
    + (diasPlu != null ? ` · atualizado em ${dataBR(new Date(PLU_INFO.carregado))}` : '') + '</span>'
    + (diasPlu > 180 ? ' <span class="txt-alerta">Faz mais de 6 meses: carregue o arquivo atualizado.</span>' : '');
    // Fornecedores da base x arquivo: com quem cada um foi ligado. Quem não está no arquivo, mas já tem categoria
  // (por uma regra ou escolhida em todas as NFs dele), deixa de aparecer como pendente.
  const porForn = agrupar(vs, nomeForn), ligados = [], resolvidos = [], fora = [];
  if(PRODUTOS.total) for(const [f, l] of porForn){
    const n = l.length, c = categoriaDoCadastro(f, l[0].cnpj);
    if(c?.cat){ ligados.push({ f, n, c }); continue; }
    const r = regraDoFornecedor(f) || regraDoFornecedor(l[0].fornecedor), comCat = l.filter(d => d.categoria !== SEM_CATEGORIA);
    if(r || comCat.length === n) resolvidos.push({ f, n, cat: r ? canonCategoria(r.cat) : maisFrequente(contar(comCat, d => d.categoria)), como: r ? 'pela regra' : 'escolhida nas NFs' });
    else fora.push({ f, n });
  }
  $('ligacaoForn').classList.toggle('hidden', !PRODUTOS.total || !porForn.size);
  $('resumoLigacao').textContent = `${ligados.length} de ${porForn.size} fornecedores da base foram encontrados no arquivo de produtos`
    + (resolvidos.length ? `; ${resolvidos.length} ${resolvidos.length === 1 ? 'não está no arquivo, mas já tem' : 'não estão no arquivo, mas já têm'} categoria` : '') + '.'
    + (fora.length ? ` ${fora.length} ainda sem categoria: podem ganhar uma regra abaixo.` : '');
  const linhaLigacao = x => `<tr class="${x.c || x.cat ? '' : 'sem-lig'}"><td>${esc(x.f)}</td><td>${x.n}</td>`
    + (x.c ? `<td>${esc(x.c.nome)}</td><td>${esc(x.c.cat)}</td>`
      : x.cat ? `<td><span class="vazio">Não está no arquivo</span></td><td>${esc(x.cat)} <small class="vazio">(${x.como})</small></td>`
      : `<td colspan="2"><span class="selo-aberta">Não encontrado</span> <button type="button" class="link" data-criar-regra="${esc(x.f)}">Criar regra</button></td>`) + '</tr>';
  $('corpoLigacao').innerHTML = [...fora.sort((a, b) => b.n - a.n), ...resolvidos.sort((a, b) => b.n - a.n), ...ligados.sort((a, b) => b.n - a.n)].map(linhaLigacao).join('');
  $('btnTirarProdutos').classList.toggle('hidden', !PRODUTOS.total);
  const origens = ['programacao', 'pedido', 'aprendido', 'historico', 'regra', 'cadastro'], auto = origens.reduce((a, o) => a + conta(o), 0);
  $('resumoAuto').textContent = !vs.length ? '' : `Categoria automática em ${auto} de ${vs.length} NFs: ${conta('programacao')} pelos itens da senha, ${conta('pedido')} pelo pedido, `
    + `${conta('aprendido')} pelo que o fornecedor entrega, ${conta('historico')} pelo histórico do time, ${conta('cadastro')} pelo fornecedor no arquivo de produtos, `
    + `${conta('regra')} pela regra do fornecedor. ${vs.filter(d => d.categoria === SEM_CATEGORIA).length} continuam sem categoria.`;
  const sel = $('regraCat'), vSel = sel.value; // lista de categorias da regra (refeita: muda quando o arquivo de PLUs muda)
  sel.innerHTML = '<option value="">Escolha a categoria…</option>' + Object.entries(listaCategorias()).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(c => `<option>${esc(c)}</option>`).join('')}</optgroup>`).join('');
  sel.value = vSel;
  $('listaFornecedores').innerHTML = [...new Set(vs.map(nomeForn))].sort().map(f => `<option value="${esc(f)}">`).join('');
  const nomeOrigem = { config: 'Fixa (CONFIG)', tela: 'Criada na tela', aprendida: 'Aprendida de uma escolha' };
  const regras = todasRegras();
  $('corpoRegras').innerHTML = regras.length ? regras.map(r => `<tr><td>${esc(r.forn)}</td><td>${esc(canonCategoria(r.cat))}</td><td><span class="vazio">${nomeOrigem[r.origem] || ''}</span></td>`
    + `<td>${vs.filter(d => d.categoriaOrigem === 'regra' && norm(regraDoFornecedor(d.fornecedor)?.forn) === norm(r.forn)).length}</td>`
    + `<td>${r.origem === 'config' ? '' : `<button type="button" class="link" data-tirar-regra="${esc(r.forn)}">Remover</button>`}</td></tr>`).join('')
    : '<tr><td colspan="5" class="vazio">Nenhuma regra ainda.</td></tr>';
}

function desenharResponsaveis(){ // quadro de responsáveis (aba Categorias)
  const L = RESPONSAVEIS.lista, cats = new Set(todas().map(d => d.categoria).filter(c => c !== SEM_CATEGORIA)), sem = [...cats].filter(c => !responsavelDe(c)).sort();
  const faltam = !sem.length ? '' : ` <span class="txt-alerta">${sem.length} ${sem.length === 1 ? 'categoria das NFs não tem' : 'categorias das NFs não têm'} responsável: `
    + `${esc(sem.slice(0, 6).join(', '))}${sem.length > 6 ? '…' : ''}</span>`;
  $('resumoResp').innerHTML = !L.length ? 'Nenhum arquivo de responsáveis carregado.'
    : `<b>${esc(RESPONSAVEIS.nome)}</b>: ${L.length} ${L.length === 1 ? 'categoria' : 'categorias'} com responsáveis.` + faltam;
  $('corpoResp').innerHTML = L.map(r => `<tr><td>${esc(r.categoria)}</td><td>${esc(r.assistente.nome)} <small class="vazio">${esc(r.assistente.email)}</small></td><td>${esc(r.comprador.nome)} <small class="vazio">${esc(r.comprador.email)}</small></td></tr>`).join('')
    || '<tr><td colspan="3" class="vazio">Carregue o arquivo para ver os responsáveis.</td></tr>';
  const adm = emailAdm('adm'), trib = emailAdm('admTributaria');
  $('admResp').innerHTML = `Sempre em cópia (ADM): <b>${esc(adm || 'não configurado')}</b> · ADM Tributária (divergências tributárias): <b>${esc(trib || 'não configurado')}</b>`
    + (!adm || !trib ? ' <span class="txt-alerta">Preencha abaixo.</span>' : '');
  if(document.activeElement !== $('inAdm') && document.activeElement !== $('inAdmTrib')){ $('inAdm').value = adm; $('inAdmTrib').value = trib; } // não apaga o que está sendo digitado
}
function desenharUnioes(){ // quadro de fornecedores unificados (aba Categorias)
  const brutos = [...new Set(todosRegistros().map(d => String(d.fornecedor || '').trim()).filter(Boolean))].sort();
  $('listaFornBrutos').innerHTML = brutos.map(f => `<option value="${esc(f)}">`).join('');
  const total = FORN_INFO.reduce((a, g) => a + g.variantes.length, 0);
  $('resumoUnidos').textContent = FORN_INFO.length ? `${total} nomes diferentes foram unidos em ${FORN_INFO.length} ${FORN_INFO.length === 1 ? 'fornecedor' : 'fornecedores'}.` : 'Nenhum fornecedor com nomes diferentes nas senhas carregadas.';
  $('corpoUnidos').innerHTML = FORN_INFO.sort((a, b) => a.nome.localeCompare(b.nome)).map(g => `<tr><td><b>${esc(g.nome)}</b></td><td>`
    + g.variantes.map(v => `<span class="chip-forn">${esc(v.n)} <small>(${v.qtd})</small> <button type="button" class="link" data-separar="${esc(v.n)}" title="Não unir este nome com os outros">separar</button></span>`).join('')
    + `</td><td><span class="vazio">${g.manual ? 'Manual' : 'Automático'}</span></td></tr>`).join('') || '<tr><td colspan="3" class="vazio">—</td></tr>';
  const sep = UNIOES.separados || [];
  $('separadosForn').innerHTML = sep.length ? 'Não unidos automaticamente: ' + sep.map(n => `<span class="chip-forn">${esc(n)} <button type="button" class="link" data-reunir="${esc(n)}">voltar a unir</button></span>`).join('') : '';
}
function desenharProgramacao(){ // quadro da programação de agendas (aba Categorias)
  garantirProg();
  const l = [...PROG.values()], datas = l.map(p => p.d && new Date(p.d)).filter(Boolean).sort((a, b) => a - b), todasNFs = todosRegistros();
  const conta = o => todasNFs.filter(d => d.categoriaOrigem === o && !d.cancelada).length;
  const itens = l.reduce((a, p) => a + Object.values(catsDe(p)).reduce((x, y) => x + y, 0), 0), comPlus = l.filter(p => p.plus?.length).length;
  $('resumoProg').innerHTML = !l.length ? 'Nenhuma planilha de itens carregada ainda. Carregue a "Programação de agendas" ou a planilha de itens dos agendamentos pelo botão <b>Carregar planilha</b> (o painel reconhece pelo cabeçalho).'
    : `<b>${l.length}</b> senhas e <b>${itens}</b> itens com categoria` + (comPlus ? ` (${comPlus} senhas pela planilha de agendamentos)` : '')
      + (datas.length ? ` · agendas de ${dataBR(datas[0])} a ${dataBR(datas.at(-1))}` : '')
      + ` · <b>${FORN_PROG.size}</b> fornecedores aprendidos.`
      + (PLUS_SEM_CAT.size ? ` <span class="txt-alerta">${PLUS_SEM_CAT.size} PLUs dos itens não estão no arquivo de PLUs: atualize o arquivo em Cadastro de produtos.</span>` : '')
      + `<br>NFs com divergência com categoria pela programação: <b>${conta('programacao')}</b> pelos itens da senha, `
      + `<b>${conta('pedido')}</b> pelo pedido, <b>${conta('aprendido')}</b> pelo que o fornecedor costuma entregar.`;
  $('avisoProg').textContent = BANCO.ok && BANCO.semProg ? 'O banco ainda não tem a tabela da programação: rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase para o time todo receber. Até lá, a programação vale só neste computador.' : '';
}

/* =====================================================================
   18. E-MAIL DE PRIORIDADE (Outlook na Web)
   Monta o e-mail com os responsáveis da categoria, mostra a prévia e, ao confirmar,
   abre o Outlook na Web já preenchido. Não depende do Outlook instalado no computador.
   ===================================================================== */
function montarEmail(d){ // destinatários, assunto e texto padrão do pedido de prioridade
  const agora = new Date(), r = d.categoria !== SEM_CATEGORIA ? responsavelDe(d.categoria) : null, avisos = [], adm = emailAdm('adm'), trib = emailAdm('admTributaria');
  const para = [...new Set([...emailsDe(r?.assistente.email), ...emailsDe(r?.comprador.email)])];
  const cc = [...new Set([...emailsDe(adm), ...(d.tipo === 'tri' ? emailsDe(trib) : [])])];
  if(d.categoria === SEM_CATEGORIA) avisos.push('A NF está sem categoria: escolha a categoria na Base detalhada para preencher os responsáveis.');
  else if(!r) avisos.push(`A categoria ${d.categoria} não tem responsáveis no arquivo de responsáveis (aba Categorias). Preencha o "Para" à mão.`);
  if(d.confianca?.nivel === 'baixa') avisos.push(`A categoria ${d.categoria} foi sugerida com confiança baixa: confira antes de enviar.`);
  if(!adm) avisos.push('O e-mail da ADM não está configurado (aba Categorias, quadro de responsáveis).');
  if(d.tipo === 'tri' && !trib) avisos.push('O e-mail da ADM Tributária não está configurado (aba Categorias, quadro de responsáveis).');
  if(!d.chamado) avisos.push('A NF está sem Nº do chamado: digite o número na Base detalhada antes de enviar.');
  const ini = inicioPrazo(d), fimPatio = d.liberacao || d.resolucao || agora; // pátio: da chegada até a liberação do veículo (ou agora)
  const tDiv = ini ? duracaoTexto((agora - ini) / 36e5) : '', tPatio = d.chegada ? duracaoTexto(Math.max(0, fimPatio - d.chegada) / 36e5) : '';
  if(!d.chegada) avisos.push('A planilha não trouxe a chegada do veículo (DATA/HORA CHEG): o e-mail sai sem o tempo de espera no pátio.');
  if(!ini) avisos.push('A NF não tem horário de início da divergência: o e-mail sai sem o tempo em divergência.');
  const tipo = d.tipo === 'nd' ? 'de divergência' : 'de divergência ' + NOME_TIPO[d.tipo].toLowerCase();
  const assunto = `Chamado ${d.chamado || 's/ nº'} | ${nomeForn(d)}`;
  const corpo = ['Prezados,', '',
    `Estamos com este chamado ${tipo} em aberto (${d.chamado ? 'nº ' + d.chamado : 'sem número de chamado'})${tDiv ? ' há ' + tDiv : ''}, com o motorista aguardando no pátio${tPatio ? ' há cerca de ' + tPatio : ''}.`, '',
    'Pedimos prioridade na análise e retorno para darmos andamento ao recebimento. Caso não haja retorno, seguiremos com a recusa da nota.'].join('\n');
  return { para: para.join('; '), cc: cc.join('; '), assunto, corpo, avisos };
}
let EMAIL_ATUAL = null; // NF do e-mail aberto na prévia
function abrirPreviaEmail(d){ // prévia do e-mail de prioridade de uma NF
  EMAIL_ATUAL = d; const m = montarEmail(d);
  $('emPara').value = m.para; $('emCc').value = m.cc; $('emAssunto').value = m.assunto; $('emCorpo').value = m.corpo;
  $('emAvisos').innerHTML = m.avisos.map(a => `<li>${esc(a)}</li>`).join(''); $('emAvisos').classList.toggle('hidden', !m.avisos.length);
  $('emStatus').textContent = d.status === 'prioridade' ? 'A NF já está como Prioridade solicitada.' : 'Ao abrir o e-mail, o status da NF muda para Prioridade solicitada.';
  $('emMsg').textContent = ''; $('dlgEmail').showModal();
}
function marcarPrioridade(d){ if(d.status !== 'prioridade' && !d.encerrada){ definirStatus(d, 'prioridade'); alterou(d); desenharBase(); } } // status da NF -> Prioridade solicitada
function abrirOutlookWeb(){ // abre o Outlook na Web com tudo preenchido (a pessoa confere e clica em Enviar lá)
  const d = EMAIL_ATUAL; if(!d) return;
  const q = [['to', $('emPara').value], ['cc', $('emCc').value], ['subject', $('emAssunto').value], ['body', $('emCorpo').value]]
    .filter(([, v]) => v.trim()).map(([k, v]) => k + '=' + encodeURIComponent(v.trim())).join('&');
  const janela = window.open(CONFIG.EMAIL.outlookWeb + '?' + q, '_blank'); if(janela) janela.opener = null;
  marcarPrioridade(d);
  if(!janela) $('emMsg').textContent = 'O navegador bloqueou a nova aba. Permita pop-ups para este painel ou use "Copiar e-mail".';
  else $('dlgEmail').close();
}
async function copiarEmail(){ // botão "Copiar e-mail" da prévia
  const t = `Para: ${$('emPara').value}\nCc: ${$('emCc').value}\nAssunto: ${$('emAssunto').value}\n\n${$('emCorpo').value}`;
  try{ await navigator.clipboard.writeText(t); $('emMsg').textContent = 'Copiado. Cole num e-mail novo do Outlook na Web.'; }
  catch(e){ $('emCorpo').select(); $('emMsg').textContent = 'Não foi possível copiar sozinho: o texto está selecionado, use Ctrl+C.'; }
}

/* =====================================================================
   19. EXPORTAR PARA EXCEL
   As NFs com agenda num período, do CD do topo, com uma aba de Resumo.
   ===================================================================== */
function abrirExportar(){ // mostra o quadro de exportação, já com as datas do filtro do topo (ou os últimos 7 dias)
  const hoje = diaSoma(new Date(), 0);
  if(!$('expDe').value) $('expDe').value = dataCampo(FILTRO.de || diaSoma(hoje, -6));
  if(!$('expAte').value) $('expAte').value = dataCampo(FILTRO.ate ? diaSoma(FILTRO.ate, -1) : hoje);
  $('expCD').textContent = FILTRO.cd ? 'do CD ' + nomeDoCD(FILTRO.cd) : 'de todos os CDs';
  $('quadroExportar').classList.toggle('hidden'); $('expMsg').textContent = '';
}
function linhasExportar(){ // NFs com DATA/HORA AGENDA entre as datas escolhidas (as duas inclusive), do CD do topo
  const de = $('expDe').value ? new Date($('expDe').value + 'T00:00') : null, ate = $('expAte').value ? diaSoma(new Date($('expAte').value + 'T00:00'), 1) : null;
  if(!de || !ate) throw new Error('Escolha as duas datas.');
  if(ate <= de) throw new Error('A data final é anterior à inicial.');
  const usarFiltros = $('expFiltros').checked;
  return { de, ate, lista: todas().filter(d => d.agenda && d.agenda >= de && d.agenda < ate && doCD(d) && (!usarFiltros || passaFiltroSemData(d)))
    .sort((a, b) => a.agenda - b.agenda) };
}
function exportarExcel(){ // botão "Gerar planilha" (sem a biblioteca do Excel, gera CSV)
  let r; try{ r = linhasExportar(); } catch(e){ $('expMsg').textContent = e.message; return; }
  if(!r.lista.length){ $('expMsg').textContent = 'Nenhuma NF divergente com agenda entre essas datas.'; return; }
  const agora = new Date(), cab = ['Senha', 'NF', 'CD', 'Fornecedor', 'Tipo', 'Categoria', 'Divergência', 'Status', 'Nº Chamado', 'Agenda',
    'Início da tratativa', 'Chamado aberto em', 'Prioridade pedida em', 'Encerrada em', 'Tempo até encerrar', 'Situação do prazo',
    'STATUS na planilha', 'Tipo da recusa', 'Setor da recusa', 'Motivo da recusa', 'Detalhe da recusa', 'Tempo em divergência (Continuum)'];
  const DATAS = [9, 10, 11, 12, 13]; // colunas com data e hora
  const linhas = r.lista.map(d => { const p = prazo(d, agora), h = horas(d);
    return [d.senha, d.nf, nomeDoCD(d.cdCod) || d.cd, nomeForn(d), NOME_TIPO[d.tipo], d.categoria === SEM_CATEGORIA ? '' : d.categoria, d.descricao || '',
      STATUS[d.status], d.chamado, d.agenda, inicioDe(d), d.chamadoEm, d.prioridadeEm, d.resolucao, h != null ? hh(h) : '',
      p.nivel === 'fim' ? STATUS[d.status] : p.texto ? p.texto + ' (' + p.det + ')' : '',
      d.statusPlanilha || '', d.tipoRecusa || '', d.setorRecusa || '', d.motivoRecusa || '', d.detalheRecusa || '', d.tempoDivContinuum ? hh(d.tempoDivContinuum) : '']; });
  const periodo = dataBR(r.de) + ' a ' + dataBR(diaSoma(r.ate, -1)), cd = FILTRO.cd ? nomeDoCD(FILTRO.cd) : 'Todos os CDs';
  const nome = `divergencias_${FILTRO.cd || 'todos-CDs'}_${dataCampo(r.de)}_a_${dataCampo(diaSoma(r.ate, -1))}`;
  // Resumo: totais do período e fornecedores com mais divergências
  const l = r.lista, cont = f => l.filter(f).length, porForn = [...contar(l, nomeForn)].sort((a, b) => b[1] - a[1]);
  const resumo = [['Divergências de ' + periodo + ' · ' + cd], ['Exportado em ' + dataHoraBR(agora)], [],
    ['NFs divergentes', l.length], ['Comerciais', cont(d => d.tipo === 'com')], ['Tributárias', cont(d => d.tipo === 'tri')],
    ['Tipo não informado', cont(d => d.tipo === 'nd')], ['Resolvidas', cont(d => d.status === 'resolvida')], ['Recusa total', cont(d => d.status === 'recusa_total')],
    ['Recusa parcial', cont(d => d.status === 'recusa_parcial')], ['Em aberto', cont(d => !d.encerrada)],
    ['Fora do prazo (em aberto)', cont(d => ['vencido', 'avaliar', 'recusar'].includes(prazo(d, agora).nivel))], [],
    ['Fornecedor', 'NFs', 'Comerciais', 'Tributárias', 'Recusas'],
    ...porForn.map(([f, n]) => [f, n, cont(d => nomeForn(d) === f && d.tipo === 'com'), cont(d => nomeForn(d) === f && d.tipo === 'tri'), cont(d => nomeForn(d) === f && recusada(d))])];
  if(typeof XLSX === 'undefined'){ // sem a biblioteca do Excel (sem internet): gera CSV, que o Excel também abre
    const cel = v => { const t = v instanceof Date ? dataHoraBR(v) : String(v ?? ''); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    baixar(new Blob(['\ufeff' + [cab, ...linhas].map(x => x.map(cel).join(';')).join('\r\n')], { type: 'text/csv' }), nome + '.csv');
  } else {
    const serial = d => (d - d.getTimezoneOffset() * 6e4) / 864e5 + 25569; // data -> número de data do Excel (hora local)
    const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas.map(x => x.map((v, i) => DATAS.includes(i) ? (v ? serial(v) : '') : v))]);
    linhas.forEach((x, i) => DATAS.forEach(c => { const ref = XLSX.utils.encode_cell({ r: i + 1, c }); if(ws[ref] && ws[ref].t === 'n') ws[ref].z = 'dd/mm/yyyy hh:mm'; }));
    ws['!cols'] = [10, 14, 16, 30, 12, 16, 40, 20, 14, 16, 16, 16, 16, 16, 12, 30, 14, 12, 14, 26, 36, 14].map(wch => ({ wch }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: cab.length - 1 } }) };
    const wr = XLSX.utils.aoa_to_sheet(resumo); wr['!cols'] = [{ wch: 34 }, { wch: 8 }, { wch: 11 }, { wch: 11 }, { wch: 9 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Divergências'); XLSX.utils.book_append_sheet(wb, wr, 'Resumo');
    XLSX.writeFile(wb, nome + '.xlsx');
  }
  $('expMsg').textContent = `${l.length} NFs exportadas (${periodo}).`;
}

/* =====================================================================
   20. EVENTOS (cliques e mudanças na tela)
   ===================================================================== */

// ----- Abas -----
document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
  if(!TROCA_PROGRAMADA && VOLTAR && b.dataset.aba !== 'base'){ VOLTAR = null; desenharVoltar(); } // trocou de aba por conta própria: o "Voltar" deixa de valer
  document.querySelectorAll('.tab').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  ['painel','base','categorias','ia','ajuda'].forEach(a => $('aba-' + a).classList.toggle('hidden', a !== b.dataset.aba));
  $('filtros').classList.toggle('hidden', !['painel','base'].includes(b.dataset.aba)); // filtros só no Painel e na Base detalhada
});

// ----- Carregar arquivos -----
ligarArquivo('btnArq', 'arq', carregarArquivo); // base do Continuum ou programação de agendas
$('btnVazio').onclick = () => $('arq').click();
ligarArquivo('btnProdutos', 'arqProdutos', carregarProdutos);
$('btnTirarProdutos').onclick = removerProdutos;
ligarArquivo('btnResp', 'arqResp', carregarResponsaveis);

// ----- Filtros do topo -----
IDS_FILTROS.forEach(id => $(id).onchange = aplicarFiltros);
$('filtrosAtivos').onclick = e => { const b = e.target.closest('[data-limpar]'); if(b) limparFiltro(b.dataset.limpar); };
$('fVisao').onclick = e => { const v = e.target.dataset?.visao; if(v){ VISAO = v; redesenhar(); } };
$('fMetrica').onclick = e => { const b = e.target.closest('button[data-metrica]'); if(!b) return; METRICA = b.dataset.metrica;
  gravarTexto(CHAVES.metrica, METRICA); desenharMetrica(); novoCiclo(); desenharPainel(); desenharBase(); };

// ----- Painel -----
$('kpis').onclick = e => { const b = e.target.closest('[data-sit], [data-tipo-kpi]'); if(!b) return;
  const tipo = b.dataset.tipoKpi, rotulo = b.querySelector('span')?.textContent;
  if(tipo){ if(FILTRO.tipo === tipo){ $('fTipo').value = ''; lerFiltros(); redesenhar(); return; } irParaBase(null, null, rotulo, tipo); return; } // comerciais / tributárias
  if(FILTRO.sit === b.dataset.sit){ $('fSit').value = ''; lerFiltros(); redesenhar(); return; } // indicador já selecionado: clicar de novo tira o filtro
  irParaBase(b.dataset.sit, null, rotulo); };
$('avisoCat').onclick = e => { const b = e.target.closest('[data-sit]'); if(b) irParaBase(b.dataset.sit, null, 'categoria a conferir'); };
$('tfForn').onchange = () => { $('fForn').value = $('tfForn').value; aplicarFiltros(); }; // filtros do quadro = filtros do topo
$('tfCat').onchange = () => { $('fCat').value = $('tfCat').value; aplicarFiltros(); };
$('pForn').onclick = e => { const b = e.target.closest('[data-forn]'); if(b) filtrarFornecedor(b.dataset.forn); };
$('pDisp').onclick = e => { const b = e.target.closest('[data-forn]'); if(b) filtrarFornecedor(b.dataset.forn); };
$('pDisp').onkeydown = e => { const b = e.target.closest('[data-forn]'); if(b && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); filtrarFornecedor(b.dataset.forn); } };
['fornOrdem', 'tendAgrupar'].forEach(id => $(id).onchange = () => { novoCiclo(); desenharPainel(); });
$('filtroTipo').onchange = () => { novoCiclo(); desenharPainel(); };

// ----- Base detalhada -----
$('barraVoltar').onclick = e => { if(e.target.closest('#btnVoltar')) voltar(); };
$('busca').oninput = desenharBase;
$('maisBase').onclick = () => { LIMITE_BASE += CONFIG.MAX_LINHAS_BASE; desenharBase(); };
$('corpo').onclick = e => { // botão da coluna Prazo: prévia do e-mail de prioridade
  const b = e.target.closest('[data-email]'); if(!b) return;
  const d = acharRegistro(b.dataset.email); if(d) abrirPreviaEmail(d);
};
$('corpo').onchange = e => {
  const c = e.target;
  if(c.dataset.tipo){ // seletor de tipo: grava a escolha (navegador e banco)
    const d = acharRegistro(c.dataset.tipo); if(!d) return;
    const sv = lerSalvo(CHAVES.tipos);
    d.tipoManual = c.value !== 'nd' ? c.value : null; if(d.tipoManual) sv[d.id] = c.value; else delete sv[d.id];
    gravarSalvo(sv, CHAVES.tipos); c.className = 'sel-tipo ' + c.value; alterou(d); return;
  }
  if(c.dataset.cat){ // seletor de categoria: grava a escolha (navegador e banco)
    const d = acharRegistro(c.dataset.cat); if(!d) return;
    const sv = lerSalvo(CHAVES.categorias);
    d.categoriaManual = c.value || null; if(c.value) sv[d.id] = c.value; else delete sv[d.id];
    gravarSalvo(sv, CHAVES.categorias); c.title = c.value || 'Escolha a categoria'; c.classList.remove('auto'); CAT_SUJO = true;
    if(c.value && !regraDoFornecedor(d.fornecedor)){ // 1ª escolha para este fornecedor: vira regra e sugere a mesma categoria nas outras NFs dele
      salvarRegra(d.fornecedor, c.value, 'aprendida'); const w = c.closest('.tab-wrap'), y = w.scrollTop;
      alterou(d); redesenhar(); w.scrollTop = y; return; }
    alterou(d); return; // não redesenha a tabela para não perder a posição
  }
  if('chamado' in c.dataset){ // número do chamado: grava o que foi digitado (navegador e banco)
    const d = acharRegistro(c.dataset.chamado); if(!d) return;
    const sv = lerSalvo(CHAVES.chamados), v = c.value.trim();
    d.chamadoManual = v || null; if(v) sv[d.id] = v; else delete sv[d.id];
    gravarSalvo(sv, CHAVES.chamados); c.value = v;
    if(v && !d.statusManual && !d.encerrada) definirStatus(d, 'chamado'); // número digitado = chamado aberto agora
    alterou(d); desenharBase(); return;
  }
  if('status' in c.dataset){ // status do chamado: guarda o horário de cada etapa (navegador e banco)
    const d = acharRegistro(c.dataset.status); if(!d) return;
    definirStatus(d, c.value); alterou(d); desenharBase();
  }
};
$('corpo').onkeydown = e => { if(e.key === 'Enter' && e.target.classList.contains('in-chamado')) e.target.blur(); }; // Enter confirma o chamado

// ----- Exportar -----
$('btnExportar').onclick = abrirExportar;
$('expGerar').onclick = exportarExcel;
$('expFechar').onclick = () => $('quadroExportar').classList.add('hidden');

// ----- E-mail de prioridade -----
$('emAbrir').onclick = abrirOutlookWeb;
$('emCopiar').onclick = copiarEmail;
$('emSoMarcar').onclick = () => { if(EMAIL_ATUAL) marcarPrioridade(EMAIL_ATUAL); $('dlgEmail').close(); };
$('emCancelar').onclick = () => $('dlgEmail').close();

// ----- Aba Categorias -----
$('formUnir').onsubmit = e => { e.preventDefault(); if(unirManual($('unirA').value, $('unirB').value)){ $('unirA').value = $('unirB').value = ''; } };
$('corpoUnidos').onclick = e => { const b = e.target.closest('[data-separar]'); if(b) separarNome(b.dataset.separar); };
$('separadosForn').onclick = e => { const b = e.target.closest('[data-reunir]'); if(b){ UNIOES.separados = UNIOES.separados.filter(x => x !== b.dataset.reunir); salvarUnioes(); } };
$('formRegra').onsubmit = e => { e.preventDefault(); const f = $('regraForn').value.trim(), c = $('regraCat').value;
  if(!f || !c) return; salvarRegra(f, c, 'tela'); $('regraForn').value = ''; $('regraCat').value = ''; redesenhar(); };
$('corpoLigacao').onclick = e => { const f = e.target.dataset?.criarRegra; if(f != null){ $('regraForn').value = f; $('regraCat').focus(); $('regraCat').scrollIntoView({ block: 'center' }); } };
$('corpoRegras').onclick = e => { const f = e.target.dataset?.tirarRegra; if(f != null){ salvarRegra(f, '', 'tela'); redesenhar(); } };

// ----- Banco -----
document.addEventListener('click', e => { const b = $('banco').querySelector('details[open]'); if(b && !b.contains(e.target)) b.open = false; }); // fecha o quadro do banco ao clicar fora

/* =====================================================================
   21. INÍCIO
   Ao abrir a página: desenha a tela, traz o que ficou guardado neste navegador e entra no banco.
   ===================================================================== */
desenharMetrica();
try{
  if(CONFIG.CSV_INICIAL.trim()) definirDados(montarRegistros(lerCSV(CONFIG.CSV_INICIAL)), 'Dados embutidos na página'); else redesenhar();
} catch(e){ $('aviso').textContent = e.message; }
idbLer('produtos').then(p => { // volta o arquivo de produtos usado da última vez (o do banco, se houver, vale mais)
  const r = p?.resumo || (p?.lista && resumirProdutos(p.lista));
  if(r?.length && !PRODUTOS.total){ indexarProdutos(p.nome, r); PRODUTOS.colunas = p.colunas || ''; redesenhar(); } });
idbLer('plus').then(p => { if(p?.lista?.length && !PLU_CAT.size){ usarPlus(p).then(redesenhar); } }); // PLU -> categoria guardado neste navegador
idbLer('programacao').then(p => { // programação guardada neste navegador
  if(!p?.lista?.length) return; for(const x of p.lista) PROG.set(x.s, x); PLU_APRENDIDO = new Map(p.plu || []);
  const meu = p.url === CONFIG.SUPABASE.url; PROG_ULT = meu ? (p.ult || '') : ''; PROG_CUR = meu ? p.cur || null : null; indexarProgramacao(); redesenhar(); });
idbLer('adm').then(a => { if(a && !ADM_EMAILS.adm && !ADM_EMAILS.admTributaria){ ADM_EMAILS = a; desenharResponsaveis(); } }); // e-mails da ADM guardados neste navegador
$('formAdm').onsubmit = e => { e.preventDefault(); salvarAdm(); };
idbLer('responsaveis').then(r => { if(r?.lista?.length && !RESPONSAVEIS.lista.length){ RESPONSAVEIS = r; desenharResponsaveis(); } }); // responsáveis guardados neste navegador
iniciarBanco(); // entra no banco se o login estiver guardado neste navegador

setInterval(() => { // a cada 30 s, atualiza os prazos (a tabela só se ninguém estiver digitando nela)
  if(!todas().length) return; novoCiclo(); desenharPainel();
  if(!$('corpo').contains(document.activeElement)) desenharBase();
}, 30000);

/* =====================================================================
22. ABA PERGUNTAS
   Busca local por pergunta, sem IA externa e sem sair do navegador.
   ===================================================================== */
function zeros(x){ return String(x).replace(/^0+/, ''); }

function findSenha(n){
  const z = zeros(n);
  return z ? todas().filter(d => zeros(d.senha) === z) : [];
}

function tempoRegistro(d, agora){
  const h = horas(d);
  if(h != null) return h;
  const ini = inicioDe(d);
  return (!d.encerrada && ini) ? Math.max(0, (agora - ini) / 36e5) : null;
}

function answerRow(d, want, agora){
  const t = tempoRegistro(d, agora);
  const L = [`Senha ${d.senha} · ${nomeForn(d)}${d.nf ? ' · NF ' + d.nf : ''}${d.cdCod ? ' · CD ' + nomeDoCD(d.cdCod) : ''}`];
  const st = d.encerrada
    ? `${STATUS[d.status]}${d.resolucao ? ' em ' + dataHoraBR(d.resolucao) : ''}`
    : `em aberto (${STATUS[d.status]})`;

  if(want.tempo){
    if(t != null){
      const ini = inicioDe(d);
      L.push(`Tempo de divergência (${NOME_TIPO[d.tipo].toLowerCase()}): ${hh(t)} — ${st}${ini ? ', início em ' + dataHoraBR(ini) : ''}.`);
    } else {
      L.push(`Tempo de divergência: não foi possível calcular (sem horário de início na base) — ${st}.`);
    }
  }

  if(want.motivo){
    const desc = d.descricao
      ? ` — "${d.descricao}" (motivo: ${d.motivo})`
      : ' (a base não trouxe texto detalhado em DIVERGÊNCIA DOS PEDIDOS)';
    L.push(`Tipo da divergência: ${NOME_TIPO[d.tipo].toLowerCase()}${desc}.`);
  }

  if(d.chamado) L.push(`Chamado: nº ${d.chamado}.`);
  return L.join('\n');
}

function answerQ(q){
  const lista = todas(), agora = new Date();
  if(!lista.length) return 'Carregue a base do dia (ou entre no banco) para consultar.';
  const t = norm(q);
  const nums = (q.match(/\d[\d.\-\/]*\d|\d/g) || [])
    .map(x => x.replace(/[^\d]/g, ''))
    .filter(x => x.length >= 3);

  let want = {
    tempo: /tempo|maior|demor|quanto|hora|dura|parad|aberto|atras/.test(t),
    motivo: /motivo|razao|causa|porque|por que|tipo|comercial|tributari|qual a divergencia/.test(t)
  };
  if(!want.tempo && !want.motivo) want = { tempo: true, motivo: true };

  const out = [], seen = new Set();
  for(const n of nums){
    const z = zeros(n);
    if(seen.has(z)) continue;
    seen.add(z);
    const rows = findSenha(n);
    if(!rows.length){
      out.push(`Senha ${n} não encontrada na visão atual (${VISAO === 'hist' && BANCO.ok ? 'Histórico completo' : 'Base carregada'}). Só entram senhas com divergência; confira o número ou o período.`);
      continue;
    }
    const ordenadas = [...rows].sort((a, b) => (tempoRegistro(b, agora) ?? -1) - (tempoRegistro(a, agora) ?? -1));
    out.push(ordenadas.slice(0, 6).map(r => answerRow(r, want, agora)).join('\n\n')
      + (ordenadas.length > 6 ? `\n\n(Mais ${ordenadas.length - 6} linhas dessa senha na Base detalhada.)` : ''));
  }
  if(out.length) return out.join('\n\n———\n\n');

  if(q.includes('[número da senha]') || (/senha/.test(t) && !/(qual|que|quais) senha|senha com|senhas/.test(t))){
    return 'Falta o número da senha. Digite o número no lugar de [número da senha] e clique em Perguntar.';
  }

  if(/mais antiga|maior tempo|mais tempo|mais demor|mais parad/.test(t)){
    let best = null;
    for(const d of lista){
      if(d.encerrada) continue;
      const th = tempoRegistro(d, agora);
      if(th != null && (!best || th > best.th)) best = { d, th };
    }
    if(best){
      const ini = inicioDe(best.d);
      return `A divergência em aberto mais antiga é a ${NOME_TIPO[best.d.tipo].toLowerCase()} da senha ${best.d.senha} (${nomeForn(best.d)}): ${hh(best.th)}${ini ? ' desde ' + dataHoraBR(ini) : ''}.`;
    }
    return 'Não há divergências em aberto com horário de início na visão atual.';
  }

  return 'Não identifiquei o número da senha na sua pergunta. Escreva o número da senha na pergunta, por exemplo: “Qual o maior tempo de divergência da senha” seguido do número.';
}

function aiAsk(){
  const inp = $('aiQ'), out = $('aiOut');
  if(!inp || !out) return;
  const q = inp.value.trim().slice(0, 300);
  if(!q) return;
  out.className = 'aiout';
  out.textContent = answerQ(q) + (!BASE_REAL && VISAO === 'base' && CONFIG.CSV_INICIAL.trim()
    ? '\n\n(Base de exemplo: carregue a base do dia para consultar dados reais.)' : '');
}

const PH = '[número da senha]';
function renderAiEx(){
  const el = $('aiEx');
  if(!el) return;
  el.innerHTML = [
    `Qual o maior tempo de divergência da senha ${PH}?`,
    `Qual o motivo da divergência da senha ${PH}?`,
    'Qual a divergência em aberto mais antiga?'
  ].map(t => `<button type="button" data-q="${esc(t)}">${esc(t)}</button>`).join('');
}
renderAiEx();

$('aiEx')?.addEventListener('click', e => {
  const b = e.target.closest('button[data-q]');
  if(!b) return;
  const q = b.getAttribute('data-q'), inp = $('aiQ'), k = q.indexOf(PH);
  inp.value = q;
  if(k < 0){ aiAsk(); return; }
  inp.focus();
  inp.setSelectionRange(k, k + PH.length);
  $('aiOut').className = 'aiout';
  $('aiOut').textContent = `Digite o número da senha no lugar de ${PH} e clique em Perguntar.`;
});

$('aiGo')?.addEventListener('click', aiAsk);
$('aiQ')?.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); aiAsk(); } });

/* =====================================================================
   23. CAPTURA DE TELA
   O botão "Capturar tela" gera uma imagem (PNG) só das informações da aba aberta (sem cabeçalho, abas e filtros),
   e abre a prévia para salvar ou copiar (e colar no e-mail ou no Teams).
   Usa a biblioteca html-to-image, baixada só no primeiro clique (precisa de internet).
   ===================================================================== */
const LIB_CAPTURA = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js';
let CAPTURA = null; // { blob, url, nome } da última imagem gerada
function carregarLibCaptura(){ // baixa a biblioteca de captura uma vez só
  if(window.htmlToImage) return Promise.resolve();
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = LIB_CAPTURA; s.onload = ok;
    s.onerror = () => { s.remove(); erro(new Error('não foi possível baixar a ferramenta de captura (confira a internet)')); }; document.head.appendChild(s); });
}
// O que fica de fora da cópia (não aparece na imagem e deixaria a captura lenta): abas escondidas, listas de sugestões,
// opções não escolhidas das listas, linhas da tabela abaixo da área visível, os botões de captura e de gráficos e o quadro do banco.
function entraNaCaptura(n){
  if(n.nodeType !== 1) return true;
  if(n.id === 'btnCap' || n.tagName === 'DATALIST' || ['hidden', 'banco-pop', 'barra-graficos'].some(c => n.classList.contains(c))) return false;
  if(n.tagName === 'OPTION') return n.selected;
  if(n.tagName === 'OPTGROUP') return !!n.querySelector('option:checked');
  if(n.tagName === 'TR' && n.parentElement?.tagName === 'TBODY'){ const w = n.closest('.tab-wrap'); if(w && n.offsetTop > w.clientHeight) return false; } // a cópia sai com a tabela no começo
  return true;
}
async function gerarImagem(){ // imagem só da aba aberta (inteira, não só o que cabe na tela), com uma margem em volta
  const alvo = $('aba-' + abaAtual()), margem = 16;
  const opcoes = { pixelRatio: Math.min(2, window.devicePixelRatio || 1), filter: entraNaCaptura,
    width: alvo.offsetWidth + margem * 2, height: alvo.scrollHeight + margem * 2,
    style: { margin: '0', padding: margem + 'px', boxSizing: 'content-box' }, // sem a margem de centralização da página (deslocava a imagem)
    backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#ffffff',
    imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }; // imagem que não carregar vira um espaço vazio
  const tentativas = [opcoes, { ...opcoes, skipFonts: true }, // 2ª: sem embutir a fonte (usa a do sistema)
    { ...opcoes, skipFonts: true, filter: n => entraNaCaptura(n) && n.tagName !== 'IMG' }]; // 3ª: sem o logo (aberto direto do computador, o navegador não deixa ler a imagem)
  for(const [i, op] of tentativas.entries()){
    try{ const blob = await htmlToImage.toBlob(alvo, op); if(blob) return { blob, semLogo: i === 2 }; }
    catch(e){ if(i === tentativas.length - 1) throw new Error(e?.message || 'o navegador recusou montar a imagem'); }
  }
}
async function capturarTela(){
  const aba = abaAtual(), agora = new Date();
  fecharCaptura(); $('capTab').textContent = NOME_ABA[aba] || aba; $('capMsg').textContent = 'Gerando a imagem…';
  $('capSave').disabled = $('capCopy').disabled = true; $('dlgCaptura').showModal();
  try{
    await carregarLibCaptura();
    const { blob, semLogo } = await gerarImagem();
    const hora = String(agora.getHours()).padStart(2, '0') + 'h' + String(agora.getMinutes()).padStart(2, '0');
    CAPTURA = { blob, url: URL.createObjectURL(blob), nome: `senhas-divergentes-${aba}-${dataCampo(agora)}-${hora}.png` };
    $('capImg').src = CAPTURA.url; $('capSave').disabled = $('capCopy').disabled = false;
    $('capMsg').textContent = 'Pronto. Salve a imagem ou copie para colar (Ctrl+V) no e-mail ou no Teams.'
      + (semLogo ? ' (Abrindo o arquivo direto do computador, o logo fica de fora; no site publicado ele aparece.)' : '');
  } catch(e){ console.error(e); $('capMsg').textContent = 'Não foi possível gerar a imagem: ' + (e?.message || e) + '.'; }
}
async function copiarCaptura(){ // copiar imagem só funciona no site publicado (https), não abrindo o arquivo direto do computador
  if(!CAPTURA) return;
  if(!navigator.clipboard?.write || !window.ClipboardItem){ $('capMsg').textContent = 'Este navegador não deixa copiar imagens daqui. Use "Salvar imagem".'; return; }
  try{ await navigator.clipboard.write([new ClipboardItem({ 'image/png': CAPTURA.blob })]); $('capMsg').textContent = 'Imagem copiada. Cole com Ctrl+V no e-mail ou no Teams.'; }
  catch(e){ $('capMsg').textContent = 'O navegador não deixou copiar a imagem. Use "Salvar imagem".'; }
}
function fecharCaptura(){ // apaga a imagem anterior da memória
  if(CAPTURA?.url) URL.revokeObjectURL(CAPTURA.url);
  CAPTURA = null; $('capImg').removeAttribute('src');
}
$('btnCap').onclick = capturarTela;
$('capSave').onclick = () => { if(CAPTURA) baixar(CAPTURA.blob, CAPTURA.nome); };
$('capCopy').onclick = copiarCaptura;
$('capClose').onclick = () => $('dlgCaptura').close();
$('dlgCaptura').addEventListener('close', fecharCaptura);
