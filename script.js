/* =========================================================
   NeoRealms Studios · Grabador CNC
   Lógica de la aplicación
   ---------------------------------------------------------
   1. Fuente vectorial de un solo trazo (mayúsculas, minúsculas,
      números y caracteres especiales)
   2. Motor de composición de texto (horizontal / vertical /
      inclinado / radial) con punto de inicio configurable
   3. Motor de vista previa (canvas 2D)
   4. Conversión de unidades mm <-> in
   5. Generador de G-code con retracción antes de cada G0,
      retoma de profundidad después del G0 y compensación
      de longitud de herramienta (G43 / G49)
========================================================= */

/* ---------- 0. AYUDANTE PARA CURVAS (arcos elípticos) ---------- */
// Genera puntos de un arco elíptico. Ángulos en grados,
// convención estándar: 0°=+X, 90°=+Y (sentido antihorario).
function arcPts(cx, cy, rx, ry, a0, a1, steps){
  const pts = [];
  for(let i=0;i<=steps;i++){
    const t = a0 + (a1-a0)*(i/steps);
    const rad = t*Math.PI/180;
    pts.push([ +(cx+rx*Math.cos(rad)).toFixed(3), +(cy+ry*Math.sin(rad)).toFixed(3) ]);
  }
  return pts;
}

