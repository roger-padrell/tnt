let alltools = ["pen", "eraser", "move", "zoom"];

class Canvas {
  constructor(canvasElement, options = {}) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext("2d");
    this.strokes = [];
    this.currentStroke = null;
    this.strokeIdCounter = 0;
    this.mouseDown = false;
    this.buttons = [0, 0];
    this.eventHandler = options.events || {};
    this.config = options.config || {};
    this.currentColor = "#000000";
    this.currentWidth = 2;

    // Infinite canvas state
    this.offsetX = 0;
    this.offsetY = 0;
    this.scale = 1;

    // Panning state
    this.isPanning = false;
    this.panStartX = 0;
    this.panStartY = 0;
    this.panStartOffsetX = 0;
    this.panStartOffsetY = 0;

    // Current tool
    this.currentTool = "pen"; // 'pen', 'eraser', 'move'

    this.setupEventListeners();
    this.resizeCanvas();
    window.addEventListener("resize", () => this.resizeCanvas());
  }

  resizeCanvas() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.redraw();
  }

  setupEventListeners() {
    // Drawing
    this.canvas.addEventListener("mousedown", (e) => this.handleMouseDown(e));
    this.canvas.addEventListener("mousemove", (e) => this.handleMouseMove(e));
    this.canvas.addEventListener("mouseup", (e) => this.handleMouseUp(e));
    this.canvas.addEventListener("mouseleave", (e) => this.handleMouseUp(e));

    // Zooming
    this.canvas.addEventListener("wheel", (e) => this.handleZoom(e));

    // Prevent context menu on right-click
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  handleMouseButtons() {
    if (this.buttons[0] == 1) {
      this.setTool(
        alltools[
          (alltools.indexOf(this.currentTool) + alltools.length - 1) %
            alltools.length
        ],
      );
    } else if (this.buttons[1] == 1) {
      this.setTool(
        alltools[
          (alltools.indexOf(this.currentTool) + alltools.length + 1) %
            alltools.length
        ],
      );
    }
  }

  handleMouseDown(e) {
    this.mouseDown = e.buttons == 1 || e.buttons == 3 || e.buttons == 5;
    if (e.buttons == 1) {
      this.buttons = [0, 0];
    } else if (e.buttons == 2 || e.buttons == 3) {
      this.buttons = [1, 0];
    } else if (e.buttons == 4 || e.buttons == 5) {
      this.buttons = [0, 1];
    }
    this.handleMouseButtons();

    // Move tool: pan on left-click
    if (this.currentTool === "move") {
      this.isPanning = true;
      this.panStartX = e.clientX;
      this.panStartY = e.clientY;
      this.panStartOffsetX = this.offsetX;
      this.panStartOffsetY = this.offsetY;
      this.canvas.style.cursor = "grabbing";
      return;
    }

    // Pen and eraser tools: draw on left-click
    if (e.button === 0) {
      const { x, y } = this.getCanvasCoordinates(e);

      if (this.currentTool === "pen") {
        this.currentStroke = new Stroke(
          this.strokeIdCounter++,
          "pen",
          this.currentColor,
          this.currentWidth,
        );
        this.currentStroke.addPoint(x, y);
      } else if (this.currentTool === "eraser") {
        // Find and erase strokes at this position
        this.eraseStrokesAtPoint(x, y);
      }
    }
  }

  handleMouseMove(e) {
    // Panning (move tool)
    if (this.isPanning && this.mouseDown) {
      const deltaX = e.clientX - this.panStartX;
      const deltaY = e.clientY - this.panStartY;
      this.offsetX = this.panStartOffsetX + deltaX;
      this.offsetY = this.panStartOffsetY + deltaY;
      this.redraw();
      return;
    }

    // Zooming
    if (this.currentTool === "zoom" && this.mouseDown) {
      this.redraw();
      this.scale = (e.clientX / document.body.clientWidth) * 2;
    }

    // Drawing (pen tool)
    if (this.currentTool === "pen" && this.currentStroke) {
      const { x, y } = this.getCanvasCoordinates(e);
      this.currentStroke.addPoint(x, y);
      this.redraw();
      return;
    }

    // Erasing (eraser tool) - continuous erasing as you move
    if (this.currentTool === "eraser" && this.mouseDown) {
      const { x, y } = this.getCanvasCoordinates(e);
      this.eraseStrokesAtPoint(x, y);
    }

    // Update cursor based on tool
    this.updateCursor();
  }

  handleMouseUp(e) {
    this.mouseDown = false;
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursor();
      return;
    }

    if (
      this.currentTool === "pen" &&
      this.currentStroke &&
      this.currentStroke.isComplete()
    ) {
      this.addStroke(this.currentStroke);
    }
    this.currentStroke = null;
    this.redraw();
  }

  handleZoom(e) {
    e.preventDefault();

    // Get mouse position in world coordinates before zoom
    const { x: worldX, y: worldY } = this.getCanvasCoordinates(e);

    const zoomSpeed = 0.1;
    const oldScale = this.scale;
    this.scale += e.deltaY > 0 ? -zoomSpeed : zoomSpeed;
    this.scale = Math.max(0.1, Math.min(5, this.scale));

    // Adjust offset so zoom is centered at mouse position
    this.offsetX = e.clientX - worldX * this.scale;
    this.offsetY = e.clientY - worldY * this.scale;

    this.redraw();
  }

  getCanvasCoordinates(e) {
    const rect = this.canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    // Convert screen coordinates to world coordinates
    const x = (screenX - this.offsetX) / this.scale;
    const y = (screenY - this.offsetY) / this.scale;

    return { x, y };
  }

  /**
   * Check if a point is within a stroke's drawn path
   */
  isPointOnStroke(strokePoints, x, y, tolerance = 10) {
    for (let i = 0; i < strokePoints.length - 1; i++) {
      const p1 = strokePoints[i];
      const p2 = strokePoints[i + 1];

      // Distance from point to line segment
      const dist = this.distanceToLineSegment(x, y, p1.x, p1.y, p2.x, p2.y);
      if (dist < tolerance) {
        return true;
      }
    }
    return false;
  }

  /**
   * Calculate perpendicular distance from point to line segment
   */
  distanceToLineSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared === 0) {
      // Line segment is a point
      return Math.hypot(px - x1, py - y1);
    }

    let t = ((px - x1) * dx + (py - y1) * dy) / lengthSquared;
    t = Math.max(0, Math.min(1, t));

    const closestX = x1 + t * dx;
    const closestY = y1 + t * dy;

    return Math.hypot(px - closestX, py - closestY);
  }

  /**
   * Erase all strokes that contain the point
   */
  eraseStrokesAtPoint(x, y) {
    const eraseTolerance = 15 / this.scale; // Larger tolerance when zoomed out
    let foundStroke = false;

    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const stroke = this.strokes[i];

      // Only erase pen strokes, not shapes or other types
      if (stroke.type === "pen" || stroke.type === "eraser") {
        if (this.isPointOnStroke(stroke.points, x, y, eraseTolerance)) {
          this.strokes.splice(i, 1);
          foundStroke = true;
        }
      }
    }

    if (foundStroke) {
      this.saveToStorage();
      this.redraw();
    }
  }

  updateCursor() {
    if (this.currentTool === "move") {
      this.canvas.style.cursor = "grab";
    } else if (this.currentTool === "eraser") {
      this.canvas.style.cursor = "cell";
    } else {
      this.canvas.style.cursor = "crosshair";
    }
  }

  addStroke(stroke) {
    this.strokes.push(stroke);
    this.saveToStorage();
  }

  removeStroke(strokeId) {
    this.strokes = this.strokes.filter((s) => s.id !== strokeId);
    this.saveToStorage();
  }

  clearAll() {
    this.strokes = [];
    this.currentStroke = null;
    this.saveToStorage();
    this.redraw();
  }

  saveToStorage() {
    const data = JSON.stringify(this.strokes);
    localStorage.setItem("drawing_data", data);
  }

  loadFromStorage() {
    const data = localStorage.getItem("drawing_data");
    if (data) {
      const parsed = JSON.parse(data);
      this.strokes = parsed.map((s) => {
        const stroke = new Stroke(s.id, s.type);
        stroke.points = s.points || [];
        stroke.startPoint = s.startPoint;
        stroke.endPoint = s.endPoint;
        stroke.properties = s.properties;
        return stroke;
      });
    }
  }

  redraw() {
    // Clear canvas with white background
    this.ctx.fillStyle = this.config.bg || "white";
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Optional: draw grid for infinite canvas reference
    this.drawGrid();

    // Apply world transformation
    this.ctx.save();
    this.ctx.translate(this.offsetX, this.offsetY);
    this.ctx.scale(this.scale, this.scale);

    // Draw all strokes
    this.strokes.forEach((stroke) => this.drawStroke(stroke));

    // Draw current stroke being drawn
    if (this.currentStroke) {
      this.drawStroke(this.currentStroke);
    }

    this.ctx.restore();

    // Draw UI overlay (zoom level, coordinates, etc.)
    this.drawUI();
  }

  drawGrid() {
    const gridSize = 50;
    const startX = Math.floor(-this.offsetX / this.scale / gridSize) * gridSize;
    const startY = Math.floor(-this.offsetY / this.scale / gridSize) * gridSize;
    const endX =
      startX +
      Math.ceil(this.canvas.width / this.scale / gridSize) * gridSize +
      gridSize;
    const endY =
      startY +
      Math.ceil(this.canvas.height / this.scale / gridSize) * gridSize +
      gridSize;

    this.ctx.save();
    this.ctx.translate(this.offsetX, this.offsetY);
    this.ctx.scale(this.scale, this.scale);

    this.ctx.strokeStyle = "#e0e0e0";
    this.ctx.lineWidth = 1 / this.scale;

    // Draw vertical lines
    for (let x = startX; x < endX; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, startY);
      this.ctx.lineTo(x, endY);
      this.ctx.stroke();
    }

    // Draw horizontal lines
    for (let y = startY; y < endY; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(startX, y);
      this.ctx.lineTo(endX, y);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  drawUI() {
    if (this.config.debug) {
      this.ctx.fillStyle = "#000";
      this.ctx.font = "14px Arial";
      this.ctx.textBaseline = "top";
      this.ctx.fillText(
        `Zoom: ${(this.scale * 100).toFixed(0)}%`,
        this.canvas.width - 130,
        10,
      );
      this.ctx.fillText(
        `Pan: (${this.offsetX.toFixed(0)}, ${this.offsetY.toFixed(0)})`,
        this.canvas.width - 130,
        30,
      );
      this.ctx.fillText(
        `Tool: ${this.currentTool.toUpperCase()}`,
        this.canvas.width - 130,
        50,
      );
    }
  }

  drawStroke(stroke) {
    const { color, width, opacity } = stroke.properties;
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.globalAlpha = opacity;
    this.ctx.lineWidth = width / this.scale;
    this.ctx.lineCap = "round";
    this.ctx.lineJoin = "round";

    if (stroke.type === "pen" || stroke.type === "eraser") {
      this.drawPolyline(stroke.points);
    } else if (stroke.type === "line") {
      this.ctx.beginPath();
      this.ctx.moveTo(stroke.startPoint.x, stroke.startPoint.y);
      this.ctx.lineTo(stroke.endPoint.x, stroke.endPoint.y);
      this.ctx.stroke();
    } else if (stroke.type === "rectangle") {
      const w = stroke.endPoint.x - stroke.startPoint.x;
      const h = stroke.endPoint.y - stroke.startPoint.y;
      this.ctx.strokeRect(stroke.startPoint.x, stroke.startPoint.y, w, h);
    } else if (stroke.type === "circle") {
      const radius = Math.hypot(
        stroke.endPoint.x - stroke.startPoint.x,
        stroke.endPoint.y - stroke.startPoint.y,
      );
      this.ctx.beginPath();
      this.ctx.arc(
        stroke.startPoint.x,
        stroke.startPoint.y,
        radius,
        0,
        2 * Math.PI,
      );
      this.ctx.stroke();
    }

    this.ctx.globalAlpha = 1;
  }

  drawPolyline(points) {
    if (points.length < 2) return;
    this.ctx.beginPath();
    this.ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      this.ctx.lineTo(points[i].x, points[i].y);
    }
    this.ctx.stroke();
  }

  setTool(tool) {
    this.currentTool = tool;
    this.currentStroke = null; // Cancel any in-progress stroke
    this.updateCursor();
    this.redraw();
    if (this.eventHandler.setTool) {
      this.eventHandler.setTool(this.currentTool);
    }
  }

  getBoundingBox() {
    if (this.strokes.length === 0) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    this.strokes.forEach((stroke) => {
      if (stroke.type === "pen" || stroke.type === "eraser") {
        stroke.points.forEach((point) => {
          minX = Math.min(minX, point.x);
          minY = Math.min(minY, point.y);
          maxX = Math.max(maxX, point.x);
          maxY = Math.max(maxY, point.y);
        });
      } else if (stroke.type === "line") {
        minX = Math.min(minX, stroke.startPoint.x, stroke.endPoint.x);
        minY = Math.min(minY, stroke.startPoint.y, stroke.endPoint.y);
        maxX = Math.max(maxX, stroke.startPoint.x, stroke.endPoint.x);
        maxY = Math.max(maxY, stroke.startPoint.y, stroke.endPoint.y);
      } else if (stroke.type === "rectangle") {
        minX = Math.min(minX, stroke.startPoint.x, stroke.endPoint.x);
        minY = Math.min(minY, stroke.startPoint.y, stroke.endPoint.y);
        maxX = Math.max(maxX, stroke.startPoint.x, stroke.endPoint.x);
        maxY = Math.max(maxY, stroke.startPoint.y, stroke.endPoint.y);
      } else if (stroke.type === "circle") {
        const radius = Math.hypot(
          stroke.endPoint.x - stroke.startPoint.x,
          stroke.endPoint.y - stroke.startPoint.y,
        );
        minX = Math.min(minX, stroke.startPoint.x - radius);
        minY = Math.min(minY, stroke.startPoint.y - radius);
        maxX = Math.max(maxX, stroke.startPoint.x + radius);
        maxY = Math.max(maxY, stroke.startPoint.y + radius);
      }
    });

    // Add padding around content
    const padding = 50;
    return {
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding,
    };
  }

  drawStrokeOnContext(ctx, stroke, scale) {
    const { color, width, opacity } = stroke.properties;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity;
    ctx.lineWidth = width / scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (stroke.type === "pen" || stroke.type === "eraser") {
      this.drawPolylineOnContext(ctx, stroke.points);
    } else if (stroke.type === "line") {
      ctx.beginPath();
      ctx.moveTo(stroke.startPoint.x, stroke.startPoint.y);
      ctx.lineTo(stroke.endPoint.x, stroke.endPoint.y);
      ctx.stroke();
    } else if (stroke.type === "rectangle") {
      const w = stroke.endPoint.x - stroke.startPoint.x;
      const h = stroke.endPoint.y - stroke.startPoint.y;
      ctx.strokeRect(stroke.startPoint.x, stroke.startPoint.y, w, h);
    } else if (stroke.type === "circle") {
      const radius = Math.hypot(
        stroke.endPoint.x - stroke.startPoint.x,
        stroke.endPoint.y - stroke.startPoint.y,
      );
      ctx.beginPath();
      ctx.arc(stroke.startPoint.x, stroke.startPoint.y, radius, 0, 2 * Math.PI);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }

  drawPolylineOnContext(ctx, points) {
    if (points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();
  }

  downloadAsImage(filename = "drawing.png") {
    const bbox = this.getBoundingBox();
    const width = Math.ceil(bbox.maxX - bbox.minX);
    const height = Math.ceil(bbox.maxY - bbox.minY);

    // Render to high-quality canvas
    const downloadCanvas = this.renderToCanvas(
      width,
      height,
      -bbox.minX,
      -bbox.minY,
      1,
    );

    // Download
    downloadCanvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    });
  }

  renderToCanvas(width, height, offsetX, offsetY, scale) {
    const offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = width;
    offscreenCanvas.height = height;

    const ctx = offscreenCanvas.getContext("2d");

    // White background
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);

    // Apply transformation
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Draw all strokes (no grid)
    this.strokes.forEach((stroke) =>
      this.drawStrokeOnContext(ctx, stroke, scale),
    );

    ctx.restore();

    return offscreenCanvas;
  }
}

class Stroke {
  constructor(id, type = "pen", color = "#000000", width = 2) {
    this.id = id;
    this.type = type;
    this.points = [];
    this.startPoint = null;
    this.endPoint = null;
    this.properties = {
      color: color,
      width: width,
      opacity: 1,
    };
  }

  addPoint(x, y) {
    this.points.push({ x, y });
  }

  setEnd(x, y) {
    this.endPoint = { x, y };
  }

  isComplete() {
    return this.points.length > 0 || this.endPoint !== null;
  }
}
