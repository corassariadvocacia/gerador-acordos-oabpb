import { lerTodos } from './Datastore.js';
import { podeExecutar } from './papeis.js';

export function contaAtual() {
  return Session.getActiveUser().getEmail().toLowerCase();
}

export function usuarioAtual() {
  const conta = contaAtual();
  const registros = lerTodos('UsuariosAutorizados');
  const encontrado = registros.find(
    (registro) =>
      String(registro.email).toLowerCase() === conta &&
      String(registro.ativo).toLowerCase() !== 'nao'
  );
  if (!encontrado) throw new Error('ACESSO_RESTRITO');
  return { email: conta, nome: encontrado.nome, papel: String(encontrado.papel).toLowerCase() };
}

export function exigirPermissao(acao) {
  const usuario = usuarioAtual();
  if (!podeExecutar(usuario.papel, acao)) throw new Error('PERMISSAO_NEGADA');
  return usuario;
}
