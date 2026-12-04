const telaPin = document.getElementById('tela-pin-idoso');
const telaConversa = document.getElementById('tela-conversa-idoso');
const formPin = document.getElementById('form-pin-idoso');
const inputPin = document.getElementById('input-pin');
const erroPin = document.getElementById('erro-pin');
const btnTrocarIdoso = document.getElementById('btn-trocar-idoso');
const badgePerfilIdoso = document.getElementById('badge-perfil-idoso');

const orbeVocal = document.getElementById('orbe-vocal');
const statusChamada = document.getElementById('status-chamada');
const legendaResposta = document.getElementById('legenda-resposta');
const btnFalar = document.getElementById('btn-falar');
const textoBtn = document.getElementById('texto-btn');
const iconeBtn = document.getElementById('icone-btn');
const formTextoRapido = document.getElementById('form-texto-rapido');
const inputFalaTexto = document.getElementById('input-fala-texto');
const btnContraste = document.getElementById('btn-contraste');
const btnFonte = document.getElementById('btn-fonte');

let idosoAtivo = null;
let tokenIdoso = null;
let ouvindo = false;
let reconhecimento = null;

btnContraste.addEventListener('click', () => {
  const ativo = document.body.classList.toggle('alto-contraste');
  btnContraste.setAttribute('aria-pressed', String(ativo));
});

btnFonte.addEventListener('click', () => {
  const ativo = document.body.classList.toggle('fonte-extra');
  btnFonte.setAttribute('aria-pressed', String(ativo));
});

function ativarSessaoIdoso(idoso, token) {
  idosoAtivo = idoso;
  tokenIdoso = token;
  sessionStorage.setItem('ecos_idoso_ativo', JSON.stringify({ idoso, token }));
  telaPin.classList.add('oculto');
  telaConversa.classList.remove('oculto');
  btnTrocarIdoso.classList.remove('oculto');

  const tipoVoz = idoso.vozClonadaAtiva ? 'Voz clonada' : 'Voz do dispositivo (demonstracao)';
  badgePerfilIdoso.textContent = `${idoso.nome} • Conversando com ${idoso.enteQuerido} (${tipoVoz})`;
  statusChamada.textContent = `Olá, ${idoso.nome}! Estou aqui com você.`;
  legendaResposta.textContent = `Toque no botão dourado abaixo para falar com ${idoso.enteQuerido}.`;
}

function encerrarSessaoIdoso(mensagem) {
  idosoAtivo = null;
  tokenIdoso = null;
  sessionStorage.removeItem('ecos_idoso_ativo');
  inputPin.value = '';
  erroPin.textContent = mensagem || '';
  telaConversa.classList.add('oculto');
  btnTrocarIdoso.classList.add('oculto');
  telaPin.classList.remove('oculto');
}

btnTrocarIdoso.addEventListener('click', () => encerrarSessaoIdoso(''));

formPin.addEventListener('submit', async (e) => {
  e.preventDefault();
  erroPin.textContent = '';
  const codigoAcesso = inputPin.value.trim();

  try {
    const res = await fetch('/api/idoso/acesso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigoAcesso })
    });
    const dados = await res.json();
    if (!res.ok) {
      erroPin.textContent = dados.erro || 'Código inválido.';
      return;
    }
    ativarSessaoIdoso(dados.idoso, dados.token);
  } catch {
    erroPin.textContent = 'Erro ao conectar com o servidor.';
  }
});

function falarEmVozAlta(texto) {
  orbeVocal.classList.remove('ouvindo');
  orbeVocal.classList.add('falando');
  statusChamada.textContent = `${idosoAtivo.enteQuerido} está falando...`;
  legendaResposta.textContent = texto;

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(texto);
    utter.lang = 'pt-BR';
    utter.rate = 0.9;
    utter.onend = () => {
      orbeVocal.classList.remove('falando');
      statusChamada.textContent = 'Estou aqui com você.';
    };
    window.speechSynthesis.speak(utter);
  } else {
    setTimeout(() => {
      orbeVocal.classList.remove('falando');
      statusChamada.textContent = 'Estou aqui com você.';
    }, 4500);
  }
}

async function enviarFalaParaIA(textoFala) {
  if (!idosoAtivo || !tokenIdoso) return;
  statusChamada.textContent = 'Ouvindo seu coração...';
  legendaResposta.textContent = `Você disse: "${textoFala}"`;

  try {
    const res = await fetch(`/api/idosos/${idosoAtivo.id}/conversar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenIdoso}`
      },
      body: JSON.stringify({ falaIdoso: textoFala })
    });
    const dados = await res.json();
    if (res.status === 401) {
      encerrarSessaoIdoso('Sua sessão terminou. Digite o código novamente.');
      return;
    }
    if (!res.ok) {
      statusChamada.textContent = 'Atenção';
      legendaResposta.textContent = dados.erro || 'Não foi possível responder agora.';
      return;
    }
    falarEmVozAlta(dados.textoResposta);
  } catch {
    statusChamada.textContent = 'Sem conexão';
    legendaResposta.textContent = 'Verifique a internet e tente novamente.';
  }
}

function configurarReconhecimentoVoz() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return null;

  const rec = new SpeechRecognition();
  rec.lang = 'pt-BR';
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    ouvindo = true;
    orbeVocal.classList.remove('falando');
    orbeVocal.classList.add('ouvindo');
    btnFalar.classList.add('gravando');
    iconeBtn.textContent = '⏹️';
    textoBtn.textContent = 'ESTOU OUVINDO...';
    statusChamada.textContent = 'Pode falar, estou te ouvindo...';
  };

  rec.onresult = (event) => {
    const transcricao = event.results[0][0].transcript;
    enviarFalaParaIA(transcricao);
  };

  rec.onerror = () => {
    ouvindo = false;
    orbeVocal.classList.remove('ouvindo');
    btnFalar.classList.remove('gravando');
    iconeBtn.textContent = '🎙️';
    textoBtn.textContent = 'TOCAR PARA FALAR';
    statusChamada.textContent = 'Não consegui ouvir bem. Tente novamente.';
  };

  rec.onend = () => {
    ouvindo = false;
    orbeVocal.classList.remove('ouvindo');
    btnFalar.classList.remove('gravando');
    iconeBtn.textContent = '🎙️';
    textoBtn.textContent = 'TOCAR PARA FALAR';
  };

  return rec;
}

reconhecimento = configurarReconhecimentoVoz();

btnFalar.addEventListener('click', () => {
  if (!reconhecimento) {
    // Nao envia nenhuma frase em nome da pessoa: pede o uso da caixa de texto.
    statusChamada.textContent = 'Use a caixa de texto abaixo';
    legendaResposta.textContent = 'Este navegador não tem reconhecimento de voz. Escreva o que deseja dizer no campo abaixo.';
    return;
  }
  if (ouvindo) {
    reconhecimento.stop();
  } else {
    reconhecimento.start();
  }
});

formTextoRapido.addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = inputFalaTexto.value.trim();
  if (!texto) return;
  inputFalaTexto.value = '';
  enviarFalaParaIA(texto);
});

const salvo = sessionStorage.getItem('ecos_idoso_ativo');
if (salvo) {
  try {
    const { idoso, token } = JSON.parse(salvo);
    if (idoso && token) ativarSessaoIdoso(idoso, token);
  } catch {
    sessionStorage.removeItem('ecos_idoso_ativo');
  }
}