/* ---------- 1. FUENTE VECTORIAL ----------
   Rejilla común: línea base = 0
   Mayúsculas / dígitos: alto de caja = 10
   Minúsculas: x-height ≈ 6.5, ascendentes hasta 10, descendentes hasta -3
*/
const FONT = {
  // ----- MAYÚSCULAS -----
  'A': [[[0,0],[3,10],[6,0]], [[1.2,3.3],[4.8,3.3]]],
  'B': [[[0,0],[0,10]], [[0,10],[3.5,10],[4.5,9],[4.5,7.5],[3.5,6.5],[0,6.5]], [[0,6.5],[4,6.5],[5,5.5],[5,1.5],[4,0],[0,0]]],
  'C': [[[6,8],[4.5,10],[1.5,10],[0,8],[0,2],[1.5,0],[4.5,0],[6,2]]],
  'D': [[[0,0],[0,10]], [[0,10],[3.5,10],[5.5,8],[5.5,2],[3.5,0],[0,0]]],
  'E': [[[6,10],[0,10],[0,0],[6,0]], [[0,5],[4,5]]],
  'F': [[[6,10],[0,10],[0,0]], [[0,5],[4,5]]],
  'G': [[[6,8],[4.5,10],[1.5,10],[0,8],[0,2],[1.5,0],[4.5,0],[6,2],[6,4],[3.5,4]]],
  'H': [[[0,0],[0,10]], [[6,0],[6,10]], [[0,5],[6,5]]],
  'I': [[[3,0],[3,10]]],
  'J': [[[6,10],[6,2],[4.5,0],[2,0],[0.5,2]]],
  'K': [[[0,0],[0,10]], [[0,5],[6,10]], [[0,5],[6,0]]],
  'L': [[[0,10],[0,0],[6,0]]],
  'M': [[[0,0],[0,10],[3.5,4],[7,10],[7,0]]],
  'N': [[[0,0],[0,10],[6,0],[6,10]]],
  'O': [[[1.5,0],[0,2],[0,8],[1.5,10],[4.5,10],[6,8],[6,2],[4.5,0],[1.5,0]]],
  'P': [[[0,0],[0,10]], [[0,10],[4,10],[5,9],[5,7],[4,6],[0,6]]],
  'Q': [[[1.5,0],[0,2],[0,8],[1.5,10],[4.5,10],[6,8],[6,2],[4.5,0],[1.5,0]], [[3.5,2.5],[6,-1.5]]],
  'R': [[[0,0],[0,10]], [[0,10],[4,10],[5,9],[5,7],[4,6],[0,6]], [[2,6],[5,0]]],
  'S': [[[6,8],[4.5,10],[1.5,10],[0,8.5],[1,7],[5,3],[6,1.5],[4.5,0],[1.5,0],[0,2]]],
  'T': [[[0,10],[6,10]], [[3,10],[3,0]]],
  'U': [[[0,10],[0,2],[1.5,0],[4.5,0],[6,2],[6,10]]],
  'V': [[[0,10],[3,0],[6,10]]],
  'W': [[[0,10],[1.75,0],[3.5,6],[5.25,0],[7,10]]],
  'X': [[[0,10],[6,0]], [[0,0],[6,10]]],
  'Y': [[[0,10],[3,5],[3,0]], [[6,10],[3,5]]],
  'Z': [[[0,10],[6,10],[0,0],[6,0]]],
  'Ñ': [[[0,0],[0,10],[6,0],[6,10]], [[1,11.5],[2,12.2],[4,10.8],[5,11.5]]],
  // ----- DÍGITOS -----
  '0': [[[1.5,0],[0,2],[0,8],[1.5,10],[4.5,10],[6,8],[6,2],[4.5,0],[1.5,0]], [[1,1],[5,9]]],
  '1': [[[1.5,8],[3,10],[3,0]], [[1.5,0],[4.5,0]]],
  '2': [[[0,7.5],[0,8.5],[1.5,10],[4.5,10],[6,8.5],[6,7],[0,0],[6,0]]],
  '3': [[[0,9],[1.5,10],[4.5,10],[6,8.5],[6,6.5],[4.5,5.5],[6,4.5],[6,1.5],[4.5,0],[1.5,0],[0,1]]],
  '4': [[[4.5,10],[0,3],[6,3]], [[4.5,10],[4.5,0]]],
  '5': [[[6,10],[0,10],[0,5.5],[4,5.5],[6,4],[6,1.5],[4.5,0],[1.5,0],[0,1.5]]],
  '6': [[[5.5,9],[4,10],[1.5,10],[0,7],[0,2],[1.5,0],[4.5,0],[6,2],[6,4],[4.5,5.5],[1.5,5.5],[0,4]]],
  '7': [[[0,10],[6,10],[2,0]]],
  '8': [[[1.5,5.5],[0,7],[0,8.5],[1.5,10],[4.5,10],[6,8.5],[6,7],[4.5,5.5],[1.5,5.5],[0,4],[0,1.5],[1.5,0],[4.5,0],[6,1.5],[6,4],[4.5,5.5]]],
  '9': [[[6,6],[4.5,5.5],[1.5,5.5],[0,4],[0,2],[1.5,0],[4.5,0],[6,2],[6,8],[4.5,10],[2,10],[0.5,9]]],
  // ----- SIGNOS BÁSICOS -----
  '.': [[[2.7,0],[3.3,0]]],
  ',': [[[3.2,0],[2.6,-1.2]]],
  "'": [[[3,10],[3,7.5]]],
  '-': [[[1,5],[5,5]]],
  ':': [[[3,7],[3,7.6]], [[3,2],[3,2.6]]],
  '!': [[[3,10],[3,3]], [[3,0.8],[3,0]]],
  ' ': []
};

