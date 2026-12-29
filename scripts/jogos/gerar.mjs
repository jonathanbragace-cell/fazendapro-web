// Gera, a partir dos jogos originais (jogos-originais/*.html, sem nenhuma alteração):
//   1. src/lib/jogos/motores/<jogo>.js  — o motor do jogo para o SERVIDOR: as seções
//      1 (dados), 2 (jogo) e 3 (regras) copiadas letra por letra, dentro de uma função.
//   2. public/partida/<jogo>.html       — o jogo para o APARELHO, com a camada de rede:
//      só a seção 6 (tela) recebe trechos novos; regras, mapas e perguntas não mudam.
//
// Uso: node scripts/jogos/gerar.mjs
// Cada troca abaixo precisa achar o trecho original exatamente uma vez; se não achar,
// o script para sem gravar nada (sinal de que o jogo original mudou).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const JOGOS = ['brasil', 'americas']

function uma(texto, trecho, onde) {
  const n = texto.split(trecho).length - 1
  if (n !== 1) throw new Error(`${onde}: esperava 1 ocorrência, achei ${n}: ${trecho.slice(0, 80)}`)
}

function troca(texto, de, para, onde) {
  uma(texto, de, onde)
  return texto.replace(de, () => para)
}

// ---------------------------------------------------------------------------
// 1. Motor para o servidor
// ---------------------------------------------------------------------------
function motor(html, id, sha) {
  const ini = '<script>\n{\n"use strict";\n'
  const fim = '/* ===== 4. O computador'
  uma(html, ini, id)
  uma(html, fim, id)
  const codigo = html.slice(html.indexOf(ini) + ini.length, html.indexOf(fim))
  return `/* eslint-disable */
// GERADO por scripts/jogos/gerar.mjs a partir de jogos-originais/${id}.html
// (sha256 ${sha}). Não edite à mão: rode o gerador.
// Seções 1 a 3 do jogo, copiadas sem mudança: dados, perguntas e regras.
export default function criaMotor() {
"use strict";
${codigo}
const id = Object.keys(PACOTES)[0];
carrega(PACOTES[id]);
return { id, novaPartida, joga, MAX };
}
`
}

const TIPOS = `// GERADO por scripts/jogos/gerar.mjs. Não edite à mão.
export interface MotorJogo {
  id: string
  MAX: number
  novaPartida(modo: string, nomes: string[], idades: number[]): Record<string, unknown>
  joga(S: Record<string, unknown>, acao: Record<string, unknown>): boolean
}
export default function criaMotor(): MotorJogo
`

// ---------------------------------------------------------------------------
// 2. Jogo para o aparelho, em rede
// ---------------------------------------------------------------------------
const REDE = String.raw`
/* ===== Rede (sala com código) — acrescentado para jogar à distância. =====
   A partida (S) mora no servidor. Este aparelho só mostra S e manda a ação para o
   servidor, que confere se é a vez deste jogador e roda joga(S, ação). */
const SALA=new URLSearchParams(location.search).get("sala"), REDE=!!SALA;
let EU=0, ANFITRIAO=false, VERSAO=-1, ENVIANDO=false, OFF=false;
const RT=()=>({
  pt:{conectando:"Conectando à sala…",espera:n=>"Vez de "+n+". Espere a sua vez.",sala:"Voltar para a sala",semRede:"Sem conexão. Tentando de novo…",outra:"English"},
  en:{conectando:"Connecting to the room…",espera:n=>"It is "+n+"'s turn. Wait for yours.",sala:"Back to the room",semRede:"No connection. Trying again…",outra:"Português"}
}[L]||{});
const chaveSala=()=>{try{return JSON.parse(localStorage.getItem("sala:"+SALA))?.token||""}catch(e){return ""}};
const vaiSala=()=>{location.href="/sala/"+encodeURIComponent(SALA)};
const avisoRede=()=>S.fase==="fim"?"":OFF?'<p class="dica">'+RT().semRede+"</p>":S.vez!==EU?'<p class="dica">'+RT().espera(quem(S.vez))+"</p>":"";
function recebe(x){
  if(!x) return; EU=x.eu; ANFITRIAO=x.anfitriao;
  if(x.status!=="jogando"||!x.partida) return vaiSala();
  if(x.versao!==VERSAO){VERSAO=x.versao;S=x.partida;regFoco=null}
}
async function pedeSala(corpo){
  ENVIANDO=true; pinta();
  try{
    const r=await fetch("/api/sala/"+encodeURIComponent(SALA),{method:"POST",cache:"no-store",headers:{"content-type":"application/json","x-sala-token":chaveSala()},body:JSON.stringify(corpo)});
    if(r.status===401||r.status===404) return vaiSala();
    const d=await r.json().catch(()=>null); OFF=false; if(d&&d.sala) recebe(d.sala);
  }catch(e){OFF=true}
  finally{ENVIANDO=false; pinta()}
}
function envia(a){ if(!S||S.fase==="fim"||S.vez!==EU||ENVIANDO) return; pedeSala({t:"jogada",a,v:VERSAO}) }
async function puxa(){
  try{
    const r=await fetch("/api/sala/"+encodeURIComponent(SALA)+"?v="+VERSAO,{cache:"no-store",headers:{"x-sala-token":chaveSala()}});
    if(r.status===401||r.status===404) return vaiSala();
    const d=await r.json(), antes=OFF; OFF=false;
    if(d.sala&&!ENVIANDO){recebe(d.sala);pinta()} else if(antes) pinta();
  }catch(e){ if(!OFF){OFF=true;if(S)pinta()} }
}
function conecta(){
  if(!chaveSala()) return vaiSala();
  puxa(); setInterval(()=>{if(!ENVIANDO&&!document.hidden)puxa()},1500);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)puxa()});
}
`

