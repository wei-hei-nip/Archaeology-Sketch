// Drawing Canvas
const canvas = document.getElementById('paper');
const ctx = canvas.getContext('2d');

// near the top of app.js
let view = { x: 0, y: 0, scale: 1 };

function toPaper(e) {
    return {
        x: (e.offsetX - view.x) / view.scale,
        y: (e.offsetY - view.y) / view.scale,
    };
}

// Draw Grid Lines
function drawGrid(spacing, colour) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    ctx.beginPath();
    for (let x = 0; x <= width; x += spacing) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
    }
    for (let y = 0; y <= height; y += spacing) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.stroke();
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


// Drawing Function
let strokes = JSON.parse(localStorage.getItem('strokes')) || [];
let current = null;   // the stroke being drawn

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

function redraw(showGrid = true) {
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);

    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);

    if (showGrid) {
        drawGrid(10, '#cfe6dc');
        drawGrid(50, '#5fa993');
    }

    for (const stroke of strokes) {
        drawDot(stroke[0].x, stroke[0].y);
        for (let i = 1; i < stroke.length; i++) {
            drawSegment(stroke[i - 1], stroke[i]);
        }
    }
    ctx.restore();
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
    if (!current) return;
    
    const point = { x: cod.x, y: cod.y };
    current.push(point);
    
    redraw()
});

function stopDrawing() {
    current = null;
    save();
}

canvas.addEventListener('pointerup', stopDrawing);
canvas.addEventListener('pointercancel', stopDrawing);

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

// Erase
let erasing = false;
let erase_size = 10;

function eraseTool(){
    let btn = document.getElementById("erase");
    erasing = !erasing;
    if (erasing){
        btn.classList.add('active');
    } else{
        btn.classList.remove('active');
    }
}

// Cut out the points under the rubber, keeping the pieces either side
function splitStroke(stroke, x, y) {
    const pieces = [];
    let piece = [];

    for (const p of stroke) {
        if (Math.hypot(p.x - x, p.y - y) < erase_size) {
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
  let changed = false;

  strokes = strokes.flatMap((stroke) => {
    const touched = stroke.some((a, i) =>
      distToSegment(x, y, a, stroke[i + 1] || a) < erase_size
    );
    if (!touched) return [stroke];          // keep as it is

    changed = true;
    return splitStroke(densify(stroke), x, y);  // keep the pieces
  });

  if (changed) redraw();
}

function densify(stroke) { // Add points so none are more than 2px apart
  const out = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1];
    const b = stroke[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2);
    for (let j = 1; j <= n; j++) {
      out.push({
        x: a.x + (b.x - a.x) * j / n,
        y: a.y + (b.y - a.y) * j / n,
      });
    }
  }
  return out;
}

document.getElementById('erase').addEventListener('click', (e) => {
  eraseTool();
});

// Export as PNG
function exportPNG(showGrid){

    redraw(showGrid);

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

document.getElementById('save-png').addEventListener('click', () => exportPNG(true));
document.getElementById('save-png-nogrid').addEventListener('click', () => exportPNG(false));

// Local Save Strokes
function save() {
  localStorage.setItem('strokes', JSON.stringify(strokes));
}



// Initial resize for startup 
resize();