// ----- MINÚSCULAS (usan arcPts para las curvas) -----
const FONT_LOWER = {
  'a': [ arcPts(2.5,3.4,2.5,3.4,0,360,14), [[5,6.4],[5,0]] ],
  'b': [ [[0,0],[0,10]], arcPts(2.8,3.3,2.5,3.3,0,360,14) ],
  'c': [ arcPts(2.9,3.3,2.7,3.3,25,335,14) ],
  'd': [ [[5.4,0],[5.4,10]], arcPts(2.7,3.3,2.5,3.3,0,360,14) ],
  'e': [ arcPts(2.8,3.1,2.8,3.1,15,345,14), [[0.2,3.3],[5.3,3.3]] ],
  'f': [ [[1.8,0],[1.8,8.2],[2.6,10],[4,10]], [[0.3,6],[3.6,6]] ],
  'g': [ arcPts(2.6,3.3,2.5,3.3,0,360,14), [[5.1,3.3],[5.1,-1.5],[4,-3],[2.3,-3],[1,-2.2]] ],
  'h': [ [[0,0],[0,10]], [[0,5.7],[1.3,6.6],[2.3,5.8],[2.3,0]] ],
  'i': [ [[2.5,0],[2.5,6.4]], [[2.5,8.3],[2.5,9]] ],
  'j': [ [[3.3,6.4],[3.3,-1.5],[2.3,-3],[1,-2.7]], [[3.3,8.3],[3.3,9]] ],
  'k': [ [[0,0],[0,10]], [[0,3.7],[4.8,6.5]], [[1,4],[4.8,0]] ],
  'l': [ [[1.5,0],[1.5,10]] ],
  'm': [ [[0,0],[0,6.5],[1.3,6.5],[2.6,3],[3.9,6.5],[5.2,6.5],[5.2,0]] ],
  'n': [ [[0,0],[0,6.5],[4.3,0],[4.3,6.5]] ],
  'ñ': [ [[0,0],[0,6.5],[4.3,0],[4.3,6.5]], [[1,8.2],[1.8,8.9],[3.2,7.9],[4,8.5]] ],
  'o': [ arcPts(2.75,3.25,2.75,3.25,0,360,16) ],
  'p': [ [[0,-3],[0,6.5]], arcPts(2.7,3.3,2.6,3.3,0,360,14) ],
  'q': [ [[5.4,-3],[5.4,6.5]], arcPts(2.6,3.3,2.6,3.3,0,360,14) ],
  'r': [ [[0,0],[0,6.5]], [[0,5],[1,6.3],[2.3,6.5],[3.3,6]] ],
  's': [ [[4.3,5.2],[3.2,6.5],[1,6.5],[0,5.5],[0.7,4.5],[3.6,2],[4.3,1],[3.2,0],[1,0],[0,1]] ],
  't': [ [[2.2,9],[2.2,1.3],[3.2,0]], [[0.5,6.5],[4,6.5]] ],
  'u': [ [[0,6.5],[0,1.8],[1.2,0],[3,0],[4.2,1.8],[4.2,6.5]] ],
  'v': [ [[0,6.5],[2.4,0],[4.8,6.5]] ],
  'w': [ [[0,6.5],[1.2,0],[2.4,4.5],[3.6,0],[4.8,6.5]] ],
  'x': [ [[0,6.5],[4.4,0]], [[0,0],[4.4,6.5]] ],
  'y': [ [[0,6.5],[2.2,0.5]], [[4.4,6.5],[1.3,-3]] ],
  'z': [ [[0,6.5],[4.3,6.5],[0,0],[4.3,0]] ]
};

// ----- CARACTERES ESPECIALES ADICIONALES -----
const FONT_SPECIAL = {
  '?': [ [[0.5,8.5],[1,10],[3,10],[4.2,9],[4.2,7.3],[2.2,5.7],[2.2,4.3]], [[2.2,0],[2.2,0.8]] ],
  '(': [ [[4,10],[2.3,8],[1.3,5],[2.3,2],[4,0]] ],
  ')': [ [[2,10],[3.7,8],[4.7,5],[3.7,2],[2,0]] ],
  '&': [ [[5,0],[1.2,6],[1.2,8],[2.2,10],[3.6,9.6],[3.6,8],[0.3,3],[0.3,1.2],[1.6,0],[3,0.5],[5,3]] ],
  '@': [ arcPts(3,5,3,4,90,420,16), arcPts(3.2,4.8,1.3,1.7,0,360,10) ],
  '#': [ [[1.5,0],[1.5,10]], [[4.5,0],[4.5,10]], [[0,3.2],[6,3.2]], [[0,6.8],[6,6.8]] ],
  '+': [ [[3,1],[3,7]], [[0,4],[6,4]] ],
  '=': [ [[0,3],[6,3]], [[0,6],[6,6]] ],
  '/': [ [[0,0],[6,10]] ],
  '\\': [ [[0,10],[6,0]] ],
  '_': [ [[0,-1],[6,-1]] ],
  '"': [ [[2,10],[2,8]], [[4,10],[4,8]] ],
  ';': [ [[3,7],[3,7.6]], [[3.2,0],[2.6,-1.2]] ],
  '*': [ [[3,3],[3,9]], [[0.5,4.5],[5.5,7.5]], [[0.5,7.5],[5.5,4.5]] ],
  '%': [ [[0,0],[6,10]], arcPts(1.3,8.5,1.3,1.5,0,360,8), arcPts(4.7,1.5,1.3,1.5,0,360,8) ],
  '$': [ [[6,8],[4.5,10],[1.5,10],[0,8.5],[1,7],[5,3],[6,1.5],[4.5,0],[1.5,0],[0,2]], [[3,11],[3,-1]] ]
};

