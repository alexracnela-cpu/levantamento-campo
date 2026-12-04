// Relatório do levantamento: página A4 pronta para imprimir ou "Salvar como PDF".
// Contém dados da demanda, resumo, mapa com pontos numerados e rede, tabela de pontos,
// rede por trecho e a ficha de cada ponto com as fotos.

import {
  blocoParaMapa, posteNovo, pecasDoPonto, svgPecas, svgPoste, svgLuminaria, tipoPoste, situacaoLuminaria, nomePoste, nomeSituacao,
  equipamento, EQUIPAMENTOS,
} from './simbolo.js';
import {
  comprimentoM, metragemRede, medidaInformada, formatarMetros, TIPOS, SITUACOES, CORES, CABOS, nomeCabo,
} from './rede.js';
import {
  esc, dataBR, horaBR, diasComPessoa,
} from './util.js';
import {
  COR_ESTRUTURA, corEstrutura, corComTransparencia, nomeEstrutura, areaM2, perimetroM, formatarArea, centroDe, svgEstrutura,
} from './estrutura.js';
import {
  COR_COTA, textoCota, distanciaCota, temTrena, svgCota,
} from './cota.js';

const STATUS_TXT = { pendente: 'Pendente', em_andamento: 'Em andamento', concluido: 'Concluído' };
const AZUL = '#003c78';
const LOGO = 'icones/icone-192.png';

// O relatório abre numa aba nova (sem endereço do site), então a logo vai embutida.
async function logoEmbutida() {
  try {
    if (LOGO.startsWith('data:')) return LOGO;
    const r = await fetch(LOGO);
    if (!r.ok) return null;
    const blob = await r.blob();
    return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(null); f.readAsDataURL(blob); });
  } catch { return null; }
}

// Permite trocar o fundo do mapa (o treinamento desenha ruas ilustrativas).
export const opcoesRelatorio = { desenharFundo: null };

// ------------------------------------------------------------------
// Mapa estático (canvas) com OpenStreetMap ao fundo
// ------------------------------------------------------------------
const TILE = 256;
const px = (lng, z) => ((lng + 180) / 360) * TILE * 2 ** z;
const py = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};

function carregarImagem(src, ms = 8000) {
  return new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => ok(null), ms);
    img.onload = () => { clearTimeout(t); ok(img); };
    img.onerror = () => { clearTimeout(t); ok(null); };
    img.src = src;
  });
}

// --- geometria dos rótulos ---
const cruza = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const areaCruzada = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
function caixaGirada(cx, cy, w, h, a) {
  const c = Math.abs(Math.cos(a)); const s = Math.abs(Math.sin(a));
  const hw = (w * c + h * s) / 2; const hh = (w * s + h * c) / 2;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}
// recorta o segmento ao quadro (com folga m); null se ficar fora
function cortarSegmento(x1, y1, x2, y2, W, H, m) {
  let t0 = 0; let t1 = 1; const dx = x2 - x1; const dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - m], [dx, W - m - x1], [-dy, y1 - m], [dy, H - m - y1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

// ------------------------------------------------------------------
// Folhas do croqui: quando o levantamento é espalhado ou tem muitos pontos,
// o desenho é dividido em quadros (A, B, C…) e cada quadro vira uma página ampliada.
// ------------------------------------------------------------------
const FOLHA_MAX_M = 140; // maior lado de uma folha ampliada, em metros
const FOLHA_MAX_PONTOS = 14;
const JUNTA_M = 40; // pontos a menos disso ficam na mesma folha

export function folhasDoCroqui({ pontos, redes = [], estruturas = [], cotas = [] }) {
  const todosLL = [...pontos.map((p) => [p.lat, p.lng]), ...redes.flatMap((r) => r.pontos || []), ...estruturas.flatMap((e) => e.pontos || []), ...cotas.flatMap((c) => c.pontos || [])];
  if (!todosLL.length) return [];
  const lat0 = todosLL[0][0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180); const ky = 110540;
  const m = ([la, ln]) => [ln * kx, la * ky];
  const itens = [
    ...pontos.map((p) => ({ pts: [[p.lat, p.lng]], ponto: true })),
    ...estruturas.filter((e) => (e.pontos || []).length).map((e) => ({ pts: e.pontos })),
    ...cotas.filter((c) => (c.pontos || []).length === 2).map((c) => ({ pts: c.pontos })),
  ].map((it) => ({ ...it, xy: it.pts.map(m) }));
  if (!itens.length) return [];
  const caixa = (lista) => {
    const xs = lista.flatMap((it) => it.xy.map((q) => q[0])); const ys = lista.flatMap((it) => it.xy.map((q) => q[1]));
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const cabe = (lista) => {
    const c = caixa(lista);
    return Math.max(c.x1 - c.x0, c.y1 - c.y0) <= FOLHA_MAX_M && lista.filter((it) => it.ponto).length <= FOLHA_MAX_PONTOS;
  };
  if (cabe(itens)) return []; // tudo cabe numa folha: não precisa dividir
  // agrupa o que está perto (ligação simples)
  const pai = itens.map((_, i) => i);
  const raiz = (i) => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const perto = (a, b) => a.xy.some((p) => b.xy.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < JUNTA_M));
  for (let i = 0; i < itens.length; i++) for (let j = i + 1; j < itens.length; j++) if (perto(itens[i], itens[j])) pai[raiz(i)] = raiz(j);
  const grupos = {};
  itens.forEach((it, i) => { (grupos[raiz(i)] ||= []).push(it); });
  // grupo grande demais: corta pela mediana no lado mais comprido
  const folhas = [];
  const dividir = (lista) => {
    if (cabe(lista) || lista.length < 2) { folhas.push(lista); return; }
    const c = caixa(lista);
    const eixo = c.x1 - c.x0 >= c.y1 - c.y0 ? 0 : 1;
    const cen = (it) => it.xy.reduce((t, q) => t + q[eixo], 0) / it.xy.length;
    const ord = [...lista].sort((a, b) => cen(a) - cen(b));
    const meio = Math.ceil(ord.length / 2);
    dividir(ord.slice(0, meio)); dividir(ord.slice(meio));
  };
  Object.values(grupos).forEach(dividir);
  // ordem de leitura: de cima para baixo, da esquerda para a direita (faixas de ~150 m)
  const res = folhas.map((lista) => {
    const c = caixa(lista);
    // folga mínima: quadro de pelo menos 50 m e 15 m de margem em volta
    const cx = (c.x0 + c.x1) / 2; const cy = (c.y0 + c.y1) / 2;
    const lx = Math.max(c.x1 - c.x0 + 30, 50) / 2; const ly = Math.max(c.y1 - c.y0 + 30, 50) / 2;
    return {
      quadro: [(cy + ly) / ky, (cy - ly) / ky, (cx + lx) / kx, (cx - lx) / kx], // n, s, e, w
      cx, cy,
      pontos: lista.filter((it) => it.ponto).map((it) => it.pts[0]),
    };
  });
  res.sort((a, b) => (Math.round(-a.cy / 150) - Math.round(-b.cy / 150)) || (a.cx - b.cx));
  return res.map((f, i) => ({ ...f, letra: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '') }));
}

