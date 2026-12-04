const telaAuth = document.getElementById('tela-auth-familia');
const painelApp = document.getElementById('painel-familia-app');
const tabLogin = document.getElementById('tab-login');
const tabCadastro = document.getElementById('tab-cadastro');
const formLogin = document.getElementById('form-login');
const formCadastro = document.getElementById('form-cadastro');
const infoUsuarioLogado = document.getElementById('info-usuario-logado');

const selectIdosoFamilia = document.getElementById('select-idoso-familia');
const kpiNomeIdoso = document.getElementById('kpi-nome-idoso');
const kpiEnteQuerido = document.getElementById('kpi-ente-querido');
const kpiPinIdoso = document.getElementById('kpi-pin-idoso');
const btnTogglePin = document.getElementById('btn-toggle-pin');
const kpiTotalMemorias = document.getElementById('kpi-total-memorias');
const kpiPlanoIdoso = document.getElementById('kpi-plano-idoso');
const boxUpgradePlano = document.getElementById('box-upgrade-plano');
const kpiStatusVoz = document.getElementById('kpi-status-voz');
const kpiDetalheVoz = document.getElementById('kpi-detalhe-voz');
const listaMemorias = document.getElementById('lista-memorias');
const listaSessoes = document.getElementById('lista-sessoes');
const toast = document.getElementById('toast');

const TAMANHO_MAX_VOZ = 15 * 1024 * 1024;

let tokenAtual = localStorage.getItem('ecos_token') || '';
let usuarioAtual = null;
let idososCache = [];
let pinVisivel = false;

// Escapa qualquer texto vindo de usuarios antes de inserir em innerHTML.
function esc(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mostrarToast(mensagem) {
  toast.textContent = mensagem;
  toast.style.display = 'block';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3800);
}