Object.assign(FONT, FONT_LOWER, FONT_SPECIAL);

const ADV_DEFAULT = 8;
const ADV = {
  ' ':5,'.':4,',':4,"'":4,'-':6,':':5,'!':5,'I':5,'1':6,'M':10,'W':10,'J':7,
  'i':4,'j':5,'l':4,'m':8.5,'w':7.5,'t':6,'f':6.5,'ñ':7,
  '?':7,'(':5,')':5,'&':7,'@':8.5,'#':8,'+':8,'=':8,'/':7,'\\':7,'_':7,'"':6,';':5,'*':7,'%':8.5,'$':7
};

function advanceOf(ch){
  if(ADV[ch] !== undefined) return ADV[ch];
  if(/[a-zñ]/.test(ch)) return 7; // minúsculas por defecto
  return ADV_DEFAULT;
}

// Quita acentos (mantiene mayúsculas/minúsculas y Ñ/ñ)
function normalizeText(str){
  return str
    .replace(/[ÁÀÂÄ]/g,'A').replace(/[áàâä]/g,'a')
    .replace(/[ÉÈÊË]/g,'E').replace(/[éèêë]/g,'e')
    .replace(/[ÍÌÎÏ]/g,'I').replace(/[íìîï]/g,'i')
    .replace(/[ÓÒÔÖ]/g,'O').replace(/[óòôö]/g,'o')
    .replace(/[ÚÙÛÜ]/g,'U').replace(/[úùûü]/g,'u');
}

/* ---------- 2. MOTOR DE COMPOSICIÓN ---------- */
// Devuelve: { strokes: [ [[x,y],[x,y],...], ... ] (ya posicionados,
//             incluye punto de inicio), unsupported: Set, boundingWidth }
function composeText(text, sizeMm, mode, angleDeg, radiusMm, startX, startY){
  startX = startX || 0;
  startY = startY || 0;
  const clean = normalizeText(text);
  const scale = sizeMm / 10; // 10 unidades = altura de mayúscula
  const unsupported = new Set();
  const chars = clean.split('');

  let totalAdvance = 0;
  const advances = chars.map(ch=>{
    const a = advanceOf(ch) * scale;
    totalAdvance += a;
    return a;
  });

  let strokes = [];

  if(mode === 'radial'){
    const R = Math.max(radiusMm, 1);
    const totalAngleRad = totalAdvance / R;
    let thetaEdge = Math.PI/2 + totalAngleRad/2; // inicia arriba, hacia la izquierda
    chars.forEach((ch,i)=>{
      const glyph = FONT[ch];
      if(glyph === undefined){ unsupported.add(ch); }
      const rot = thetaEdge - Math.PI/2;
      const ox = R*Math.cos(thetaEdge);
      const oy = R*Math.sin(thetaEdge);
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      if(glyph){
        glyph.forEach(poly=>{
          const tp = poly.map(([lx,ly])=>{
            const sx = lx*scale, sy = ly*scale;
            const rx = sx*cosR - sy*sinR;
            const ry = sx*sinR + sy*cosR;
            return [ +(ox+rx).toFixed(4), +(oy+ry).toFixed(4) ];
          });
          if(tp.length) strokes.push(tp);
        });
      }
      thetaEdge -= advances[i]/R;
    });
  } else {
    let rot;
    if(mode === 'horizontal') rot = 0;
    else if(mode === 'vertical') rot = Math.PI/2;
    else rot = (angleDeg||0) * Math.PI/180; // inclinado

    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    let cum = 0;
    chars.forEach((ch,i)=>{
      const glyph = FONT[ch];
      if(glyph === undefined){ unsupported.add(ch); }
      const ox = cum*cosR, oy = cum*sinR;
      if(glyph){
        glyph.forEach(poly=>{
          const tp = poly.map(([lx,ly])=>{
            const sx = lx*scale, sy = ly*scale;
            const rx = sx*cosR - sy*sinR;
            const ry = sx*sinR + sy*cosR;
            return [ +(ox+rx).toFixed(4), +(oy+ry).toFixed(4) ];
          });
          if(tp.length) strokes.push(tp);
        });
      }
      cum += advances[i];
    });
  }

  // Aplicar punto de inicio (origen del grabado)
  if(startX !== 0 || startY !== 0){
    strokes = strokes.map(poly => poly.map(([x,y]) => [ +(x+startX).toFixed(4), +(y+startY).toFixed(4) ]));
  }

  return { strokes, unsupported, boundingWidth: totalAdvance };
}

