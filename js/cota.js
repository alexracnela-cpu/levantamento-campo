// Cota: linha de medida entre dois pontos (como a cota do AutoCAD), gravada na demanda.
// Mostra a medida da trena quando o motoqueiro informa; senão, a distância do mapa (≈).
// A linha não recebe toques (dá para marcar ponto em cima); seleciona pelo rótulo da medida.
import { emMetros, esc } from './util.js';

export const COR_COTA = '#00796b';

export function distanciaCota(pontos) {
  if (!pontos || pontos.length < 2) return 0;
  const [a, b] = pontos;
  const [e, n] = emMetros(a[0], a[1], b[0], b[1]);
  return Math.hypot(e, n);
}

const num = (v, casas) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

// "12,40 m" (trena) ou "≈ 12,4 m" (mapa)
export function textoCota(c) {
  const t = Number(c?.medida_m);
  if (c?.medida_m !== null && c?.medida_m !== undefined && c?.medida_m !== '' && Number.isFinite(t) && t > 0) return `${num(t, 2)} m`;
  return `≈ ${num(distanciaCota(c?.pontos), 1)} m`;
}

export const temTrena = (c) => {
  const t = Number(c?.medida_m);
  return c?.medida_m !== null && c?.medida_m !== undefined && c?.medida_m !== '' && Number.isFinite(t) && t > 0;
};

export function svgCota(largura = 26, altura = 14) {
  return `<svg width="${largura}" height="${altura}" viewBox="0 0 26 14" aria-hidden="true"><line x1="3" y1="9" x2="23" y2="9" stroke="${COR_COTA}" stroke-width="2"/><line x1="3" y1="4" x2="3" y2="13" stroke="${COR_COTA}" stroke-width="2"/><line x1="23" y1="4" x2="23" y2="13" stroke="${COR_COTA}" stroke-width="2"/><path d="M3 9l5-3v6zM23 9l-5-3v6z" fill="${COR_COTA}"/></svg>`;
}

// ângulo da linha na tela (graus), igual em qualquer zoom (projeção conforme)
function anguloTela(a, b) {
  const pa = L.CRS.EPSG3857.project(L.latLng(a[0], a[1]));
  const pb = L.CRS.EPSG3857.project(L.latLng(b[0], b[1]));
  return (Math.atan2(-(pb.y - pa.y), pb.x - pa.x) * 180) / Math.PI;
}

export class CotaNoMapa {
  constructor(mapa, cota, { editavel = false, aoTocar, aoMudar } = {}) {
    this.mapa = mapa;
    this.cota = { ...cota, pontos: (cota.pontos || []).map((p) => [...p]) };
    this.editavel = editavel;
    this.aoTocar = aoTocar;
    this.aoMudar = aoMudar;
    this.selecionada = false;
    this.vertices = [];
    this.linha = L.polyline(this.cota.pontos, this.estilo()).addTo(mapa);
    this.pontas = [0, 1].map(() => L.marker([0, 0], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ponta-cota', html: '<i></i>', iconSize: [0, 0] }) }));
    this.rotulo = L.marker([0, 0], { zIndexOffset: 380, keyboard: false, icon: this.icone() });
    this.rotulo.on('click', (e) => { L.DomEvent.stopPropagation(e); this.aoTocar?.(this); });
    this.desenhar();
  }

  get medida() { return distanciaCota(this.cota.pontos); }

  estilo() {
    return { color: COR_COTA, weight: this.selecionada ? 3.5 : 2.2, opacity: 0.95, interactive: false, dashArray: this.cota.pontos.length < 2 ? '4 4' : null };
  }

  icone() {
    const pts = this.cota.pontos;
    let ang = pts.length === 2 ? anguloTela(pts[0], pts[1]) : 0;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const txt = pts.length === 2 ? textoCota(this.cota) : '1º ponto';
    return L.divIcon({
      className: `rotulo-cota${this.selecionada ? ' ativo' : ''}${temTrena(this.cota) ? ' trena' : ''}`,
      html: `<span style="transform: translate(-50%, -50%) rotate(${-ang}deg) translateY(-11px)">${esc(txt)}</span>`,
      iconSize: null,
    });
  }

  desenhar() {
    const pts = this.cota.pontos;
    this.linha.setLatLngs(pts);
    this.linha.setStyle(this.estilo());
    const ang = pts.length === 2 ? anguloTela(pts[0], pts[1]) : 0;
    this.pontas.forEach((m, i) => {
      if (pts[i]) {
        m.setLatLng(pts[i]);
        if (!this.mapa.hasLayer(m)) m.addTo(this.mapa);
        const el = m.getElement();
        if (el) el.style.setProperty('--ang', `${-ang + 90}deg`);
      } else if (this.mapa.hasLayer(m)) m.remove();
    });
    if (pts.length) {
      const meio = pts.length === 2 ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] : pts[0];
      this.rotulo.setLatLng(meio);
      this.rotulo.setIcon(this.icone());
      if (!this.mapa.hasLayer(this.rotulo)) this.rotulo.addTo(this.mapa);
    } else if (this.mapa.hasLayer(this.rotulo)) this.rotulo.remove();
    if (this.selecionada && this.editavel) this.criarVertices();
  }

  criarVertices() {
    this.vertices.forEach((m) => m.remove());
    this.vertices = this.cota.pontos.map((p, i) => {
      const m = L.marker(p, {
        draggable: true,
        zIndexOffset: 900,
        icon: L.divIcon({ className: 'vertice-rede vertice-cota', iconSize: [16, 16], iconAnchor: [8, 8] }),
      }).addTo(this.mapa);
      m.on('drag', (e) => {
        const ll = e.target.getLatLng();
        this.cota.pontos[i] = [ll.lat, ll.lng];
        this.linha.setLatLngs(this.cota.pontos);
      });
      m.on('dragend', () => { this.desenhar(); this.aoMudar?.(this, i); });
      m.on('click', (e) => { L.DomEvent.stopPropagation(e); this.aoTocar?.(this); });
      return m;
    });
  }

  adicionarPonto(latlng) {
    if (this.cota.pontos.length >= 2) return;
    this.cota.pontos.push([latlng[0], latlng[1]]);
    this.desenhar();
  }

  selecionar(sim) {
    this.selecionada = sim;
    if (!sim) { this.vertices.forEach((m) => m.remove()); this.vertices = []; }
    this.desenhar();
  }

  atualizar(campos) {
    Object.assign(this.cota, campos);
    if (campos.pontos) this.cota.pontos = campos.pontos.map((p) => [...p]);
    this.desenhar();
  }

  remover() {
    this.vertices.forEach((m) => m.remove());
    this.linha.remove();
    this.pontas.forEach((m) => m.remove());
    this.rotulo.remove();
  }
}
