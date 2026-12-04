/*
 * ECOs - versao GitHub Pages (sem servidor).
 * Responde as chamadas fetch('/api/...') dentro do navegador, com a mesma forma de resposta do servidor.
 * Os dados ficam somente neste navegador (localStorage).
 */
(function () {
  'use strict';

  const CHAVE_DB = 'ecos_local_db_v1';
  const CHAVE_SESSOES = 'ecos_local_sessoes_v1';
  const DUR_FAMILIA = 12 * 60 * 60 * 1000;
  const DUR_IDOSO = 4 * 60 * 60 * 1000;
  const LIMITE_MINUTOS = 15;
  const LIMITE_MEMORIAS = 5;
  const LIMITE_B2B = 15;
  const MAX_BYTES = 15 * 1024 * 1024;
  const CATEGORIAS = ['afetiva', 'cotidiano', 'marcante'];
  const PLANOS = ['freemium', 'premium'];

  function criarApi(storage, subtle, cryptoRand) {
    const hex = bytes => Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');

    async function sha256(valor) {
      const buf = await subtle.digest('SHA-256', new TextEncoder().encode(String(valor)));
      return hex(new Uint8Array(buf));
    }

    function gerarToken() {
      const b = new Uint8Array(32);
      cryptoRand.getRandomValues(b);
      return hex(b);
    }

    function texto(valor, max) {
      return typeof valor === 'string' ? valor.trim().slice(0, max) : '';
    }

    function resp(status, corpo) {
      return new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    const erro = (status, mensagem) => resp(status, { erro: mensagem });

    function salvar(db) {
      storage.setItem(CHAVE_DB, JSON.stringify(db));
    }

    async function carregarDb() {
      let db = null;
      try { db = JSON.parse(storage.getItem(CHAVE_DB)); } catch (e) { db = null; }
      if (db) return db;

      const senhaHash = await sha256('123456');
      const agora = new Date().toISOString();
      db = {
        seq: 100,
        familiares: [
          { id: 1, nome: 'Iara Matias', email: 'familia@ecos.com.br', senha_hash: senhaHash, perfil: 'familiar' },
          { id: 2, nome: 'Dra. Camila Souza (ILPI Vida Plena)', email: 'clinica@ecos.com.br', senha_hash: senhaHash, perfil: 'cuidador_b2b' }
        ],
        idosos: [
          { id: 1, familiar_id: 1, nome: 'Dona Helena', idade: 78, codigo_acesso: '1020', ente_querido: 'Seu Antônio', parentesco: 'Esposo', plano: 'premium', minutos_usados: 0, criado_em: agora },
          { id: 2, familiar_id: 1, nome: 'Seu Joaquim', idade: 84, codigo_acesso: '3040', ente_querido: 'Dona Clara', parentesco: 'Esposa', plano: 'freemium', minutos_usados: 0, criado_em: agora },
          { id: 3, familiar_id: 2, nome: 'Dona Tereza', idade: 81, codigo_acesso: '5060', ente_querido: 'Mariana', parentesco: 'Filha', plano: 'b2b', minutos_usados: 0, criado_em: agora }
        ],
        memorias: [
          { id: 1, idoso_id: 1, titulo: 'Nossas tardes na Orla de Atalaia', conteudo: 'Tomávamos água de coco vendo o pôr do sol em Aracaju enquanto ouvíamos Luiz Gonzaga.', categoria: 'afetiva', criado_em: agora },
          { id: 2, idoso_id: 1, titulo: 'O jardim de rosas da varanda', conteudo: 'Você cuidava das rosas todas as manhãs com o regador azul antes do café com bolo de milho.', categoria: 'cotidiano', criado_em: agora },
          { id: 3, idoso_id: 2, titulo: 'Pescaria no Rio São Francisco', conteudo: 'Saíamos bem cedo de barco em Piranhas e voltávamos para almoçar peixada fresca.', categoria: 'afetiva', criado_em: agora },
          { id: 4, idoso_id: 3, titulo: 'Formatura na praça', conteudo: 'Você me deu um abraço apertado e disse que tinha muito orgulho da nossa família.', categoria: 'marcante', criado_em: agora }
        ],
        amostras: [],
        sessoes: []
      };
      salvar(db);
      return db;
    }

    function proximoId(db) {
      db.seq += 1;
      return db.seq;
    }

    // ---------- Sessoes ----------
    function lerSessoes() {
      try { return JSON.parse(storage.getItem(CHAVE_SESSOES)) || {}; } catch (e) { return {}; }
    }

    function gravarSessoes(s) {
      storage.setItem(CHAVE_SESSOES, JSON.stringify(s));
    }

    function criarSessao(dados, duracaoMs) {
      const s = lerSessoes();
      const token = gerarToken();
      s[token] = { ...dados, expiraEm: Date.now() + duracaoMs };
      gravarSessoes(s);
      return token;
    }

    function tokenDoPedido(opts) {
      const h = opts.headers || {};
      const valor = typeof h.get === 'function' ? h.get('Authorization') : (h.Authorization || h.authorization || '');
      return valor && valor.startsWith('Bearer ') ? valor.slice(7) : null;
    }

    function sessaoDoPedido(opts) {
      const token = tokenDoPedido(opts);
      if (!token) return null;
      const s = lerSessoes();
      const sessao = s[token];
      if (!sessao) return null;
      if (Date.now() > sessao.expiraEm) {
        delete s[token];
        gravarSessoes(s);
        return null;
      }
      return sessao;
    }

    function encerrarSessao(opts) {
      const token = tokenDoPedido(opts);
      if (!token) return;
      const s = lerSessoes();
      delete s[token];
      gravarSessoes(s);
    }

    const ehFamilia = s => Boolean(s) && s.perfil !== 'idoso';

    function idosoDoDono(db, idosoId, s) {
      if (!ehFamilia(s)) return null;
      return db.idosos.find(i => i.id === idosoId && i.familiar_id === s.id) || null;
    }

    function ultimaAmostra(db, idosoId) {
      const lista = db.amostras.filter(a => a.idoso_id === idosoId);
      if (!lista.length) return null;
      const a = lista[lista.length - 1];
      return { id: a.id, nome_arquivo: a.nome_arquivo, tipo_midia: a.tipo_midia, status_modelo: a.status_modelo, criado_em: a.consentido_em };
    }

    function pinLivre(db) {
      for (let t = 0; t < 100; t++) {
        const n = new Uint32Array(1);
        cryptoRand.getRandomValues(n);
        const pin = String(1000 + (n[0] % 9000));
        if (!db.idosos.some(i => i.codigo_acesso === pin)) return pin;
      }
      return null;
    }

    // ---------- Assistente simulado (regras, igual ao servidor) ----------
    function analisarEmocao(fala) {
      const t = (fala || '').toLowerCase();
      if (['cadê', 'cade', 'onde está', 'onde esta', 'procurando', 'sumiu', 'perdido', 'quando volta'].some(p => t.includes(p))) return 'desorientacao';
      if (['saudade', 'triste', 'sozinho', 'sozinha', 'chorando', 'medo', 'morreu', 'partiu', 'falta'].some(p => t.includes(p))) return 'luto_ansiedade';
      return 'acolhimento';
    }

    function selecionarMemoria(fala, memorias) {
      if (!memorias.length) return null;
      const palavras = (fala || '').toLowerCase().split(/\W+/).filter(p => p.length > 3);
      for (const m of memorias) {
        const alvo = (m.titulo + ' ' + m.conteudo).toLowerCase();
        if (palavras.some(p => alvo.includes(p))) return m;
      }
      return memorias[Math.floor(Math.random() * memorias.length)];
    }

    function gerarResposta(nomeIdoso, enteQuerido, fala, memorias) {
      const emocao = analisarEmocao(fala);
      const mem = selecionarMemoria(fala, memorias);
      const trecho = mem ? `Lembra de ${mem.titulo}? ${mem.conteudo}` : 'Lembra das nossas tardes tranquilas conversando e tomando café juntos?';
      let validacao = `Oi, ${nomeIdoso}, meu bem. Aqui é ${enteQuerido}, que alegria ouvir sua voz.`;
      if (emocao === 'desorientacao') {
        validacao = `Calma, ${nomeIdoso}, respira fundo comigo. Eu estou aqui pertinho cuidando de você, não precisa ter pressa nem preocupação.`;
      } else if (emocao === 'luto_ansiedade') {
        validacao = `Eu sei que o coração aperta de saudade às vezes, ${nomeIdoso}, mas o nosso amor e as nossas lembranças continuam vivos aqui com você.`;
      }
      return {
        texto: `${validacao} ${trecho} Me conta o que você mais gostava naquele momento.`,
        emocao,
        memoriaReferenciada: mem ? mem.titulo : 'Lembrança afetiva geral'
      };
    }

    // ---------- Rotas ----------
    async function api(url, opts) {
      opts = opts || {};
      const metodo = (opts.method || 'GET').toUpperCase();
      const caminho = new URL(url, 'http://local.invalid').pathname;

      let dados = {};
      if (opts.body) {
        try { dados = JSON.parse(opts.body); } catch (e) { return erro(400, 'JSON invalido.'); }
      }

      const db = await carregarDb();
      const m = re => caminho.match(re);
      let r;

      if (caminho === '/api/auth/login' && metodo === 'POST') {
        const email = texto(dados.email, 254).toLowerCase();
        const user = db.familiares.find(f => f.email === email);
        const ok = user && user.senha_hash === await sha256(String(dados.senha || ''));
        if (!ok) return erro(401, 'E-mail ou senha incorretos.');
        const usuario = { id: user.id, nome: user.nome, email: user.email, perfil: user.perfil };
        return resp(200, { token: criarSessao(usuario, DUR_FAMILIA), usuario });
      }

      if (caminho === '/api/auth/cadastro' && metodo === 'POST') {
        const nome = texto(dados.nome, 120);
        const email = texto(dados.email, 254).toLowerCase();
        const senha = String(dados.senha || '');
        if (!nome || !email || !senha) return erro(400, 'Nome, e-mail e senha sao obrigatorios.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erro(400, 'Informe um e-mail valido.');
        if (senha.length < 8) return erro(400, 'A senha deve ter no minimo 8 caracteres.');
        if (db.familiares.some(f => f.email === email)) return erro(409, 'Nao foi possivel concluir o cadastro com este e-mail.');
        const novo = { id: proximoId(db), nome, email, senha_hash: await sha256(senha), perfil: 'familiar' };
        db.familiares.push(novo);
        salvar(db);
        const usuario = { id: novo.id, nome, email, perfil: 'familiar' };
        return resp(201, { token: criarSessao(usuario, DUR_FAMILIA), usuario });
      }

      const s = sessaoDoPedido(opts);

      if (caminho === '/api/auth/me' && metodo === 'GET') {
        if (!s) return erro(401, 'Sessao expirada ou nao autenticada.');
        return resp(200, { usuario: { id: s.id, nome: s.nome, email: s.email, perfil: s.perfil } });
      }

      if (caminho === '/api/auth/logout' && metodo === 'POST') {
        encerrarSessao(opts);
        return resp(200, { mensagem: 'Sessao encerrada.' });
      }

      if (caminho === '/api/idoso/acesso' && metodo === 'POST') {
        const codigo = texto(String(dados.codigoAcesso || ''), 4);
        const idoso = /^\d{4}$/.test(codigo) ? db.idosos.find(i => i.codigo_acesso === codigo) : null;
        if (!idoso) return erro(404, 'Codigo PIN nao encontrado. Verifique com seu familiar.');
        const token = criarSessao({ id: null, idosoId: idoso.id, nome: idoso.nome, perfil: 'idoso' }, DUR_IDOSO);
        return resp(200, {
          token,
          idoso: { id: idoso.id, nome: idoso.nome, enteQuerido: idoso.ente_querido, parentesco: idoso.parentesco, plano: idoso.plano, vozClonadaAtiva: false }
        });
      }

      if (caminho === '/api/idosos' && metodo === 'GET') {
        if (!ehFamilia(s)) return erro(401, 'Autenticacao obrigatoria para listar perfis.');
        const lista = db.idosos
          .filter(i => i.familiar_id === s.id)
          .sort((a, b) => a.id - b.id)
          .map(i => ({
            ...i,
            limiteMinutos: i.plano === 'freemium' ? LIMITE_MINUTOS : null,
            limiteMemorias: i.plano === 'freemium' ? LIMITE_MEMORIAS : null,
            perfilVocal: ultimaAmostra(db, i.id)
          }));
        return resp(200, lista);
      }

      if (caminho === '/api/idosos' && metodo === 'POST') {
        if (!ehFamilia(s)) return erro(401, 'Autenticacao obrigatoria para cadastrar idoso.');
        const nome = texto(dados.nome, 120);
        const enteQuerido = texto(dados.enteQuerido, 120);
        const parentesco = texto(dados.parentesco, 60);
        if (!nome || !enteQuerido || !parentesco) return erro(400, 'Nome do idoso, ente querido e parentesco sao obrigatorios.');
        const idade = Number(dados.idade);
        if (!Number.isInteger(idade) || idade < 50 || idade > 120) return erro(400, 'A idade deve estar entre 50 e 120 anos.');
        if (s.perfil === 'cuidador_b2b') {
          const total = db.idosos.filter(i => i.familiar_id === s.id).length;
          if (total >= LIMITE_B2B) return erro(403, `Limite de ${LIMITE_B2B} residentes do pacote institucional B2B atingido.`);
        }
        let pin;
        if (dados.codigoAcesso !== undefined && dados.codigoAcesso !== '') {
          if (!/^\d{4}$/.test(String(dados.codigoAcesso))) return erro(400, 'O PIN deve ter 4 digitos.');
          pin = String(dados.codigoAcesso);
          if (db.idosos.some(i => i.codigo_acesso === pin)) return erro(409, 'Este PIN ja esta em uso. Escolha outro.');
        } else {
          pin = pinLivre(db);
          if (!pin) return erro(409, 'Nao foi possivel gerar um PIN livre.');
        }
        const plano = s.perfil === 'cuidador_b2b' ? 'b2b' : (PLANOS.includes(dados.plano) ? dados.plano : 'freemium');
        const novo = {
          id: proximoId(db), familiar_id: s.id, nome, idade, codigo_acesso: pin,
          ente_querido: enteQuerido, parentesco, plano, minutos_usados: 0, criado_em: new Date().toISOString()
        };
        db.idosos.push(novo);
        salvar(db);
        return resp(201, novo);
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/plano$/)) && metodo === 'PATCH') {
        const idoso = idosoDoDono(db, Number(r[1]), s);
        if (!idoso) return erro(404, 'Idoso nao encontrado.');
        if (!PLANOS.includes(dados.plano)) return erro(400, 'Plano invalido. Use "freemium" ou "premium".');
        idoso.plano = dados.plano;
        salvar(db);
        return resp(200, { ...idoso, aviso: 'Versao de demonstracao: a alteracao de plano nao passa por pagamento.' });
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/memorias$/))) {
        const idosoId = Number(r[1]);
        const idoso = idosoDoDono(db, idosoId, s);
        if (!idoso) return erro(404, 'Idoso nao encontrado.');
        if (metodo === 'GET') {
          const lista = db.memorias
            .filter(x => x.idoso_id === idosoId)
            .sort((a, b) => b.id - a.id)
            .map(x => ({ id: x.id, idosoId: x.idoso_id, titulo: x.titulo, conteudo: x.conteudo, categoria: x.categoria, criadoEm: x.criado_em }));
          return resp(200, lista);
        }
        if (metodo === 'POST') {
          const total = db.memorias.filter(x => x.idoso_id === idosoId).length;
          if (idoso.plano === 'freemium' && total >= LIMITE_MEMORIAS) {
            return erro(403, `Limite de ${LIMITE_MEMORIAS} memorias do plano gratuito atingido. Faca upgrade para Premium.`);
          }
          const titulo = texto(dados.titulo, 120);
          const conteudo = texto(dados.conteudo, 2000);
          if (!titulo || !conteudo) return erro(400, 'Titulo e conteudo da memoria sao obrigatorios.');
          const categoria = CATEGORIAS.includes(dados.categoria) ? dados.categoria : 'afetiva';
          const nova = { id: proximoId(db), idoso_id: idosoId, titulo, conteudo, categoria, criado_em: new Date().toISOString() };
          db.memorias.push(nova);
          salvar(db);
          return resp(201, { id: nova.id, idosoId, titulo, conteudo, categoria });
        }
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/memorias\/(\d+)$/)) && metodo === 'DELETE') {
        const idosoId = Number(r[1]);
        if (!idosoDoDono(db, idosoId, s)) return erro(404, 'Idoso nao encontrado.');
        const antes = db.memorias.length;
        db.memorias = db.memorias.filter(x => !(x.id === Number(r[2]) && x.idoso_id === idosoId));
        if (db.memorias.length === antes) return erro(404, 'Memoria nao encontrada.');
        salvar(db);
        return resp(200, { mensagem: 'Memoria removida com sucesso.' });
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/voz$/)) && metodo === 'POST') {
        const idosoId = Number(r[1]);
        const idoso = idosoDoDono(db, idosoId, s);
        if (!idoso) return erro(404, 'Idoso nao encontrado.');
        if (dados.consentimentoLgpd !== true) return erro(400, 'Consentimento explicito LGPD obrigatorio para processar amostras de voz ou video.');
        const nomeArquivo = texto(dados.nomeArquivo, 120);
        if (!nomeArquivo) return erro(400, 'Nome do arquivo de audio ou video e obrigatorio.');
        if (typeof dados.conteudoBase64 !== 'string' || !dados.conteudoBase64) return erro(400, 'Envie o arquivo de audio ou video do ente querido.');
        if (Math.floor(dados.conteudoBase64.length * 3 / 4) > MAX_BYTES) return erro(413, 'O arquivo excede o limite de 15 MB.');
        if (idoso.plano === 'freemium') return erro(403, 'A clonagem vocal personalizada exige o plano Premium ou Institucional B2B.');
        const tipo = dados.tipoMidia === 'video' ? 'video' : 'audio';
        const id = proximoId(db);
        const agora = new Date().toISOString();
        db.amostras.push({ id, idoso_id: idosoId, nome_arquivo: nomeArquivo, tipo_midia: tipo, consentimento_lgpd: 1, status_modelo: 'amostra_recebida', consentido_em: agora, consentido_por: s.id });
        salvar(db);
        return resp(201, {
          id, idosoId, nomeArquivo, tipoMidia: tipo, consentimentoLgpd: true, statusModelo: 'amostra_recebida',
          aviso: 'Versao de demonstracao: a amostra e registrada, mas o arquivo nao e guardado nem clonado.'
        });
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/sessoes$/)) && metodo === 'GET') {
        const idosoId = Number(r[1]);
        if (!idosoDoDono(db, idosoId, s)) return erro(404, 'Idoso nao encontrado.');
        const lista = db.sessoes.filter(x => x.idoso_id === idosoId).sort((a, b) => b.id - a.id).slice(0, 25);
        return resp(200, lista);
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/esquecimento$/)) && metodo === 'DELETE') {
        const idosoId = Number(r[1]);
        if (!idosoDoDono(db, idosoId, s)) return erro(404, 'Registro nao encontrado para exclusao.');
        db.sessoes = db.sessoes.filter(x => x.idoso_id !== idosoId);
        db.amostras = db.amostras.filter(x => x.idoso_id !== idosoId);
        db.memorias = db.memorias.filter(x => x.idoso_id !== idosoId);
        db.idosos = db.idosos.filter(x => x.id !== idosoId);
        salvar(db);
        return resp(200, { mensagem: 'Direito ao Esquecimento aplicado: perfil, memorias, sessoes e amostras vocais apagados permanentemente.' });
      }

      if ((r = m(/^\/api\/idosos\/(\d+)\/conversar$/)) && metodo === 'POST') {
        const idosoId = Number(r[1]);
        const idoso = db.idosos.find(i => i.id === idosoId);
        const permitido = s && (s.perfil === 'idoso' ? s.idosoId === idosoId : Boolean(idosoDoDono(db, idosoId, s)));
        if (!permitido || !idoso) return erro(401, 'Sessao invalida para esta conversa. Informe o PIN novamente.');
        const fala = texto(dados.falaIdoso, 1000);
        if (!fala) return erro(400, 'A fala do idoso nao pode estar vazia.');
        if (idoso.plano === 'freemium' && idoso.minutos_usados >= LIMITE_MINUTOS) {
          return erro(403, `Limite de ${LIMITE_MINUTOS} minutos do plano gratuito atingido. Atualize para o plano Premium.`);
        }
        const memorias = db.memorias.filter(x => x.idoso_id === idosoId);
        const resposta = gerarResposta(idoso.nome, idoso.ente_querido, fala, memorias);
        const duracao = Math.max(4, Math.ceil(resposta.texto.length / 15));
        idoso.minutos_usados = Math.round((idoso.minutos_usados + duracao / 60) * 100) / 100;
        db.sessoes.push({
          id: proximoId(db), idoso_id: idosoId, fala_idoso: fala, resposta_ia: resposta.texto,
          emocao_detectada: resposta.emocao, memoria_utilizada: resposta.memoriaReferenciada,
          duracao_segundos: duracao, criado_em: new Date().toISOString()
        });
        salvar(db);
        return resp(200, {
          idoso: idoso.nome, enteQuerido: idoso.ente_querido, emocaoDetectada: resposta.emocao,
          memoriaReferenciada: resposta.memoriaReferenciada, textoResposta: resposta.texto,
          modoSimulado: true, vozClonadaAtiva: false, audio: { formato: null, audioBase64: null }
        });
      }

      return erro(404, 'Rota nao encontrada nesta versao de demonstracao.');
    }

    return api;
  }

  if (typeof window !== 'undefined' && window.fetch && window.localStorage && window.crypto && window.crypto.subtle) {
    const apiLocal = criarApi(window.localStorage, window.crypto.subtle, window.crypto);
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = function (input, opts) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.startsWith('/api/')) return apiLocal(url, opts || {});
      return fetchOriginal(input, opts);
    };
  }
})();
