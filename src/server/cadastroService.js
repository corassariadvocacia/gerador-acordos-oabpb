// Integracao com o Cadastro da Advocacia (TOTVS cs-protheus): busca o CPF pela inscricao.
// Reconstruido em 29/11/2026 a partir do bundle publicado 1.0.16 (fonte original ficou no DESK-JUR04).
const API_CADASTRO = 'https://services-totvs.oab.org.br/cs-protheus';
const CHAVE_USUARIO = 'CADASTRO_USUARIO';
const CHAVE_SENHA = 'CADASTRO_SENHA';
const CHAVE_TOKEN = 'cadastro_token';
const TOKEN_TTL_S = 40 * 60;

function soDigitos(valor) {
  return String(valor === undefined || valor === null ? '' : valor).replace(/\D/g, '');
}

function partesInscricao(oab) {
  const texto = String(oab || '').trim().toUpperCase();
  const m = texto.match(/^([\d.\s]+)\s*-?\s*([A-Z]?)$/);
  if (!m) return { numero: soDigitos(texto), letra: '' };
  return { numero: soDigitos(m[1]), letra: m[2] || '' };
}

function mascararCpf(cpf) {
  const d = soDigitos(cpf);
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '';
}

function escolherRegistro(lista, oab) {
  const { numero, letra } = partesInscricao(oab);
  if (!numero) throw new Error('CADASTRO_INSCRICAO_INVALIDA');
  const itens = (Array.isArray(lista) ? lista : []).filter((item) => item && typeof item === 'object');
  let candidatos = itens.filter((item) => partesInscricao(item.inscricao).numero === numero);
  if (letra) candidatos = candidatos.filter((item) => partesInscricao(item.inscricao).letra === letra);
  else if (candidatos.length > 1) {
    const semLetra = candidatos.filter((item) => !partesInscricao(item.inscricao).letra);
    if (semLetra.length) candidatos = semLetra;
  }
  if (!candidatos.length) throw new Error(`CADASTRO_NAO_LOCALIZADO: inscricao ${numero}${letra ? '-' + letra : ''} nao encontrada no Cadastro da Advocacia`);
  if (candidatos.length > 1) throw new Error(`CADASTRO_AMBIGUO: mais de um registro para a inscricao ${numero}; informe o CPF`);
  return candidatos[0];
}

function tokenDaResposta(resposta) {
  if (!resposta || typeof resposta !== 'object') return '';
  const dados = resposta.data && typeof resposta.data === 'object' ? resposta.data : {};
  return String(resposta.access_token || resposta.accessToken || resposta.token || dados.access_token || dados.accessToken || dados.token || '');
}

function propriedades() {
  return PropertiesService.getScriptProperties();
}

function credencial() {
  const p = propriedades();
  const usuario = p.getProperty(CHAVE_USUARIO);
  const senha = p.getProperty(CHAVE_SENHA);
  if (!usuario || !senha) {
    throw new Error('CADASTRO_SEM_CREDENCIAL: o administrador precisa cadastrar o acesso ao Cadastro da Advocacia em Administracao');
  }
  return { usuario, senha };
}

function obterToken(renovar) {
  const cache = CacheService.getScriptCache();
  if (!renovar) {
    const guardado = cache.get(CHAVE_TOKEN);
    if (guardado) return guardado;
  }
  const { usuario, senha } = credencial();
  const r = UrlFetchApp.fetch(`${API_CADASTRO}/user/login`, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ user: usuario, pass: senha }),
    muteHttpExceptions: true
  });
  const codigo = r.getResponseCode();
  if (codigo !== 200) throw new Error(`CADASTRO_LOGIN_FALHOU: HTTP ${codigo}`);
  let corpo = null;
  try {
    corpo = JSON.parse(r.getContentText());
  } catch (erro) {
    throw new Error('CADASTRO_LOGIN_RESPOSTA_INVALIDA');
  }
  const token = tokenDaResposta(corpo);
  if (!token) throw new Error('CADASTRO_LOGIN_SEM_TOKEN');
  cache.put(CHAVE_TOKEN, token, TOKEN_TTL_S);
  return token;
}

function pesquisar(numero, renovar) {
  const url = `${API_CADASTRO}/pesquisa?nome=&cpf=&inscricao=${encodeURIComponent(numero)}&tipo=&incluirFotos=false&index=1`;
  const r = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: `Bearer ${obterToken(renovar)}`, Accept: 'application/json' },
    muteHttpExceptions: true
  });
  const codigo = r.getResponseCode();
  if ((codigo === 401 || codigo === 403) && !renovar) return pesquisar(numero, true);
  if (codigo !== 200) throw new Error(`CADASTRO_PESQUISA_FALHOU: HTTP ${codigo}`);
  const corpo = JSON.parse(r.getContentText() || '[]');
  if (Array.isArray(corpo)) return corpo;
  return corpo.items || corpo.data || corpo.result || [];
}

