// Drawing Canvas
const canvas = document.getElementById('paper');
const ctx = canvas.getContext('2d');

// near the top of app.js
let view = { x: 0, y: 0, scale: 1 };
let origin = JSON.parse(localStorage.getItem('origin')) || { x: 0, y: 0};

function toPaper(e) {
  return {
    x: (e.offsetX - view.x) / view.scale,
    y: (e.offsetY - view.y) / view.scale,
  };
}

// Draw Origin
function drawOrigin() {
  if (!origin) return;
  updateReadout(origin);
  const arm = 5 / view.scale;   // same size on screen at any zoom
  ctx.beginPath();
  ctx.moveTo(origin.x-arm, origin.y-arm);   // left end
  ctx.lineTo(origin.x+arm, origin.y+arm);   // right end
  ctx.moveTo(origin.x+arm, origin.y-arm);   // top
  ctx.lineTo(origin.x-arm, origin.y+arm);   // bottom
  ctx.strokeStyle = 'red';
  ctx.lineWidth = 2 / view.scale;
  ctx.stroke();
}

let drawingScale = Number(localStorage.getItem('drawingScale')) || 10;
function metresPerSquare() {
  return drawingScale / 1000;    // a 1 mm square, at real size, in metres
}

function updateReadout(point) {
  if (!origin) return;

  const x = (point.x - origin.x) / 10 * metresPerSquare();
  const y = (point.y - origin.y) / 10 * metresPerSquare();
  const d = Math.hypot(x, y);

  document.getElementById('readout').textContent = `x: ${x.toFixed(2)}m, y: ${y.toFixed(2)}m, d: ${d.toFixed(2)}m`;
  document.getElementById("pointer-cod").textContent = `pointer: ${(point.x - origin.x).toFixed(2)}, ${(point.y - origin.y).toFixed(2)}`;
  document.getElementById("origin-cod").textContent = `origin: ${origin.x}, ${origin.y}`;
}

// Draw Grid Lines
let showGrid = true;
function drawGrid(spacing, colour, lineWidth) {
  const left   = (0 - view.x) / view.scale;
  const top    = (0 - view.y) / view.scale;
  const right  = (canvas.clientWidth  - view.x) / view.scale;
  const bottom = (canvas.clientHeight - view.y) / view.scale;

  ctx.beginPath();
  for (let x = Math.floor(left / spacing) * spacing; x <= right; x += spacing) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
  }
  for (let y = Math.floor(top/spacing)*spacing; y <= bottom; y += spacing) {
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = lineWidth/view.scale;
  ctx.stroke();
}

document.getElementById("grid").addEventListener("click", (e)=>{
  showGrid = !showGrid;
  e.target.textContent = showGrid ? "Hide Grid" : "Display Grid";
  redraw();
});

// Drawing Function
let strokes = JSON.parse(localStorage.getItem('strokes')) || [];
let current = null;   // the stroke being drawn
let last = null; // for panning to save last move location;

function drawDot(x, y) {
  ctx.beginPath();
  ctx.arc(x, y, 1, 0, Math.PI * 2);
  ctx.fillStyle = '#222';
  ctx.fill();
}

function drawSegment(a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function redraw() {
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);

  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.scale, view.scale);

  if (showGrid) {
    drawGrid(10, '#cfe6dc', 1);
    drawGrid(50, '#5fa993', 1);
    drawGrid(500, '#5fa993', 5);
  }

  drawOrigin();


  for (const stroke of strokes) {
    drawDot(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i++) {
      drawSegment(stroke[i - 1], stroke[i]);
    }
  }

  ctx.restore();
}

// Resize Canvas to fit canvas pixel to screen css pixel
function resize() {
  // 1. Get the device pixel ratio (e.g., 2 on Retina displays)
  const dpr = window.devicePixelRatio || 1;
  // 2. Get the rendered CSS size of the canvas
  const rect = canvas.getBoundingClientRect();
  // 3. Set the internal drawing buffer to match physical screen pixels
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  // 4. Scale the context so your drawing commands still use CSS pixel units
  ctx.scale(dpr, dpr);
  redraw();
}
window.addEventListener('resize', resize);

// Local Save Strokes
function save() {
  localStorage.setItem('strokes', JSON.stringify(strokes));
  localStorage.setItem('origin', JSON.stringify(origin));
}

// STROKES RELATED
//
// ERASE STROKES
let erase_size = 10; //allow chaning in the future
function splitStroke(stroke, x, y, radius) { // Cut out the points under the rubber, keeping the pieces either side
  const pieces = [];
  let piece = [];

  for (const p of stroke) {
    if (Math.hypot(p.x - x, p.y - y) < radius) {
      // Hit: finish the current piece and start a new one
      if (piece.length > 0) pieces.push(piece);
      piece = [];
    } else {
      piece.push(p);
    }
  }

  if (piece.length > 0) pieces.push(piece);   // the last piece
  return pieces;
}

function distToSegment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy || 1;   // avoid dividing by 0

  // how far along a→b is the closest spot? (0 = a, 1 = b)
  let t = ((x - a.x) * dx + (y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));           // stay on the segment

  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