/* ---------- 3. CONVERSIÓN DE UNIDADES ---------- */
let currentUnit = 'mm';
const LENGTH_FIELD_IDS = ['startX','startY','textSize','depth','retractZ','feed','plungeFeed','radiusInput'];
const MM_PER_IN = 25.4;

function convertUnits(newUnit){
  if(newUnit === currentUnit) return;
  const factor = newUnit === 'in' ? (1/MM_PER_IN) : MM_PER_IN; // de currentUnit a newUnit
  const decimals = newUnit === 'in' ? 5 : 3;
  LENGTH_FIELD_IDS.forEach(id=>{
    const el = document.getElementById(id);
    const val = parseFloat(el.value);
    if(!isNaN(val)){
      el.value = +(val*factor).toFixed(decimals);
    }
  });
  currentUnit = newUnit;
  updateUnitLabels();
}

function updateUnitLabels(){
  const label = currentUnit === 'in' ? 'in' : 'mm';
  document.querySelectorAll('.unit-tag-len, .unit-tag-feed').forEach(el => el.textContent = label);
}

/* ---------- 4. VISTA PREVIA (canvas) ---------- */
const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d');

function currentMode(){
  return document.querySelector('input[name="orientation"]:checked').value;
}

function readFloat(id, fallback){
  const v = parseFloat(document.getElementById(id).value);
  return isNaN(v) ? fallback : v;
}

// Da formato a los valores de avance F: si es un número entero, se
// escribe con un punto al final (p. ej. 100 -> "100."), como exige
// la convención de algunos controles CNC.
function fmtFeed(v){
  return Number.isInteger(v) ? (v+'.') : String(v);
}

