// Drawing Canvas
const canvas = document.getElementById('paper');
const ctx = canvas.getContext('2d');

// near the top of app.js
let view = { x: 0, y: 0, scale: 1};

function toPaper(e) {
  return {
    x: (e.offsetX - view.x) / view.scale,
    y: (e.offsetY - view.y) / view.scale,
  };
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

  ctx.beginPath();
  ctx.fillStyle = "red";
  ctx.arc(0, 0, 5, 0, 2 * Math.PI);
  ctx.fill();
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
    canvas.setPointerCapture(e.pointerId);

    if (erasing) {
        eraseAt(cod.x, cod.y);
        return;
    }

    if (panning) {
      last = { x: e.offsetX, y: e.offsetY };
      return
    }

    current = [{ x: cod.x, y: cod.y }];
    strokes.push(current);
    redraw();
});

canvas.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    const cod = toPaper(e);

    if (erasing) {
        if (e.buttons) eraseAt(cod.x, cod.y);   // only while pressed
        return;
    }

    if (panning) {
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
function toolSelect(tool) {
  if (tool === "erase") {
    panning = false;
    document.getElementById('pan').classList.toggle('active', panning);
    document.getElementById('pan').textContent = panning ? 'Move: On' : 'Move';
  } else if (tool === "pan") {
    erasing = false;
    document.getElementById('erase').classList.toggle('active', erasing);
    document.getElementById('erase').textContent = erasing ? 'Erase: On' : 'Erase';
  }
}

// Erase
let erasing = false;
document.getElementById('erase').addEventListener('click', (e) => {
  erasing = !erasing;
  e.target.classList.toggle('active', erasing);
  e.target.textContent = erasing ? 'Erase: On' : 'Erase';
  if (erasing) {
    toolSelect("erase");
  }
});

// Move
let panning = false;
document.getElementById('pan').addEventListener('click', (e) => {
  panning = !panning;
  e.target.classList.toggle('active', panning);
  e.target.textContent = panning ? 'Move: On' : 'Move';
  if (panning) {
    toolSelect("pan");
  }
});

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