export function buscarCadastroPorOab(oab) {
  const { numero } = partesInscricao(oab);
  if (!numero) throw new Error('CADASTRO_INSCRICAO_INVALIDA');
  const registro = escolherRegistro(pesquisar(numero, false), oab);
  const cpf = soDigitos(registro.cpf);
  if (cpf.length !== 11) throw new Error('CADASTRO_SEM_CPF: o registro do Cadastro da Advocacia nao traz CPF valido');
  return { cpf, nome: String(registro.nome || ''), situacao: String(registro.situacao || ''), inscricao: String(registro.inscricao || '') };
}

// 1.0.17: nome e contatos para o preenchimento vindo da Central. Os nomes de campo da API variam;
// a leitura e tolerante e devolve vazio no que nao achar (vira aviso na tela, nunca palpite).
function primeiroTexto(registro, padrao, valido) {
  for (const [chave, valor] of Object.entries(registro || {})) {
    if (!padrao.test(chave)) continue;
    if (typeof valor === 'string' && valor.trim() && (!valido || valido(valor))) return valor.trim();
  }
  return '';
}

export function enderecoDoRegistro(registro) {
  const r = registro || {};
  const objeto = Object.entries(r).find(([k, v]) => /endere/i.test(k) && v && typeof v === 'object' && !Array.isArray(v));
  const fonte = objeto ? objeto[1] : r;
  const pegar = (re) => primeiroTexto(fonte, re);
  const partes = [
    [pegar(/^(logradouro|rua|endereco|enderecoresidencial|endereco_residencial)$/i), pegar(/^(numero|num|nro)$/i)].filter(Boolean).join(', '),
    pegar(/^complemento$/i), pegar(/^bairro$/i),
    [pegar(/^(cidade|municipio)$/i), pegar(/^(uf|estado)$/i)].filter(Boolean).join('/'),
    pegar(/^cep$/i) ? 'CEP ' + pegar(/^cep$/i) : ''
  ].filter(Boolean);
  if (partes.length >= 3) return partes.join(', ');
  return typeof r.endereco === 'string' ? r.endereco.trim() : '';
}

export function contatosDoRegistro(registro) {
  return {
    email: primeiroTexto(registro, /e-?mail/i, (v) => v.includes('@')),
    telefone: primeiroTexto(registro, /celular|whats|telefone|fone/i, (v) => soDigitos(v).length >= 10),
    endereco: enderecoDoRegistro(registro)
  };
}

export function registroCadastroPorOab(oab) {
  const { numero } = partesInscricao(oab);
  if (!numero) throw new Error('CADASTRO_INSCRICAO_INVALIDA');
  const registro = escolherRegistro(pesquisar(numero, false), oab);
  return { nome: String(registro.nome || ''), situacao: String(registro.situacao || ''),
    inscricao: String(registro.inscricao || ''), ...contatosDoRegistro(registro) };
}

export function consultarCadastroMascarado(oab) {
  const r = buscarCadastroPorOab(oab);
  return { nome: r.nome, situacao: r.situacao, inscricao: r.inscricao, cpfMascarado: mascararCpf(r.cpf) };
}

export function definirCredencialCadastro(usuario, senha) {
  const u = String(usuario || '').trim();
  const s = String(senha || '');
  if (!u || !s) throw new Error('CADASTRO_CREDENCIAL_INCOMPLETA: informe usuario e senha');
  propriedades().setProperties({ [CHAVE_USUARIO]: u, [CHAVE_SENHA]: s });
  CacheService.getScriptCache().remove(CHAVE_TOKEN);
  return statusCredencialCadastro();
}

export function statusCredencialCadastro() {
  const p = propriedades();
  const usuario = p.getProperty(CHAVE_USUARIO) || '';
  return { configurada: Boolean(usuario && p.getProperty(CHAVE_SENHA)), usuario: usuario ? usuario.slice(0, 3) + '***' : '' };
}

export function completarCpfPeloCadastro(dados) {
  if (soDigitos(dados && dados.cpf).length === 11 || !(dados && dados.oab)) return dados;
  const encontrado = buscarCadastroPorOab(dados.oab);
  const c = encontrado.cpf;
  const cpf = `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
  return { ...dados, cpf, cpfOrigem: 'cadastro_advocacia' };
}