function redrawPreview(){
  const text = document.getElementById('textInput').value || '';
  const size = readFloat('textSize', 10);
  const mode = currentMode();
  const angle = readFloat('angleInput', 0);
  const radius = readFloat('radiusInput', 40);
  const startX = readFloat('startX', 0);
  const startY = readFloat('startY', 0);

  const result = composeText(text, size, mode, angle, radius, startX, startY);
  const strokes = result.strokes;

  ctx.clearRect(0,0,canvas.width,canvas.height);

  if(strokes.length === 0){
    document.getElementById('metaStrokes').textContent = '0';
    document.getElementById('metaWidth').textContent = '—';
    document.getElementById('metaSupported').textContent = result.unsupported.size ? ('faltan: '+[...result.unsupported].join(' ')) : 'OK';
    return;
  }

  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  strokes.forEach(poly=>poly.forEach(([x,y])=>{
    if(x<minX)minX=x; if(x>maxX)maxX=x;
    if(y<minY)minY=y; if(y>maxY)maxY=y;
  }));
  const w = Math.max(maxX-minX, 1);
  const h = Math.max(maxY-minY, 1);
  const pad = 40;
  const scaleFit = Math.min((canvas.width-pad*2)/w, (canvas.height-pad*2)/h);
  const offX = (canvas.width - w*scaleFit)/2 - minX*scaleFit;
  const offY = (canvas.height - h*scaleFit)/2 - minY*scaleFit;

  ctx.strokeStyle = '#4fd6ea';
  ctx.lineWidth = Math.max(1.6, size*0.06);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(79,214,234,.55)';
  ctx.shadowBlur = 6;

  strokes.forEach(poly=>{
    ctx.beginPath();
    poly.forEach(([x,y], idx)=>{
      const px = x*scaleFit + offX;
      const py = canvas.height - (y*scaleFit + offY);
      if(idx===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
    });
    ctx.stroke();
  });

  // marca del punto de inicio (origen X0,Y0 del grabado)
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 1;
  const ox = startX*scaleFit+offX, oy = canvas.height-(startY*scaleFit+offY);
  ctx.beginPath();
  ctx.moveTo(ox-8,oy); ctx.lineTo(ox+8,oy);
  ctx.moveTo(ox,oy-8); ctx.lineTo(ox,oy+8);
  ctx.stroke();

  document.getElementById('metaStrokes').textContent = strokes.length;
  document.getElementById('metaWidth').textContent = result.boundingWidth.toFixed(2)+' '+currentUnit;
  document.getElementById('metaSupported').textContent = result.unsupported.size ? ('faltan: '+[...result.unsupported].join(' ')) : 'OK';
  const orientLabels = {
    horizontal:'Horizontal',
    vertical:'Vertical',
    inclinado:'Inclinado ('+angle+'°)',
    radial:'Radial (R='+radius+currentUnit+')'
  };
  document.getElementById('metaOrient').textContent = orientLabels[mode];
}

/* ---------- 5. GENERADOR DE G-CODE ---------- */
function buildGcode(){
  const unit = document.getElementById('unitSelect').value;
  const workOffset = document.getElementById('workOffset').value;
  const tool = parseInt(document.getElementById('toolNumber').value) || 1;
  const rpm = parseFloat(document.getElementById('rpm').value) || 0;
  const feed = readFloat('feed', 500);
  const plungeFeed = readFloat('plungeFeed', 200);
  const retractZ = readFloat('retractZ', 5);
  const depth = Math.abs(readFloat('depth', 0));
  const startX = readFloat('startX', 0);
  const startY = readFloat('startY', 0);
  const text = document.getElementById('textInput').value || '';
  const size = readFloat('textSize', 10);
  const mode = currentMode();
  const angle = readFloat('angleInput', 0);
  const radius = readFloat('radiusInput', 40);

  const result = composeText(text, size, mode, angle, radius, startX, startY);
  const strokes = result.strokes;
  const targetZ = -depth;

  const lines = [];
  lines.push('%');
  lines.push('(NeoRealms Studios - Grabador CNC)');
  lines.push('(Texto: "'+text+'")');
  lines.push('(Orientacion: '+mode+(mode==='inclinado' ? ' '+angle+'deg' : '')+(mode==='radial' ? ' R'+radius+unit : '')+')');
  lines.push('(Tamano: '+size+unit+'  Profundidad: '+depth+unit+'  Origen: X'+startX+' Y'+startY+')');
  lines.push('(Generado: '+new Date().toLocaleString()+')');
  lines.push(unit === 'in' ? 'G20 (unidades en pulgadas)' : 'G21 (unidades en milimetros)');
  lines.push('G90 (coordenadas absolutas)');
  lines.push('G17 (plano de trabajo XY)');
  lines.push(workOffset+' (cero pieza seleccionado)');
  lines.push('T'+tool+' M6 (cambio de herramienta)');

  if(strokes.length > 0){
    const [fx,fy] = strokes[0][0];
    lines.push('G0 X'+fx.toFixed(4)+' Y'+fy.toFixed(4)+' (posicion inicial en X y Y)');
  }

  lines.push('G43 H'+tool+' Z'+retractZ.toFixed(4)+' (compensacion de longitud de herramienta)');
  lines.push('S'+rpm+' M3 (encendido de husillo) F'+fmtFeed(feed)+' (avance de grabado)');

  if(strokes.length === 0){
    lines.push('(Sin trazos: revise el texto ingresado)');
  }

  strokes.forEach(poly=>{
    if(poly.length === 0) return;
    const [x0,y0] = poly[0];

    // --- Retraccion antes del G0 de posicionamiento ---
    lines.push('G0 Z'+retractZ.toFixed(4)+' (retraccion antes de G0)');
    lines.push('G0 X'+x0.toFixed(4)+' Y'+y0.toFixed(4));
    // --- Despues del G0, retomar profundidad ---
    lines.push('G1 Z'+targetZ.toFixed(4)+' F'+fmtFeed(plungeFeed)+' (retoma de profundidad)');

    for(let i=1;i<poly.length;i++){
      const [x,y] = poly[i];
      lines.push('G1 X'+x.toFixed(4)+' Y'+y.toFixed(4)+' F'+fmtFeed(feed));
    }
  });

  lines.push('G0 Z'+retractZ.toFixed(4)+' (retraccion final)');
  lines.push('G49 (cancelar compensacion de longitud de herramienta)');
  lines.push('M5 (apagado de husillo)');
  lines.push('G91 G28 Z0 (retorno a referencia: Z primero)');
  lines.push('G91 G28 Y0 (retorno a referencia: luego Y)');
  lines.push('G90 (regreso a coordenadas absolutas)');
  lines.push('M30 (fin de programa)');
  lines.push('%');

  return { gcode: lines.join('\n'), unsupported: result.unsupported, strokeCount: strokes.length };
}

/* ---------- INTERACCIÓN DE UI ---------- */
function toggleOrientFields(){
  const mode = currentMode();
  document.getElementById('fieldInclinado').classList.toggle('show', mode === 'inclinado');
  document.getElementById('fieldRadial').classList.toggle('show', mode === 'radial');
  document.querySelectorAll('.orient-opt').forEach(el=>{
    el.classList.toggle('active', el.dataset.mode === mode);
  });
}

document.querySelectorAll('input[name="orientation"]').forEach(r=>{
  r.addEventListener('change', ()=>{ toggleOrientFields(); redrawPreview(); });
});

['textInput','textSize','angleInput','radiusInput','startX','startY'].forEach(id=>{
  document.getElementById(id).addEventListener('input', redrawPreview);
});

document.getElementById('unitSelect').addEventListener('change', (e)=>{
  convertUnits(e.target.value);
  redrawPreview();
});

document.getElementById('generateBtn').addEventListener('click', ()=>{
  const { gcode, unsupported, strokeCount } = buildGcode();
  document.getElementById('gcodeOutput').value = gcode;

  const statusBox = document.getElementById('statusBox');
  const text = document.getElementById('textInput').value.trim();
  const safeName = (text ? normalizeText(text).replace(/[^A-Za-z0-9Ññ]+/g,'_') : 'GRABADO').substring(0,30);
  const filename = 'grabado_'+safeName+'.NC';

  const blob = new Blob([gcode], {type:'text/plain'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  statusBox.className = 'status ' + (unsupported.size ? 'warn' : 'ok');
  statusBox.textContent = unsupported.size
    ? ('Archivo "'+filename+'" generado con '+strokeCount+' trazos. Atencion: caracteres no soportados y omitidos: '+[...unsupported].join(' '))
    : ('Archivo "'+filename+'" generado correctamente con '+strokeCount+' trazos.');
});

/* inicialización */
updateUnitLabels();
toggleOrientFields();
redrawPreview();