function eraseAt(x, y) {
  const radius = erase_size / view.scale;
  let changed = false;

  strokes = strokes.flatMap((stroke) => {
    const touched = stroke.some((a, i) =>
      distToSegment(x, y, a, stroke[i + 1] || a) < radius
    );
    if (!touched) return [stroke];          // keep as it is

    changed = true;
    return splitStroke(densify(stroke, 2), x, y, radius);  // keep the pieces
  });

  if (changed) redraw();
}

function densify(stroke, spacing=2) { // Add points so none are more than 2px apart, add as parameter in case allow change in the future
  const out = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1];
    const b = stroke[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / spacing);
    for (let j = 1; j <= n; j++) {
      out.push({
        x: a.x + (b.x - a.x) * j / n,
        y: a.y + (b.y - a.y) * j / n,
      });
    }
  }
  return out;
}

// Pointer Handler
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  const cod = toPaper(e);
  updateReadout(cod);
  canvas.setPointerCapture(e.pointerId);

  if (tool==="erase") {
    eraseAt(cod.x, cod.y);
    return;
  }

  if (tool==="pan") {
    last = { x: e.offsetX, y: e.offsetY };
    return
  }

  if (tool === "origin") {
    origin = { x: Math.round(cod.x/10)*10, y: Math.round(cod.y/10)*10 };
    save();
    redraw();
    return
  }

  current = [{ x: cod.x, y: cod.y }];
  strokes.push(current);
  redraw();
});

canvas.addEventListener('pointermove', (e) => {
  if (!e.isPrimary) return;
  const cod = toPaper(e);
  updateReadout(cod);

  if (tool === "erase") {
    if (e.buttons) eraseAt(cod.x, cod.y);   // only while pressed
    return;
  }

  if (tool === "pan") {
    if (!last) return;
    view.x += e.offsetX - last.x;
    view.y += e.offsetY - last.y;
    last = { x: e.offsetX, y: e.offsetY };
    redraw();
    return;
  }

  if (!current) return;
  const point = { x: cod.x, y: cod.y };
  current.push(point);
  redraw()
});

function stopDrawing() {
  current = null;
  last = null;
  save();
}

canvas.addEventListener('pointerup', stopDrawing);
canvas.addEventListener('pointercancel', stopDrawing);

// Zoom
function zoomAt(sx, sy, factor) {
  const before = toPaper({ offsetX: sx, offsetY: sy });  // paper point under pointer
  view.scale *= factor;
  view.scale = Math.min(Math.max(view.scale, 0.2), 10);
  view.x = sx - before.x * view.scale;
  view.y = sy - before.y * view.scale;
  redraw();
}

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
  zoomAt(e.offsetX, e.offsetY, factor);
}, { passive: false });

document.getElementById('zoom-in').addEventListener('click', (e) => {
  zoomAt(canvas.clientWidth/2, canvas.clientHeight/2, 1.25);
  redraw();
});

document.getElementById('zoom-out').addEventListener('click', (e) => {
  zoomAt(canvas.clientWidth/2, canvas.clientHeight/2, 1/1.25);
  redraw();
});

document.getElementById('zoom-reset').addEventListener('click', (e) => {
  view = { x: 0, y: 0, scale: 1};
  redraw();
});

// TOOLS
let tool = "draw";
function setTool(name) {
  // tapping the active tool again goes back to drawing
  tool = (tool === name) ? "draw" : name;

  showButton('erase', 'Erase');
  showButton('pan', 'Move');
  showButton('origin', 'Origin');
}

function showButton(name, label) {
  const button = document.getElementById(name);
  const on = (tool === name);   // is this the current tool?
  button.classList.toggle('active', on);
  button.textContent = on ? label + ': On' : label;
}

document.getElementById("erase").addEventListener("click", () => setTool("erase"));
document.getElementById("pan").addEventListener("click", () => setTool("pan"));
document.getElementById("origin").addEventListener("click", () => setTool("origin"));


// FUNCTION
// Undo Last Stroke
document.getElementById('undo').addEventListener('click', () => {
  strokes.pop();
  redraw();
  save();
});

// Clear All Strokes
document.getElementById("clear").addEventListener("click", ()=>{
  if (confirm("Do you want to delete all drawings?")){
    strokes.length = 0
    redraw();
    save();
  }
});

// Clear Origin
document.getElementById("origin-clear").addEventListener("click", () => {
  if (origin) {
    origin = { x: 0, y: 0 };
    save();
    redraw();
  }
});

// Scale
const scaleButton = document.getElementById('scale');
scaleButton.textContent = '1:' + drawingScale;
scaleButton.addEventListener('click', () => {
  const SCALES = [10, 20, 50];

  drawingScale = SCALES[((SCALES.indexOf(drawingScale)+1)%3)];
  localStorage.setItem('drawingScale', drawingScale);
  scaleButton.textContent = '1:' + drawingScale;
  updateReadout(origin);
});

// Export as PNG
function exportPNG(){
  canvas.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'site-drawing.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
  redraw();
}
document.getElementById('save-png').addEventListener('click', () => exportPNG());

// INITIAL RESIZE FOR SETUP
resize();
