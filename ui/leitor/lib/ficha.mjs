// O que a pessoa mudou na ficha de um livro. Sem tela: a ficha.mjs usa e os testes conferem.

// Só os campos diferentes do que o livro já tem (só eles vão para o Vitral): assim o status automático
// de um PDF não vira escolha da pessoa sem querer. Sem livro (cadastro novo), o que foi preenchido.
export function mudancas(livro, campos) {
  const antes = (k) => {
    if (!livro) return k === 'status' ? campos.status : ''; // só o status escolhido não faz um livro novo
    if (k === 'status') return livro.tipo === 'fisico' ? livro.status : livro.statusFixo;
    return livro[k === 'titulo' ? 'nome' : k];
  };
  return Object.fromEntries(Object.entries(campos).filter(([k, v]) => String(v || '') !== String(antes(k) || '')));
}