// opcoes.croqui = true: enquadra só pontos e rede, fundo bem claro, traços grossos,
// metragem de cada trecho e plaqueta ao lado do número (para usar de croqui no AutoCAD).
export async function mapaEstatico({ area, pontos, redes, estruturas = [], cotas = [] }, W = 1600, H = 1000, opcoes = {}) {
  const croqui = !!opcoes.croqui;
  const K = croqui ? W / 1600 : 1; // escala dos traços e textos
  cotas = cotas.filter((c) => (c.pontos || []).length === 2);
  const desenho = [...pontos.map((p) => [p.lat, p.lng]), ...redes.flatMap((r) => r.pontos || []), ...estruturas.flatMap((e) => e.pontos || []), ...cotas.flatMap((c) => c.pontos)];
  const quadro = opcoes.quadro || null; // [norte, sul, leste, oeste] de uma folha ampliada
  const todos = quadro ? [[quadro[0], quadro[3]], [quadro[1], quadro[2]]]
    : (croqui && desenho.length ? desenho : [...(area || []), ...desenho]);
  if (!todos.length) return null;
  const geral = !!opcoes.folhas?.length; // croqui geral com quadros das folhas ampliadas
  const lats = todos.map((p) => p[0]);
  const lngs = todos.map((p) => p[1]);
  const [n, s, e, w] = [Math.max(...lats), Math.min(...lats), Math.max(...lngs), Math.min(...lngs)];
  const margem = croqui ? (quadro ? 120 : 260) * K : 160;
  let z = croqui ? 23 : 21;
  while (z > 3 && ((px(e, z) - px(w, z)) > W - margem || (py(s, z) - py(n, z)) > H - margem)) z -= 1;
  if (croqui && z < 23) {
    // zoom fracionado: o desenho ocupa o quadro todo
    const lx = Math.max(px(e, z) - px(w, z), 1); const ly = Math.max(py(s, z) - py(n, z), 1);
    z = Math.min(23, z + Math.log2(Math.min((W - margem) / lx, (H - margem) / ly)));
  }
  const cx = (px(e, z) + px(w, z)) / 2;
  const cy = (py(s, z) + py(n, z)) / 2;
  const ox = cx - W / 2;
  const oy = cy - H / 2;
  const P = (lat, lng) => [px(lng, z) - ox, py(lat, z) - oy];
  const mPorPx = (156543.03392 * Math.cos((((n + s) / 2) * Math.PI) / 180)) / 2 ** z;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = croqui ? '#ffffff' : '#eef2f6';
  g.fillRect(0, 0, W, H);

  let comFundo = false;
  try {
    if (opcoesRelatorio.desenharFundo) {
      opcoesRelatorio.desenharFundo(g, P, W, H);
      comFundo = true;
    } else {
      const tz = Math.min(Math.floor(z), 19);
      const esc2 = 2 ** (z - tz);
      const t = TILE * esc2;
      const x0 = Math.floor(ox / t); const x1 = Math.floor((ox + W) / t);
      const y0 = Math.floor(oy / t); const y1 = Math.floor((oy + H) / t);
      const pedidos = [];
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          pedidos.push(carregarImagem(`https://tile.openstreetmap.org/${tz}/${x}/${y}.png`).then((img) => {
            if (img) { g.drawImage(img, x * t - ox, y * t - oy, t, t); comFundo = true; }
          }));
        }
      }
      await Promise.all(pedidos);
    }
    if (comFundo) { g.fillStyle = croqui ? 'rgba(255,255,255,.62)' : 'rgba(255,255,255,.18)'; g.fillRect(0, 0, W, H); }
  } catch { /* sem fundo: segue só com os desenhos */ }

  // área
  if (area?.length >= 3) {
    g.beginPath();
    area.forEach(([la, ln], i) => { const [x, y] = P(la, ln); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    if (!croqui) { g.fillStyle = 'rgba(31,99,173,.08)'; g.fill(); }
    g.setLineDash([16 * K, 10 * K]); g.lineWidth = (croqui ? 2.5 : 4) * K; g.strokeStyle = croqui ? 'rgba(0,60,120,.55)' : AZUL; g.stroke(); g.setLineDash([]);
  }

  // estruturas (polígonos com nome)
  const rotulosEst = [];
  estruturas.forEach((es) => {
    if ((es.pontos || []).length < 3) return;
    g.beginPath();
    es.pontos.forEach(([la, ln], i) => { const [x, y] = P(la, ln); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    const corEs = corEstrutura(es);
    g.fillStyle = corComTransparencia(corEs, 0.14); g.fill();
    g.setLineDash([]); g.lineJoin = 'round'; g.lineWidth = (croqui ? 4 : 3) * K; g.strokeStyle = corEs; g.stroke();
    const [cla, cln] = centroDe(es.pontos);
    const [x, y] = P(cla, cln);
    rotulosEst.push({ x, y, cor: corEs, txt: croqui ? `${nomeEstrutura(es)} · ${formatarArea(areaM2(es.pontos))}` : nomeEstrutura(es) });
  });

  // rede
  const rotulos = [];
  redes.forEach((r, ri) => {
    if ((r.pontos || []).length < 2) return;
    const caminho = () => { g.beginPath(); r.pontos.forEach(([la, ln], i) => { const [x, y] = P(la, ln); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
    g.lineJoin = 'round';
    caminho(); g.setLineDash([]); g.lineWidth = (croqui ? 16 : 11) * K; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineCap = 'butt'; g.stroke();
    caminho(); g.lineWidth = (croqui ? 9 : 6) * K; g.strokeStyle = CORES[r.situacao] || CORES.existente;
    g.setLineDash(r.tipo === 'primaria' ? [26 * K, 14 * K] : []); g.stroke(); g.setLineDash([]);
    if (croqui) {
      // segmentos visíveis no quadro, do maior para o menor (o rótulo vai no primeiro lugar livre)
      const segs = [];
      for (let i = 1; i < r.pontos.length; i++) {
        let [x1, y1] = P(...r.pontos[i - 1]); let [x2, y2] = P(...r.pontos[i]);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const corte = cortarSegmento(x1, y1, x2, y2, W, H, 30 * K);
        if (!corte) continue;
        [x1, y1, x2, y2] = corte;
        segs.push({ L: Math.hypot(x2 - x1, y2 - y1), x1, y1, x2, y2, ang });
      }
      segs.sort((a, b) => b.L - a.L);
      // no croqui geral os trechos não levam rótulo (estão nas folhas ampliadas)
      const linhas = [`T${ri + 1} · ${formatarMetros(metragemRede(r))}`, ...(r.cabo ? [nomeCabo(r.cabo)] : [])];
      if (segs.length && !geral) rotulos.push({ segs, linhas, cor: CORES[r.situacao] || CORES.existente });
    }
  });

  // símbolos (no croqui, ampliados quando ficariam pequenos demais) + número de cada ponto
  const desenharForma = (lista, p, tam, fechar) => {
    g.beginPath();
    lista.forEach((xy, i) => {
      const [la, ln] = blocoParaMapa(p.lat, p.lng, tam, p.rotacao, xy);
      const [x, y] = P(la, ln);
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    });
    if (fechar) g.closePath();
  };
  let ampliou = false;
  const tamDesenho = new Map();
  pontos.forEach((p) => {
    let tam = p.tamanho_m;
    if (croqui) {
      const minimo = (geral ? 55 : 90) * K * mPorPx; // tamanho mínimo na imagem, em metros
      if (tam < minimo) { tam = Math.min(minimo, tam * 4); ampliou = true; }
    }
    tamDesenho.set(p, tam);
    pecasDoPonto(p, { tinta: AZUL, opFundo: croqui ? 1 : 0.8 }).forEach((pc) => {
      desenharForma(pc.pts, p, tam, pc.fechada);
      if (pc.preench) { g.globalAlpha = pc.opacidade ?? 1; g.fillStyle = pc.preench; g.fill(); g.globalAlpha = 1; }
      if (pc.traco) { g.lineWidth = (pc.principal ? 2.4 : Math.max(1.2, pc.peso)) * (croqui ? 1.6 * K : 1); g.strokeStyle = pc.traco; g.stroke(); }
    });
  });

  // cotas: linha fina com traços inclinados nas pontas (como a cota arquitetônica do AutoCAD)
  const linhasCota = cotas.map((c, ci) => {
    const [x1, y1] = P(...c.pontos[0]); const [x2, y2] = P(...c.pontos[1]);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    g.setLineDash([]); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.lineWidth = (croqui ? 2.6 : 2) * K; g.strokeStyle = COR_COTA; g.stroke();
    const tk = (croqui ? 11 : 8) * K;
    [[x1, y1], [x2, y2]].forEach(([x, y]) => {
      const a = ang + Math.PI / 4;
      g.beginPath(); g.moveTo(x - Math.cos(a) * tk, y - Math.sin(a) * tk); g.lineTo(x + Math.cos(a) * tk, y + Math.sin(a) * tk);
      g.lineWidth = (croqui ? 3.2 : 2.4) * K; g.stroke();
    });
    g.lineCap = 'butt';
    return { c, ci, x1, y1, x2, y2, ang, L: Math.hypot(x2 - x1, y2 - y1) };
  });

  // ---- rótulos sem sobreposição: cada rótulo procura um lugar livre ----
  const ocupados = [];
  const livre = (q) => q.x0 >= 4 && q.y0 >= 4 && q.x1 <= W - 4 && q.y1 <= H - 4 && !ocupados.some((o) => cruza(o, q));
  const sobra = (q) => ocupados.reduce((t, o) => t + areaCruzada(o, q), 0) + (q.x0 < 0 || q.y0 < 0 || q.x1 > W || q.y1 > H ? 1e9 : 0);
  // reservas: escala (baixo à esquerda), norte (alto à direita), créditos
  ocupados.push({ x0: 0, y0: H - 64 * K, x1: 420 * K, y1: H });
  if (croqui) ocupados.push({ x0: W - 90 * K, y0: 0, x1: W, y1: 120 * K });
  ocupados.push({ x0: W - 340 * K, y0: H - 34 * K, x1: W, y1: H });
  const visiveis = pontos.map((p, i) => { const [x, y] = P(p.lat, p.lng); return { p, i, x, y }; })
    .filter((v) => v.x > -20 && v.y > -20 && v.x < W + 20 && v.y < H + 20);
  // o miolo de cada poste fica livre (o número não cobre o símbolo de outro ponto)
  visiveis.forEach((v) => {
    ocupados.push({ x0: v.x - 9 * K, y0: v.y - 9 * K, x1: v.x + 9 * K, y1: v.y + 9 * K });
    // braço e luminária ficam livres (ponta do símbolo no rumo do braço)
    const [tla, tln] = blocoParaMapa(v.p.lat, v.p.lng, tamDesenho.get(v.p) || v.p.tamanho_m, v.p.rotacao, [1, 0]);
    const [tx, ty] = P(tla, tln);
    for (const t of [0.35, 0.6, 0.85]) {
      const cx = v.x + (tx - v.x) * t; const cy = v.y + (ty - v.y) * t; const r = 10 * K;
      ocupados.push({ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r });
    }
  });

  // nada em cima da rede: cada trecho vira uma faixa proibida
  redes.forEach((r) => {
    const pts = (r.pontos || []).map(([la, ln]) => P(la, ln));
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1]; const [x2, y2] = pts[i];
      const L = Math.hypot(x2 - x1, y2 - y1); const n = Math.max(1, Math.ceil(L / (12 * K)));
      const r2 = (croqui ? 7 : 5) * K;
      for (let k = 0; k <= n; k++) {
        const cx = x1 + ((x2 - x1) * k) / n; const cy = y1 + ((y2 - y1) * k) / n;
        if (cx < -20 || cy < -20 || cx > W + 20 || cy > H + 20) continue;
        ocupados.push({ x0: cx - r2, y0: cy - r2, x1: cx + r2, y1: cy + r2 });
      }
    }
  });

  // nada em cima da linha de cota
  linhasCota.forEach((lc) => {
    const n = Math.max(1, Math.ceil(lc.L / (12 * K))); const r2 = 5 * K;
    for (let k = 0; k <= n; k++) {
      const cx = lc.x1 + ((lc.x2 - lc.x1) * k) / n; const cy = lc.y1 + ((lc.y2 - lc.y1) * k) / n;
      if (cx < -20 || cy < -20 || cx > W + 20 || cy > H + 20) continue;
      ocupados.push({ x0: cx - r2, y0: cy - r2, x1: cx + r2, y1: cy + r2, cota: lc.ci });
    }
  });

  // quadros das folhas ampliadas (só no croqui geral)
  if (geral) {
    opcoes.folhas.forEach((f) => {
      const [x0, y0] = P(f.quadro[0], f.quadro[3]); const [x1, y1] = P(f.quadro[1], f.quadro[2]);
      g.setLineDash([18 * K, 10 * K]); g.lineWidth = 3.5 * K; g.strokeStyle = '#c0392b';
      g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);
      const t = 46 * K;
      // etiqueta da letra sempre dentro da imagem (quadro encostado na borda não corta a letra)
      const lx = Math.min(Math.max(x0, 4 * K), W - t - 4 * K);
      const ly = Math.min(Math.max(y0 - t, 4 * K), H - t - 4 * K);
      g.fillStyle = '#c0392b'; g.fillRect(lx, ly, t, t);
      g.fillStyle = '#fff'; g.font = `bold ${Math.round(32 * K)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(f.letra, lx + t / 2, ly + t / 2 + 1);
      ocupados.push({ x0: lx, y0: ly, x1: lx + t, y1: ly + t });
    });
  }

  // números (e plaquetas) dos pontos: os de lugares mais cheios escolhem primeiro
  const R = (croqui ? 21 : 17) * K;
  const comPlaqueta = croqui && !geral;
  const vizinhos = (v) => visiveis.filter((o) => Math.hypot(o.x - v.x, o.y - v.y) < 140 * K).length;
  const ordem = [...visiveis].sort((a, b) => vizinhos(b) - vizinhos(a));
  // número e plaqueta sempre ATRÁS do poste: do lado oposto ao braço, na linha do braço
  const desvios = [0, 15, -15, 30, -30, 45, -45];
  const distancias = (croqui ? [46, 70, 98, 132, 175] : [28, 44, 64, 90]).map((d) => d * K);
  const marcas = [];
  ordem.forEach((v) => {
    const txtPl = comPlaqueta && v.p.plaqueta ? v.p.plaqueta : '';
    g.font = `bold ${Math.round(17 * K)}px Arial`;
    const lp = txtPl ? g.measureText(txtPl).width + 10 * K : 0;
    const rumo = (Number(v.p.rotacao) || 0) * Math.PI / 180;
    const atras = Math.atan2(Math.cos(rumo), -Math.sin(rumo)); // na tela (y para baixo), oposto ao braço
    let melhor = null;
    for (const d of distancias) {
      for (const dv of desvios) {
        const a = atras + (dv * Math.PI) / 180;
        const ux = Math.cos(a); const uy = Math.sin(a);
        const bx = v.x + d * ux; const by = v.y + d * uy;
        const caixas = [{ x0: bx - R - 2, y0: by - R - 2, x1: bx + R + 2, y1: by + R + 2 }];
        let pl = null;
        if (lp) {
          // plaqueta segue na mesma direção, depois do número
          const meio = Math.abs(ux) * lp / 2 + Math.abs(uy) * 12 * K;
          const pcx = bx + ux * (R + 5 * K + meio); const pcy = by + uy * (R + 5 * K + meio);
          pl = { x: pcx - lp / 2, y: pcy };
          caixas.push({ x0: pcx - lp / 2, y0: pcy - 12 * K, x1: pcx + lp / 2, y1: pcy + 12 * K });
        }
        const custo = caixas.reduce((t, q) => t + sobra(q), 0) + Math.abs(dv) * 0.01;
        if (!melhor || custo < melhor.custo) melhor = { bx, by, pl, caixas, custo };
        if (custo < 1) break;
      }
      if (melhor.custo < 1) break;
    }
    melhor.caixas.forEach((q) => ocupados.push(q));
    marcas.push({ v, ...melhor, txtPl, lp });
  });

  // rótulos da rede (lugar livre ao longo dos trechos)
  const rotRede = [];
  rotulos.forEach((r) => {
    g.font = `bold ${Math.round(20 * K)}px Arial`;
    const tw = Math.max(...r.linhas.map((l) => g.measureText(l).width)) + 14 * K;
    const th = (r.linhas.length * 22 + 8) * K;
    let melhor = null;
    for (const sg of r.segs.slice(0, 6)) {
      let a = sg.ang; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      for (const t of [0.5, 0.32, 0.68, 0.18, 0.82]) {
        for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
          const dy = k * (th / 2 + 10 * K);
          const mx = sg.x1 + (sg.x2 - sg.x1) * t - Math.sin(a) * dy; const my = sg.y1 + (sg.y2 - sg.y1) * t + Math.cos(a) * dy;
          const q = caixaGirada(mx, my, tw, th, a);
          const custo = sobra(q) * 4 + (tw > sg.L ? (tw - sg.L) * 0.5 : 0) + Math.abs(k) * 0.01;
          const ax = sg.x1 + (sg.x2 - sg.x1) * t; const ay = sg.y1 + (sg.y2 - sg.y1) * t;
          if (!melhor || custo < melhor.custo) melhor = { mx, my, a, q, custo, ax, ay, longe: Math.abs(k) > 1 };
          if (custo < 1) break;
        }
        if (melhor.custo < 1) break;
      }
      if (melhor.custo < 1) break;
    }
    if (!melhor) return;
    ocupados.push(melhor.q);
    rotRede.push({ ...r, ...melhor, tw, th });
  });

  // medidas das cotas: ao longo da linha, do lado mais livre (no croqui geral e no mapa geral ficam só as linhas)
  const rotCota = [];
  if (croqui && !geral) {
    linhasCota.forEach((lc) => {
      const txt = textoCota(lc.c);
      g.font = `bold ${Math.round(19 * K)}px Arial`;
      const tw = g.measureText(txt).width + 12 * K; const th = 26 * K;
      let a = lc.ang; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      let melhor = null;
      for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        for (const k of [1, -1, 2, -2, 3, -3]) {
          const dy = Math.sign(k) * (th / 2 + 16 * K + (Math.abs(k) - 1) * (th + 8 * K));
          const ax = lc.x1 + (lc.x2 - lc.x1) * t; const ay = lc.y1 + (lc.y2 - lc.y1) * t;
          const mx = ax - Math.sin(a) * dy; const my = ay + Math.cos(a) * dy;
          const q = caixaGirada(mx, my, tw, th, a);
          // a própria linha não conta: o rótulo é paralelo a ela e já fica afastado
          const custo = ocupados.reduce((t, o) => t + (o.cota === lc.ci ? 0 : areaCruzada(o, q)), 0) * 4
            + (q.x0 < 0 || q.y0 < 0 || q.x1 > W || q.y1 > H ? 1e9 : 0) + Math.abs(k) * 0.01;
          if (!melhor || custo < melhor.custo) melhor = { mx, my, a, q, custo, ax, ay, longe: Math.abs(k) > 1 };
          if (custo < 1) break;
        }
        if (melhor.custo < 1) break;
      }
      ocupados.push(melhor.q);
      rotCota.push({ ...melhor, txt, tw, th, trena: temTrena(lc.c) });
    });
  }

  // nomes das estruturas
  const rotEst = rotulosEst.filter((r) => r.x > 0 && r.y > 0 && r.x < W && r.y < H).map((r) => {
    g.font = `bold ${Math.round((croqui ? 22 : 16) * K)}px Arial`;
    const tw = g.measureText(r.txt).width + 16 * K; const h = (croqui ? 32 : 24) * K;
    let melhor = null;
    for (const [dx, dy] of [[0, 0], [0, -h * 1.3], [0, h * 1.3], [-tw * 0.6, 0], [tw * 0.6, 0], [0, -h * 2.6], [0, h * 2.6]]) {
      const q = { x0: r.x + dx - tw / 2, y0: r.y + dy - h / 2, x1: r.x + dx + tw / 2, y1: r.y + dy + h / 2 };
      const custo = sobra(q);
      if (!melhor || custo < melhor.custo) melhor = { x: r.x + dx, y: r.y + dy, q, custo };
      if (custo === 0) break;
    }
    ocupados.push(melhor.q);
    return { ...r, ...melhor, tw, h };
  });

  // desenho: estruturas, rede e por último os números (por cima de tudo)
  rotEst.forEach((r) => {
    g.font = `bold ${Math.round((croqui ? 22 : 16) * K)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,.93)'; g.strokeStyle = r.cor || COR_ESTRUTURA; g.lineWidth = 2 * K;
    g.beginPath(); g.rect(r.x - r.tw / 2, r.y - r.h / 2, r.tw, r.h); g.fill(); g.stroke();
    g.fillStyle = r.cor || COR_ESTRUTURA; g.fillText(r.txt, r.x, r.y + 1);
  });
  rotRede.forEach((r) => {
    if (r.longe) { // rótulo afastado: fio até o trecho
      g.beginPath(); g.moveTo(r.ax, r.ay); g.lineTo(r.mx, r.my); g.setLineDash([6 * K, 5 * K]);
      g.lineWidth = 1.5 * K; g.strokeStyle = r.cor; g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(r.ax, r.ay, 4 * K, 0, Math.PI * 2); g.fillStyle = r.cor; g.fill();
    }
    g.save(); g.translate(r.mx, r.my); g.rotate(r.a);
    g.font = `bold ${Math.round(20 * K)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,.95)'; g.strokeStyle = r.cor; g.lineWidth = 2 * K;
    g.beginPath(); g.rect(-r.tw / 2, -r.th / 2, r.tw, r.th); g.fill(); g.stroke();
    g.fillStyle = '#1d2433';
    r.linhas.forEach((l, k) => { g.font = `${k ? '' : 'bold '}${Math.round((k ? 18 : 20) * K)}px Arial`; g.fillText(l, 0, -r.th / 2 + (4 + 11 + k * 22) * K + 1); });
    g.restore();
  });
  rotCota.forEach((r) => {
    if (r.longe) {
      g.beginPath(); g.moveTo(r.ax, r.ay); g.lineTo(r.mx, r.my); g.setLineDash([5 * K, 4 * K]);
      g.lineWidth = 1.3 * K; g.strokeStyle = COR_COTA; g.stroke(); g.setLineDash([]);
    }
    g.save(); g.translate(r.mx, r.my); g.rotate(r.a);
    g.fillStyle = 'rgba(255,255,255,.95)'; g.strokeStyle = COR_COTA; g.lineWidth = 1.6 * K;
    g.beginPath(); g.rect(-r.tw / 2, -r.th / 2, r.tw, r.th); g.fill(); g.stroke();
    g.font = `bold ${Math.round(19 * K)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#00594f'; g.fillText(r.txt, 0, 1);
    g.restore();
  });
  marcas.forEach(({ v, bx, by, pl, txtPl, lp }) => {
    const { p, i, x, y } = v;
    const d = Math.hypot(bx - x, by - y) || 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(bx - ((bx - x) / d) * R, by - ((by - y) / d) * R);
    g.lineWidth = 2 * K; g.strokeStyle = AZUL; g.stroke();
    g.beginPath(); g.arc(x, y, 3.5 * K, 0, Math.PI * 2); g.fillStyle = AZUL; g.fill();
    g.beginPath(); g.arc(bx, by, R, 0, Math.PI * 2);
    g.fillStyle = p.fora_da_area ? '#d97706' : AZUL; g.fill();
    g.lineWidth = 3 * K; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${Math.round((croqui ? 21 : 17) * K)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1), bx, by + 1);
    if (txtPl && pl) {
      const px0 = pl.x; const py0 = pl.y;
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(px0, py0 - 12 * K, lp, 24 * K);
      g.strokeStyle = 'rgba(0,60,120,.35)'; g.lineWidth = 1 * K; g.strokeRect(px0, py0 - 12 * K, lp, 24 * K);
      g.font = `bold ${Math.round(17 * K)}px Arial`; g.textAlign = 'center'; g.fillStyle = AZUL;
      g.fillText(txtPl, px0 + lp / 2, py0 + 1);
    }
  });

  // escala, norte e créditos
  const opcoesEscala = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  const metros = opcoesEscala.filter((m) => m / mPorPx <= 260 * K).pop() || 1;
  const larg = metros / mPorPx;
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(20 * K, H - 54 * K, larg + 90 * K, 36 * K);
  g.fillStyle = AZUL; g.fillRect(30 * K, H - 34 * K, larg, 6 * K);
  g.font = `bold ${Math.round(18 * K)}px Arial`; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(`${metros} m`, 40 * K + larg, H - 31 * K);
  if (croqui) {
    const nx = W - 50 * K; const ny = 70 * K;
    g.beginPath(); g.moveTo(nx, ny - 34 * K); g.lineTo(nx + 14 * K, ny + 8 * K); g.lineTo(nx, ny); g.lineTo(nx - 14 * K, ny + 8 * K); g.closePath();
    g.fillStyle = AZUL; g.fill();
    g.font = `bold ${Math.round(22 * K)}px Arial`; g.textAlign = 'center'; g.fillText('N', nx, ny + 30 * K);
  }
  if (comFundo && !opcoesRelatorio.desenharFundo) {
    g.font = `${Math.round(15 * K)}px Arial`; g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.85)';
    const txt = '© colaboradores do OpenStreetMap';
    const tw = g.measureText(txt).width;
    g.fillRect(W - tw - 20 * K, H - 28 * K, tw + 16 * K, 24 * K);
    g.fillStyle = '#333'; g.fillText(txt, W - 12 * K, H - 16 * K);
  }
  let url = null;
  try { url = croqui ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88); } catch { url = null; }
  return croqui ? (url && { url, ampliou }) : url;
}

// ------------------------------------------------------------------
// Página do relatório
// ------------------------------------------------------------------
const coord = (p) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;

const tipoTexto = (p) => `${nomePoste(tipoPoste(p))}${posteNovo(p) ? ' <b class="novo">novo</b>' : ''}`;
const lumTexto = (p) => `${equipamento(p) === 'projetor' ? 'proj.' : 'lum.'} ${nomeSituacao(p).toLowerCase()}`;

function svgPontoPequeno(p) {
  return svgPecas(pecasDoPonto({ ...p, rotacao: 90, qtd_luminarias: 1 }, { tinta: AZUL, opFundo: 1 }), {
    viewBox: '-20 -20 122 40', largura: 66, altura: 22,
  });
}

function linhaRede(tipo, situacao) {
  return `<svg width="38" height="10"><line x1="1" y1="5" x2="37" y2="5" stroke="${CORES[situacao]}" stroke-width="4" ${tipo === 'primaria' ? 'stroke-dasharray="8 5"' : ''}/></svg>`;
}

export async function montarRelatorio({ tarefa, equipe, pontos, fotos, urls, redes, estruturas = [], cotas = [] }) {
  cotas = cotas.filter((c) => (c.pontos || []).length === 2);
  const moto = equipe.find((m) => m.id === tarefa.motoqueiro_id);
  const lider = equipe.find((m) => m.id === tarefa.criado_por);
  const previa = tarefa.status !== 'concluido';
  const agora = new Date();
  const logo = await logoEmbutida();
  const mapa = await mapaEstatico({ area: tarefa.area, pontos, redes, estruturas, cotas });
  // croqui: uma página só, ou uma geral com quadros + uma página ampliada por quadro
  const temDesenho = pontos.length || redes.length || estruturas.length || cotas.length;
  const folhas = temDesenho ? folhasDoCroqui({ pontos, redes, estruturas, cotas }) : [];
  const alturaPara = (d) => {
    // formato da imagem acompanha o desenho: deitado, quadrado ou em pé
    const la = d.map((x) => x[0]); const ln = d.map((x) => x[1]);
    const larg = (Math.max(...ln) - Math.min(...ln)) * Math.cos((la[0] * Math.PI) / 180);
    const alt = Math.max(...la) - Math.min(...la);
    return larg > alt * 1.4 ? 1700 : (alt > larg * 1.4 ? 3200 : 2400);
  };
  const croquis = [];
  if (temDesenho) {
    const d = [...pontos.map((p) => [p.lat, p.lng]), ...redes.flatMap((r) => r.pontos || []), ...estruturas.flatMap((e) => e.pontos || []), ...cotas.flatMap((c) => c.pontos)];
    const geral = await mapaEstatico({ area: tarefa.area, pontos, redes, estruturas, cotas }, 2400, alturaPara(d), { croqui: true, folhas });
    if (geral) croquis.push({ ...geral, titulo: folhas.length ? 'Croqui geral' : 'Croqui do levantamento', geral: true });
    for (const f of folhas) {
      const q = f.quadro;
      const img = await mapaEstatico({ area: tarefa.area, pontos, redes, estruturas, cotas }, 2400, alturaPara([[q[0], q[3]], [q[1], q[2]]]), { croqui: true, quadro: q });
      if (img) croquis.push({ ...img, titulo: `Croqui — quadro ${f.letra}`, letra: f.letra });
    }
  }
  const folhaDoPonto = (p) => {
    const f = folhas.find((x) => x.pontos.some(([la, ln]) => la === p.lat && ln === p.lng));
    return f ? f.letra : '';
  };
  const semPlaqueta = pontos.filter((p) => !p.plaqueta).length;
  const fora = pontos.filter((p) => p.fora_da_area).length;
  const somas = {};
  redes.forEach((r) => { const k = `${r.tipo}|${r.situacao}`; somas[k] = (somas[k] || 0) + metragemRede(r); });
  const totalRede = Object.values(somas).reduce((a, b) => a + b, 0);
  const fotosDo = (pid) => fotos.filter((f) => f.ponto_id === pid && urls[f.path]);
  const nome = (p, i) => (p.plaqueta ? `Plaqueta ${esc(p.plaqueta)}` : `Ponto ${i + 1}`);

  const info = [
    ['Logradouro', esc(tarefa.logradouro || '—')],
    ['Bairro', esc(tarefa.bairro || '—')],
    ['Motoqueiro', esc(moto?.nome || moto?.email || '—')],
    ['Criada por', esc(lider?.nome || '—')],
    ['Criada em', horaBR(tarefa.criado_em) || '—'],
    ['Prazo', dataBR(tarefa.prazo)],
    ['Entregue pelo motoqueiro', tarefa.finalizada_em ? horaBR(tarefa.finalizada_em) : '—'],
    ['Ofício', esc(tarefa.oficio_nome || '—')],
    ['Dias com o motoqueiro', (() => { const d = diasComPessoa(tarefa); return d ? `${d.dias} (${d.texto})` : '—'; })()],
  ];

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Relatório — ${esc(tarefa.titulo)}</title>
<style>
  @page { size: A4; margin: 14mm 12mm 16mm;
    @bottom-left { content: "RondaLuz · ${esc(tarefa.titulo).replace(/"/g, '')} · gerado em ${agora.toLocaleString('pt-BR')}"; font: 8pt Arial, sans-serif; color: #6b7385; }
    @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt Arial, sans-serif; color: #6b7385; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 10pt/1.4 'Segoe UI', Roboto, Arial, sans-serif; color: #1d2433; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .barra-acoes { position: sticky; top: 0; background: #003c78; color: #fff; padding: 10px 16px; display: flex; gap: 10px; align-items: center; z-index: 5; }
  .barra-acoes button { font: 600 11pt Arial; padding: 8px 14px; border-radius: 6px; border: 0; cursor: pointer; background: #fff; color: #003c78; }
  .barra-acoes span { flex: 1; font-size: 10pt; opacity: .9; }
  @media print { .barra-acoes { display: none; } }
  .folha { max-width: 186mm; margin: 0 auto; padding: 6mm 0; }
  .cab { display: flex; align-items: center; gap: 12px; background: linear-gradient(90deg, #00305f, #003c78 60%, #1f5a9c); color: #fff; padding: 12px 16px; border-radius: 6px; border-bottom: 3px solid #7aa7d6; }
  .cab .logo { width: 42px; height: 42px; border-radius: 9px; display: block; }
  .cab .marca { font: 700 16pt Arial; } .cab .marca b { color: #8cc4f2; }
  .cab .tipo { margin-left: auto; text-align: right; font-size: 9pt; opacity: .9; }
  h1 { font: 700 17pt Arial; color: #003c78; margin: 14px 0 2px; }
  .desc { color: #4a5263; margin: 0 0 10px; white-space: pre-wrap; }
  .selo { display: inline-block; font: 700 8pt Arial; text-transform: uppercase; letter-spacing: .4px; padding: 3px 8px; border-radius: 4px; background: #e1ecf8; color: #003c78; }
  .selo.concluido { background: #dcefe2; color: #2f7d4a; } .selo.pendente { background: #f2e6c9; color: #7a5a12; }
  .selo.previa { background: #fde7cf; color: #9a4a00; margin-left: 6px; }
  .info { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 14px; margin: 10px 0; padding: 10px 12px; border: 1px solid #cddcee; border-radius: 6px; background: #f6f9fd; }
  .info div span { display: block; font-size: 8pt; color: #6b7385; text-transform: uppercase; letter-spacing: .3px; }
  .info div b { font-size: 10pt; color: #1d2433; }
  .obs-final { border-left: 4px solid #2f7d4a; background: #eef7f0; padding: 8px 12px; border-radius: 4px; margin: 8px 0; }
  .resumo { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; margin: 10px 0 12px; }
  .resumo div { border: 1px solid #cddcee; border-radius: 6px; padding: 8px 10px; text-align: center; }
  .resumo b { display: block; font: 700 16pt Arial; color: #003c78; }
  .resumo span { font-size: 8.5pt; color: #6b7385; }
  .resumo .alerta b { color: #b45309; }
  h2 { font: 700 13pt Arial; color: #003c78; border-bottom: 2px solid #cddcee; padding-bottom: 3px; margin: 16px 0 8px; break-after: avoid; }
  .pag-croqui { break-before: page; break-inside: avoid; }
  .dica-croqui { font-size: 8.5pt; color: #4a5263; margin: 0 0 6px; }
  .mapa.croqui img { max-height: 235mm; width: auto; max-width: 100%; margin: 0 auto; }
  .mapa img { width: 100%; border: 1px solid #cddcee; border-radius: 6px; display: block; }
  .legenda { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 8.5pt; color: #4a5263; margin-top: 6px; align-items: center; }
  .legenda span { display: inline-flex; align-items: center; gap: 6px; }
  .num { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: #003c78; color: #fff; font: 700 8pt Arial; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  th { background: #003c78; color: #fff; text-align: left; padding: 5px 6px; font-weight: 600; }
  td { padding: 5px 6px; border-bottom: 1px solid #dfe7f1; vertical-align: top; }
  tr:nth-child(even) td { background: #f6f9fd; }
  tr { break-inside: avoid; }
  .fora { color: #b45309; font-weight: 700; }
  .novo { color: #e00000; }
  .ficha { border: 1px solid #cddcee; border-radius: 6px; padding: 10px 12px; margin: 0 0 10px; break-inside: avoid; }
  .ficha.longa { break-inside: auto; }
  .ficha-cab { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
  .ficha-cab h3 { margin: 0; font: 700 12pt Arial; color: #003c78; }
  .ficha-cab .selo { margin-left: auto; }
  .ficha .dados { color: #4a5263; font-size: 9pt; }
  .ficha .obs { margin: 6px 0; padding: 6px 10px; background: #f6f9fd; border-radius: 4px; white-space: pre-wrap; }
  .fotos { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
  .fotos figure { margin: 0; break-inside: avoid; }
  .fotos img { width: 100%; height: auto; max-height: 120mm; object-fit: contain; background: #f3f5f8; border-radius: 4px; border: 1px solid #cddcee; display: block; }
  .fotos figcaption { font-size: 8pt; color: #6b7385; margin-top: 2px; }
  .sem-fotos { color: #8a93a6; font-style: italic; font-size: 9pt; }
  .marca-dagua { position: fixed; top: 45%; left: 0; right: 0; text-align: center; font: 700 64pt Arial; color: rgba(217,119,6,.10); transform: rotate(-28deg); pointer-events: none; z-index: 0; }
  .assinaturas { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 34px; break-inside: avoid; }
  .assinaturas div { border-top: 1px solid #1d2433; padding-top: 4px; text-align: center; font-size: 9pt; color: #4a5263; }
</style></head><body>
<div class="barra-acoes"><span>Relatório pronto. Para salvar, toque em "Imprimir / Salvar PDF" e escolha <b>Salvar como PDF</b>.</span>
  <button onclick="window.print()">Imprimir / Salvar PDF</button></div>
${previa ? '<div class="marca-dagua">PRÉVIA</div>' : ''}
<div class="folha">
  <div class="cab">
    ${logo ? `<img class="logo" src="${logo}" alt="">` : ''}<div class="marca">Ronda<b>Luz</b></div>
    <div class="tipo">Relatório de levantamento<br>Iluminação pública · Manaus</div>
  </div>
  <h1>${esc(tarefa.titulo)}</h1>
  <div><span class="selo ${esc(tarefa.status)}">${STATUS_TXT[tarefa.status] || esc(tarefa.status)}</span>${previa ? '<span class="selo previa">Prévia — levantamento não concluído</span>' : ''}</div>
  ${tarefa.descricao ? `<p class="desc">${esc(tarefa.descricao)}</p>` : ''}
  <div class="info">${info.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
  ${tarefa.finalizacao_obs ? `<div class="obs-final"><b>Observação final do motoqueiro:</b> ${esc(tarefa.finalizacao_obs)}</div>` : ''}
  <div class="resumo">
    <div><b>${pontos.length}</b><span>pontos levantados</span></div>
    <div><b>${pontos.filter((p) => equipamento(p) === 'luminaria').reduce((t, p) => t + (p.qtd_luminarias ?? 1), 0)}</b><span>luminárias</span></div>
    ${pontos.some((p) => equipamento(p) === 'projetor') ? `<div><b>${pontos.filter((p) => equipamento(p) === 'projetor').reduce((t, p) => t + (p.qtd_luminarias ?? 1), 0)}</b><span>projetores</span></div>` : ''}
    <div class="${semPlaqueta ? 'alerta' : ''}"><b>${semPlaqueta}</b><span>sem plaqueta</span></div>
    <div class="${fora ? 'alerta' : ''}"><b>${fora}</b><span>fora da área</span></div>
    <div><b>${formatarMetros(totalRede)}</b><span>de rede desenhada</span></div>
  </div>

  <h2>Mapa do levantamento</h2>
  <div class="mapa">${mapa ? `<img src="${mapa}" alt="Mapa do levantamento">` : '<p class="sem-fotos">Mapa indisponível.</p>'}</div>
  <div class="legenda">
    <span><svg width="26" height="12"><rect x="1" y="1" width="24" height="10" fill="rgba(31,99,173,.08)" stroke="${AZUL}" stroke-width="2" stroke-dasharray="5 3"/></svg> Área do levantamento</span>
    ${[...new Set(pontos.map((p) => `${tipoPoste(p)}|${posteNovo(p) ? 'novo' : 'existente'}`))].map((k) => {
    const [t, sit] = k.split('|');
    return `<span>${svgPoste(t, 20, sit)} ${t === 'sem_poste' ? 'Sem poste' : `Poste ${nomePoste(t).toLowerCase()}${sit === 'novo' ? ' novo' : ''}`}</span>`;
  }).join('')}
    ${[...new Set(pontos.map((p) => `${equipamento(p)}|${situacaoLuminaria(p)}`))].map((k) => {
    const [eq, sit] = k.split('|');
    return `<span>${svgLuminaria(sit, 12, eq)} ${EQUIPAMENTOS[eq]} ${nomeSituacao({ equipamento: eq, luminaria: sit }).toLowerCase()}</span>`;
  }).join('')}
    ${pontos.length ? '' : `<span>${svgPontoPequeno({})} Ponto (em escala real)</span>`}
    <span><i class="num">1</i> Número do ponto</span>
    ${estruturas.length ? `<span>${[...new Set(estruturas.map(corEstrutura))].map((c) => svgEstrutura(26, 14, c)).join('')} Estrutura (nome e área)</span>` : ''}
    ${cotas.length ? `<span>${svgCota(26, 14)} Cota (medida; "≈" = medida pelo mapa)</span>` : ''}
    ${Object.keys(TIPOS).map((t) => Object.keys(SITUACOES).map((sit) => `<span>${linhaRede(t, sit)} ${TIPOS[t]} ${SITUACOES[sit].toLowerCase()}</span>`).join('')).join('')}
  </div>

  ${croquis.map((c) => `<section class="pag-croqui">
    <h2>${c.titulo}</h2>
    <p class="dica-croqui">${c.geral
    ? `Desenho ampliado só dos pontos, da rede, das estruturas e das cotas, para servir de base no AutoCAD. ${folhas.length ? '' : 'T = trecho de rede, com a metragem.'}${folhas.length ? ` Como são muitos pontos, o desenho foi dividido em ${folhas.length} quadros (${folhas.map((f) => f.letra).join(', ')}); cada quadro está ampliado numa página, com plaqueta, metragem e tipo de rede.` : ''}`
    : `Ampliação do quadro ${c.letra} do croqui geral. Os números são os mesmos da tabela de pontos.`}${c.ampliou ? ' Os símbolos foram ampliados para leitura; a posição e o rumo são os reais.' : ''}</p>
    <div class="mapa croqui"><img src="${c.url}" alt="${c.titulo}"></div>
  </section>`).join('')}

  <h2>Pontos levantados</h2>
  ${pontos.length ? `<table><thead><tr><th>Nº</th>${folhas.length ? '<th>Quadro</th>' : ''}<th>Plaqueta</th><th>Poste</th><th>Lum.</th><th>Coordenadas (lat, long)</th><th>Tamanho / rumo</th><th>Fotos</th><th>Observações</th></tr></thead><tbody>
    ${pontos.map((p, i) => `<tr><td><b>${i + 1}</b></td>${folhas.length ? `<td>${folhaDoPonto(p)}</td>` : ''}<td>${p.plaqueta ? esc(p.plaqueta) : '<span class="fora">sem plaqueta</span>'}</td><td>${tipoTexto(p)}${p.poste ? ` · ${esc(p.poste)}` : ''}</td><td>${p.qtd_luminarias ?? 1} ${lumTexto(p)}</td>
      <td>${coord(p)}${p.fora_da_area ? '<br><span class="fora">fora da área</span>' : ''}</td>
      <td>${String(p.tamanho_m).replace('.', ',')} m · ${Math.round(p.rotacao)}°</td><td>${fotosDo(p.id).length}</td>
      <td>${esc(p.observacoes || '—')}</td></tr>`).join('')}
  </tbody></table>` : '<p class="sem-fotos">Nenhum ponto levantado.</p>'}

  <h2>Rede desenhada</h2>
  ${redes.length ? `<table><thead><tr><th>Trecho</th><th>Tipo</th><th>Situação</th><th>Rede</th><th>Vértices</th><th>Comprimento</th></tr></thead><tbody>
    ${redes.map((r, i) => `<tr><td>${linhaRede(r.tipo, r.situacao)} ${i + 1}</td><td>${TIPOS[r.tipo] || r.tipo}</td><td>${SITUACOES[r.situacao] || r.situacao}</td><td>${nomeCabo(r.cabo) || '—'}</td><td>${(r.pontos || []).length}</td><td>${medidaInformada(r) ? `${formatarMetros(medidaInformada(r))} <small>(medida em campo; mapa ${formatarMetros(comprimentoM(r.pontos))})</small>` : formatarMetros(comprimentoM(r.pontos))}</td></tr>`).join('')}
    ${Object.entries(somas).map(([k, m]) => { const [t, sit] = k.split('|'); return `<tr><td colspan="5"><b>Total ${TIPOS[t].toLowerCase()} ${SITUACOES[sit].toLowerCase()}</b></td><td><b>${formatarMetros(m)}</b></td></tr>`; }).join('')}
    ${Object.keys(CABOS).filter((c) => redes.some((r) => r.cabo === c)).map((c) => `<tr><td colspan="5">Total rede ${CABOS[c]}</td><td>${formatarMetros(redes.filter((r) => r.cabo === c).reduce((t, r) => t + metragemRede(r), 0))}</td></tr>`).join('')}
  </tbody></table>` : '<p class="sem-fotos">Nenhuma rede desenhada.</p>'}

  ${cotas.length ? `<h2>Cotas</h2>
  <table><thead><tr><th>Nº</th><th>Medida</th><th>Origem</th><th>No mapa</th><th>Observações</th></tr></thead><tbody>
    ${cotas.map((c, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(textoCota(c))}</b></td><td>${temTrena(c) ? 'trena' : 'mapa'}</td><td>${formatarMetros(distanciaCota(c.pontos))}</td><td>${esc(c.observacoes || '—')}</td></tr>`).join('')}
  </tbody></table>` : ''}

  ${estruturas.length ? `<h2>Estruturas</h2>
  <table><thead><tr><th>Nº</th><th>Nome</th><th>Cantos</th><th>Área</th><th>Perímetro</th><th>Centro (lat, long)</th><th>Observações</th></tr></thead><tbody>
    ${estruturas.map((e, i) => { const c = centroDe(e.pontos || []); return `<tr><td><b>${i + 1}</b></td><td>${esc(nomeEstrutura(e))}</td><td>${(e.pontos || []).length}</td><td>${formatarArea(areaM2(e.pontos))}</td><td>${formatarMetros(perimetroM(e.pontos))}</td><td>${c[0].toFixed(6)}, ${c[1].toFixed(6)}</td><td>${esc(e.observacoes || '—')}</td></tr>`; }).join('')}
  </tbody></table>` : ''}

  <h2>Fichas dos pontos</h2>
  ${pontos.map((p, i) => {
    const fs = fotosDo(p.id);
    return `<div class="ficha ${fs.length > 2 ? 'longa' : ''}">
      <div class="ficha-cab"><i class="num">${i + 1}</i><h3>${nome(p, i)}</h3>${p.fora_da_area ? '<span class="selo previa">fora da área</span>' : ''}</div>
      <div class="dados">Poste: <b>${tipoTexto(p)}${p.poste ? ` ${esc(p.poste)}` : ''}</b> · ${equipamento(p) === 'projetor' ? 'Projetores' : 'Luminárias'}: <b>${p.qtd_luminarias ?? 1} ${nomeSituacao(p).toLowerCase()}</b> · Coordenadas: <b>${coord(p)}</b> · Tamanho: <b>${String(p.tamanho_m).replace('.', ',')} m</b> · Rumo: <b>${Math.round(p.rotacao)}°</b> · Registrado em ${horaBR(p.criado_em)}</div>
      ${p.observacoes ? `<div class="obs">${esc(p.observacoes)}</div>` : '<div class="dados">Sem observações.</div>'}
      ${fs.length ? `<div class="fotos">${fs.map((f, k) => `<figure><img src="${urls[f.path]}" alt="Foto ${k + 1}"><figcaption>Foto ${k + 1} · ${horaBR(f.criado_em)}</figcaption></figure>`).join('')}</div>` : '<p class="sem-fotos">Sem fotos.</p>'}
    </div>`;
  }).join('') || '<p class="sem-fotos">Nenhum ponto levantado.</p>'}

  <div class="assinaturas"><div>${esc(moto?.nome || 'Motoqueiro')}<br>Levantamento de campo</div><div>${esc(lider?.nome || 'Líder')}<br>Conferência</div></div>
</div>
<script>
  Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))))
    .then(() => { if (!location.hash.includes('sem-imprimir')) setTimeout(() => window.print(), 300); });
</script>
</body></html>`;
}

// Abre o relatório numa aba nova (o navegador oferece "Salvar como PDF").
export function abrirRelatorio(html) {
  const janela = window.open('', '_blank');
  if (!janela) return false;
  janela.document.open();
  janela.document.write(html);
  janela.document.close();
  return true;
}