function headersAuth() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${tokenAtual}`
  };
}

async function requisitar(url, opcoes = {}) {
  const res = await fetch(url, opcoes);
  let dados = null;
  try { dados = await res.json(); } catch { dados = null; }
  if (res.status === 401 && tokenAtual) {
    localStorage.removeItem('ecos_token');
    tokenAtual = '';
    painelApp.classList.add('oculto');
    telaAuth.classList.remove('oculto');
    mostrarToast('Sua sessão expirou. Entre novamente.');
  }
  return { ok: res.ok, status: res.status, dados };
}

tabLogin.addEventListener('click', () => {
  tabLogin.classList.add('ativa');
  tabCadastro.classList.remove('ativa');
  formLogin.classList.remove('oculto');
  formCadastro.classList.add('oculto');
});

tabCadastro.addEventListener('click', () => {
  tabCadastro.classList.add('ativa');
  tabLogin.classList.remove('ativa');
  formCadastro.classList.remove('oculto');
  formLogin.classList.add('oculto');
});

btnTogglePin.addEventListener('click', () => {
  pinVisivel = !pinVisivel;
  const idoso = idososCache.find(i => String(i.id) === String(selectIdosoFamilia.value));
  if (!idoso) return;
  kpiPinIdoso.textContent = pinVisivel ? idoso.codigo_acesso : '••••';
  btnTogglePin.textContent = pinVisivel ? 'Ocultar PIN' : 'Mostrar PIN';
});

async function iniciarSessaoPainel(token, usuario) {
  tokenAtual = token;
  usuarioAtual = usuario;
  localStorage.setItem('ecos_token', token);
  telaAuth.classList.add('oculto');
  painelApp.classList.remove('oculto');
  const tipo = usuario.perfil === 'cuidador_b2b' ? 'Conta Institucional B2B' : 'Conta Familiar';
  infoUsuarioLogado.textContent = `| ${usuario.nome} (${tipo})`;
  await carregarDadosPainel();
}

formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const senha = document.getElementById('login-senha').value;
  const r = await requisitar('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha })
  });
  if (!r.ok) {
    mostrarToast(r.dados?.erro || 'Falha no login.');
    return;
  }
  await iniciarSessaoPainel(r.dados.token, r.dados.usuario);
});

formCadastro.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = document.getElementById('cad-nome').value.trim();
  const email = document.getElementById('cad-email').value.trim();
  const senha = document.getElementById('cad-senha').value;
  const r = await requisitar('/api/auth/cadastro', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome, email, senha })
  });
  if (!r.ok) {
    mostrarToast(r.dados?.erro || 'Erro ao criar conta.');
    return;
  }
  mostrarToast('Conta criada com sucesso.');
  await iniciarSessaoPainel(r.dados.token, r.dados.usuario);
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: headersAuth() });
  localStorage.removeItem('ecos_token');
  tokenAtual = '';
  usuarioAtual = null;
  painelApp.classList.add('oculto');
  telaAuth.classList.remove('oculto');
});

async function carregarDadosPainel() {
  const r = await requisitar('/api/idosos', { headers: headersAuth() });
  if (!r.ok) return;
  idososCache = r.dados;

  const selecionadoAnterior = selectIdosoFamilia.value;
  selectIdosoFamilia.innerHTML = '';

  if (idososCache.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Nenhum idoso cadastrado ainda';
    selectIdosoFamilia.appendChild(opt);
    kpiNomeIdoso.textContent = 'Sem perfil';
    kpiEnteQuerido.textContent = 'Cadastre um idoso abaixo';
    kpiPinIdoso.textContent = '••••';
    kpiTotalMemorias.textContent = '0';
    boxUpgradePlano.innerHTML = '';
    listaMemorias.innerHTML = '<p style="color:#64748b;">Cadastre o primeiro idoso para iniciar.</p>';
    listaSessoes.innerHTML = '<p style="color:#64748b;">Nenhuma sessão registrada.</p>';
    return;
  }

  idososCache.forEach(idoso => {
    const opt = document.createElement('option');
    opt.value = idoso.id;
    opt.textContent = `${idoso.nome} (${idoso.ente_querido})`;
    selectIdosoFamilia.appendChild(opt);
  });

  if (selecionadoAnterior && idososCache.some(i => String(i.id) === String(selecionadoAnterior))) {
    selectIdosoFamilia.value = selecionadoAnterior;
  }

  await atualizarDetalhesIdoso();
}

async function atualizarDetalhesIdoso() {
  const idosoId = selectIdosoFamilia.value;
  const idoso = idososCache.find(i => String(i.id) === String(idosoId));
  if (!idoso) return;

  pinVisivel = false;
  kpiNomeIdoso.textContent = idoso.nome;
  kpiEnteQuerido.textContent = `Ente querido: ${idoso.ente_querido} (${idoso.parentesco})`;
  kpiPinIdoso.textContent = '••••';
  btnTogglePin.textContent = 'Mostrar PIN';

  const limiteTxt = idoso.plano === 'freemium'
    ? `Plano: FREEMIUM (${Number(idoso.minutos_usados).toFixed(1)}/${idoso.limiteMinutos} min)`
    : `Plano: ${idoso.plano.toUpperCase()}`;
  kpiPlanoIdoso.textContent = limiteTxt;

  if (idoso.plano === 'freemium') {
    boxUpgradePlano.innerHTML = '<button type="button" id="btn-upgrade-premium" class="btn-secundario">Ativar Premium (R$ 39,90/mês)</button>';
    document.getElementById('btn-upgrade-premium').addEventListener('click', async () => {
      const r = await requisitar(`/api/idosos/${idoso.id}/plano`, {
        method: 'PATCH',
        headers: headersAuth(),
        body: JSON.stringify({ plano: 'premium' })
      });
      mostrarToast(r.ok ? (r.dados.aviso || 'Plano atualizado.') : (r.dados?.erro || 'Erro ao alterar plano.'));
      await carregarDadosPainel();
    });
  } else {
    boxUpgradePlano.innerHTML = '';
  }

  if (idoso.plano === 'freemium') {
    kpiStatusVoz.textContent = 'Plano gratuito';
    kpiDetalheVoz.textContent = 'Clonagem disponível no Premium';
  } else if (idoso.perfilVocal) {
    kpiStatusVoz.textContent = 'Amostra recebida';
    kpiDetalheVoz.textContent = `${idoso.perfilVocal.nome_arquivo} — clonagem aguarda provedor de voz`;
  } else {
    kpiStatusVoz.textContent = 'Voz do dispositivo';
    kpiDetalheVoz.textContent = 'Sem amostra enviada';
  }

  const [rMem, rSes] = await Promise.all([
    requisitar(`/api/idosos/${idoso.id}/memorias`, { headers: headersAuth() }),
    requisitar(`/api/idosos/${idoso.id}/sessoes`, { headers: headersAuth() })
  ]);

  const memorias = rMem.ok ? rMem.dados : [];
  const sessoes = rSes.ok ? rSes.dados : [];

  kpiTotalMemorias.textContent = idoso.plano === 'freemium' ? `${memorias.length}/5` : memorias.length;

  listaMemorias.innerHTML = memorias.length
    ? memorias.map(m => `
        <div class="item-lista">
          <div class="item-lista-topo">
            <strong>${esc(m.titulo)}</strong>
            <div>
              <span class="status-emocao">${esc(m.categoria)}</span>
              <button type="button" class="btn-remover-mini" data-mem-id="${esc(m.id)}">Excluir</button>
            </div>
          </div>
          <p style="font-size:0.92rem; color:#334155;">${esc(m.conteudo)}</p>
        </div>
      `).join('')
    : '<p style="color:#64748b;">Nenhuma memória cadastrada para este idoso.</p>';

  document.querySelectorAll('.btn-remover-mini').forEach(btn => {
    btn.addEventListener('click', async () => {
      const r = await requisitar(`/api/idosos/${idoso.id}/memorias/${btn.dataset.memId}`, {
        method: 'DELETE',
        headers: headersAuth()
      });
      mostrarToast(r.ok ? 'Memória removida.' : (r.dados?.erro || 'Erro ao remover.'));
      await atualizarDetalhesIdoso();
    });
  });

  listaSessoes.innerHTML = sessoes.length
    ? sessoes.map(s => `
        <div class="item-lista">
          <div class="item-lista-topo">
            <strong>Idoso: "${esc(s.fala_idoso)}"</strong>
            <span class="status-emocao">${esc(s.emocao_detectada)}</span>
          </div>
          <p style="font-size:0.88rem; color:#334155;"><strong>ECOs:</strong> ${esc(s.resposta_ia)}</p>
        </div>
      `).join('')
    : '<p style="color:#64748b;">Nenhuma conversa registrada ainda.</p>';
}

selectIdosoFamilia.addEventListener('change', atualizarDetalhesIdoso);

document.getElementById('form-novo-idoso').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = document.getElementById('novo-idoso-nome').value.trim();
  const idade = document.getElementById('novo-idoso-idade').value;
  const enteQuerido = document.getElementById('novo-idoso-ente').value.trim();
  const parentesco = document.getElementById('novo-idoso-parentesco').value.trim();
  const plano = document.getElementById('novo-idoso-plano').value;

  const r = await requisitar('/api/idosos', {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({ nome, idade, enteQuerido, parentesco, plano })
  });

  if (r.ok) {
    e.target.reset();
    mostrarToast(`Perfil criado! PIN gerado: ${r.dados.codigo_acesso}`);
    await carregarDadosPainel();
    selectIdosoFamilia.value = r.dados.id;
    await atualizarDetalhesIdoso();
  } else {
    mostrarToast(r.dados?.erro || 'Erro ao criar perfil.');
  }
});

document.getElementById('form-memoria').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;

  const titulo = document.getElementById('memoria-titulo').value.trim();
  const categoria = document.getElementById('memoria-categoria').value;
  const conteudo = document.getElementById('memoria-conteudo').value.trim();

  const r = await requisitar(`/api/idosos/${idosoId}/memorias`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({ titulo, categoria, conteudo })
  });

  if (r.ok) {
    e.target.reset();
    mostrarToast('Memória afetiva salva e criptografada.');
    await atualizarDetalhesIdoso();
  } else {
    mostrarToast(r.dados?.erro || 'Erro ao salvar memória.');
  }
});

function lerArquivoComoBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
    leitor.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

document.getElementById('form-voz').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;

  const inputArquivo = document.getElementById('arquivo-voz');
  const consentimentoLgpd = document.getElementById('check-lgpd').checked;
  const arquivo = inputArquivo.files[0];
  if (!arquivo) return;

  if (arquivo.size > TAMANHO_MAX_VOZ) {
    mostrarToast('O arquivo excede o limite de 15 MB.');
    return;
  }

  const tipoMidia = arquivo.type.startsWith('video/') ? 'video' : 'audio';
  const conteudoBase64 = await lerArquivoComoBase64(arquivo);

  const r = await requisitar(`/api/idosos/${idosoId}/voz`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({ nomeArquivo: arquivo.name, tipoMidia, consentimentoLgpd, conteudoBase64 })
  });

  if (r.ok) {
    e.target.reset();
    mostrarToast('Amostra registrada (demonstração: o arquivo não é guardado nesta versão).');
    await carregarDadosPainel();
  } else {
    mostrarToast(r.dados?.erro || 'Erro ao processar amostra.');
  }
});

document.getElementById('btn-esquecimento').addEventListener('click', async () => {
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;
  const nome = idososCache.find(i => String(i.id) === String(idosoId))?.nome || 'este idoso';
  if (!confirm(`Apagar definitivamente o perfil de ${nome}, suas memórias, conversas e amostras de voz? Esta ação não pode ser desfeita.`)) {
    return;
  }

  const r = await requisitar(`/api/idosos/${idosoId}/esquecimento`, {
    method: 'DELETE',
    headers: headersAuth()
  });

  mostrarToast(r.ok ? r.dados.mensagem : (r.dados?.erro || 'Erro ao executar exclusão.'));
  await carregarDadosPainel();
});

async function verificarSessaoSalva() {
  if (!tokenAtual) return;
  const r = await requisitar('/api/auth/me', { headers: headersAuth() });
  if (r.ok) {
    await iniciarSessaoPainel(tokenAtual, r.dados.usuario);
  } else {
    localStorage.removeItem('ecos_token');
    tokenAtual = '';
  }
}

verificarSessaoSalva();