const TROCAS = [
  // estado da rede, logo depois do estado da tela
  ['let S=null, conf={modo:"dois",n:2,nomes:[],idades:[]}, regFoco=null, salvo=null, relogio=0, narra="";\n',
   'let S=null, conf={modo:"dois",n:2,nomes:[],idades:[]}, regFoco=null, salvo=null, relogio=0, narra="";\n' + REDE],
  // em rede a partida fica no servidor, não no aparelho
  ['const guarda=()=>{if(S){', 'const guarda=()=>{if(S&&!REDE){'],
  // "passe o aparelho" não vale quando cada um joga no seu
  ['${S.modo!=="pc"&&!prim?', '${S.modo!=="pc"&&!REDE&&!prim?'],
  // fim da partida: só o anfitrião recomeça; todos podem voltar para a sala
  ['${btn("denovo",X.denovo,"forte")}${btn("mudar",X.mudar)}',
   '${REDE?(ANFITRIAO?btn("denovo",X.denovo,"forte"):"")+btn("sairsala",RT().sala):btn("denovo",X.denovo,"forte")+btn("mudar",X.mudar)}'],
  // tela: aviso de vez, botões travados fora da vez, idioma e volta para a sala no rodapé
  ['  $("acao").innerHTML=S?telaAcao():telaInicio();\n  $("rodape").innerHTML=btn("regras",X.comoJogar)+(S&&S.fase!=="fim"?btn("sair",X.sair):"");\n  if(S?.fase==="fim"&&S.vencedor&&!ehPC(S,S.vencedor)&&!S.anotado)',
   '  $("acao").innerHTML=REDE?(S?avisoRede()+telaAcao():"<h2>"+RT().conectando+"</h2>"):S?telaAcao():telaInicio();\n'
   + '  if(REDE&&S&&S.fase!=="fim"&&(S.vez!==EU||ENVIANDO)) $("acao").querySelectorAll("[data-ac]").forEach(b=>b.disabled=true);\n'
   + '  const outraL=Object.keys(P.falas).find(l=>l!==L);\n'
   + '  $("rodape").innerHTML=REDE?btn("regras",X.comoJogar)+(outraL?btn("idioma",RT().outra,"",`data-l="${outraL}" lang="${outraL}"`):"")+btn("sairsala",RT().sala):btn("regras",X.comoJogar)+(S&&S.fase!=="fim"?btn("sair",X.sair):"");\n'
   + '  if(!REDE&&S?.fase==="fim"&&S.vencedor&&!ehPC(S,S.vencedor)&&!S.anotado)'],
  // toque no mapa vai para o servidor
  ['function tocou(s){ if(!S||ehPC(S,S.vez)) return; regFoco=null; joga(S,{t:"toca",s}); pinta() }',
   'function tocou(s){ if(!S||ehPC(S,S.vez)) return; regFoco=null; if(REDE) return envia({t:"toca",s}); joga(S,{t:"toca",s}); pinta() }'],
  // toda jogada dos botões vai para o servidor
  ['const faz=(a)=>{narra="";joga(S,a);rodaPC()};', 'const faz=(a)=>{narra="";if(REDE) return envia(a);joga(S,a);rodaPC()};'],
  ['denovo(){S=novaPartida(S.modo,S.nomes.slice(1),S.idades.slice(1))}, mudar(){deVolta();S=null},',
   'denovo(){if(REDE) return pedeSala({t:"denovo"});S=novaPartida(S.modo,S.nomes.slice(1),S.idades.slice(1))}, mudar(){deVolta();S=null}, sairsala(){vaiSala()},'],
  // ao abrir: em rede, conecta na sala em vez de retomar partida guardada no aparelho
  ['  abre(id);\n  const x=recupera(d?.S);', '  abre(id);\n  if(REDE) conecta();\n  const x=REDE?null:recupera(d?.S);'],
]

function rede(html, id) {
  let out = html
  for (const [de, para] of TROCAS) out = troca(out, de, para, id)
  return out
}

mkdirSync(join(RAIZ, 'src/lib/jogos/motores'), { recursive: true })
mkdirSync(join(RAIZ, 'public/partida'), { recursive: true })
const saidas = []
for (const id of JOGOS) {
  const html = readFileSync(join(RAIZ, 'jogos-originais', id + '.html'), 'utf8')
  const sha = createHash('sha256').update(html).digest('hex')
  saidas.push([`src/lib/jogos/motores/${id}.js`, motor(html, id, sha)])
  saidas.push([`src/lib/jogos/motores/${id}.d.ts`, TIPOS])
  saidas.push([`public/partida/${id}.html`, rede(html, id)])
}
for (const [arq, txt] of saidas) writeFileSync(join(RAIZ, arq), txt)
console.log('gerados:\n' + saidas.map(s => '  ' + s[0]).join('\n'))
