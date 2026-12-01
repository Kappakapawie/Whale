// DrawDiagram.jsx - draw flowcharts / box-and-arrow diagrams in Photoshop from a few lines of text.
//
// Run it in Photoshop: File > Scripts > Browse... and pick this file
// (or copy it into Photoshop's "Presets/Scripts" folder so it shows up under File > Scripts).
//
// Type the diagram, one connection per line:
//
//   (Start) -> [Load data] -> <Valid?>
//   <Valid?> -> [Process] : yes
//   <Valid?> -> [Show error] : no
//   [Process] -> ((Done))
//
//   Shapes:  [Box]  (Rounded box)  <Diamond>  ((Circle))   plain text = default shape
//   Colour:  [Box]{#ffcc00}  sets that node's fill colour
//   Links:   A -> B   arrow     A <-> B   two-way     A -- B   plain line
//   Label:   A -> B : text   (labels the last link on the line)
//   A line with a single node just adds the node. "\n" in a name breaks the line. # starts a comment.
//
// Everything is drawn as editable layers in a "Diagram" group: vector shape layers for boxes and arrows,
// real text layers for the labels. The whole drawing is one undo step.
//
// Plain ExtendScript (ES3): no let/const, no Array.indexOf, no JSON, no String.trim.

#target photoshop

var DD = {};

DD.defaults = {
    spec: "(Start) -> [Load data] -> <Valid?>\n<Valid?> -> [Process] : yes\n<Valid?> -> [Show error] : no\n[Show error] -> [Load data]\n[Process] -> ((Done))",
    direction: "TD",          // TD = top to bottom, LR = left to right
    defaultShape: "round",    // rect | round | diamond | circle
    fontSize: 24,             // px
    font: "ArialMT",          // PostScript font name
    padding: 18,              // px inside the boxes
    minWidth: 120,            // px
    layerGap: 70,             // px between ranks
    nodeGap: 50,              // px between neighbours in a rank
    radius: 14,               // px corner radius of rounded boxes
    lineWidth: 3,             // px arrow line width
    strokeWidth: 2,           // px box border (0 = none)
    fill: "#ffffff",
    stroke: "#2b3a4a",
    text: "#1b2733",
    line: "#2b3a4a",
    newDoc: true,             // true = new document sized to fit, false = draw into the active document
    margin: 40
};

// ---------------------------------------------------------------- small helpers (ES3 safe)

DD.trim = function (s) { return String(s).replace(/^\s+|\s+$/g, ""); };
DD.has = function (obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); };

// ---------------------------------------------------------------- parsing

// Splits a line into node tokens and link tokens: ["A", "->", "B", "<->", "C"].
DD.tokenize = function (line) {
    var out = [], cur = "", i = 0, depth = 0, c;
    while (i < line.length) {
        c = line.charAt(i);
        if (c === "{") depth++;
        if (c === "}") depth--;
        if (depth === 0) {
            if (line.substr(i, 3) === "<->") { out.push(cur); out.push("<->"); cur = ""; i += 3; continue; }
            if (line.substr(i, 2) === "->") { out.push(cur); out.push("->"); cur = ""; i += 2; continue; }
            if (line.substr(i, 2) === "--") { out.push(cur); out.push("--"); cur = ""; i += 2; continue; }
        }
        cur += c;
        i++;
    }
    out.push(cur);
    return out;
};

// "[Name]{#ff0}" -> { name, shape (or null), color (or null) }
DD.parseNode = function (tok) {
    var t = DD.trim(tok), color = null, shape = null, m;
    m = t.match(/\{\s*(#?[0-9a-fA-F]{3,6})\s*\}\s*$/);
    if (m) { color = m[1]; t = DD.trim(t.substr(0, t.length - m[0].length)); }
    var f = t.charAt(0), l = t.charAt(t.length - 1);
    if (t.length > 4 && t.substr(0, 2) === "((" && t.substr(t.length - 2) === "))") { shape = "circle"; t = t.substr(2, t.length - 4); }
    else if (t.length > 2 && f === "(" && l === ")") { shape = "round"; t = t.substr(1, t.length - 2); }
    else if (t.length > 2 && f === "[" && l === "]") { shape = "rect"; t = t.substr(1, t.length - 2); }
    else if (t.length > 2 && f === "<" && l === ">") { shape = "diamond"; t = t.substr(1, t.length - 2); }
    t = DD.trim(t).replace(/\\n/g, "\n");
    return { name: t, shape: shape, color: color };
};

// Returns { nodes: [{id, name, shape, color}], edges: [{from, to, kind, label}] } (from/to are node indexes).
DD.parse = function (text, opts) {
    var nodes = [], index = {}, edges = [];
    var lines = String(text).split(/\r\n|\r|\n/);
    function node(tok) {
        var p = DD.parseNode(tok);
        if (p.name === "") return -1;
        if (!DD.has(index, p.name)) {
            index[p.name] = nodes.length;
            nodes.push({ id: nodes.length, name: p.name, shape: null, color: null });
        }
        var n = nodes[index[p.name]];
        if (p.shape && !n.shape) n.shape = p.shape;
        if (p.color && !n.color) n.color = p.color;
        return n.id;
    }
    for (var li = 0; li < lines.length; li++) {
        var line = DD.trim(lines[li]);
        if (line === "" || line.charAt(0) === "#") continue;
        var toks = DD.tokenize(line);
        var label = "";
        // the label is whatever follows ':' after the last node
        var last = toks[toks.length - 1], ci = last.lastIndexOf(":");
        if (toks.length > 1 && ci >= 0) {
            label = DD.trim(last.substr(ci + 1)).replace(/\\n/g, "\n");
            toks[toks.length - 1] = last.substr(0, ci);
        }
        var prev = node(toks[0]);
        for (var k = 1; k + 1 < toks.length; k += 2) {
            var next = node(toks[k + 1]);
            if (prev >= 0 && next >= 0) edges.push({ from: prev, to: next, kind: toks[k], label: "" });
            prev = next;
        }
        if (label && edges.length && toks.length > 1) edges[edges.length - 1].label = label;
    }
    for (var i = 0; i < nodes.length; i++) if (!nodes[i].shape) nodes[i].shape = opts.defaultShape;
    return { nodes: nodes, edges: edges };
};

// ---------------------------------------------------------------- layout (layered, Sugiyama-lite)

DD.measure = function (n, o) {
    var lines = n.name.split("\n"), chars = 1;
    for (var i = 0; i < lines.length; i++) if (lines[i].length > chars) chars = lines[i].length;
    var w = Math.max(o.minWidth, chars * o.fontSize * 0.6 + 2 * o.padding);
    var h = Math.max(o.fontSize * 2.4, lines.length * o.fontSize * 1.25 + 1.4 * o.padding);
    if (n.shape === "diamond") { w *= 1.5; h *= 1.6; }
    if (n.shape === "circle") { w *= 1.25; h *= 1.35; if (lines.length === 1 && chars < 6) { w = h = Math.max(w, h); } }
    n.w = Math.round(w); n.h = Math.round(h);
};

DD.layout = function (g, o) {
    var nodes = g.nodes, edges = g.edges, N = nodes.length, i, j, e;
    for (i = 0; i < N; i++) DD.measure(nodes[i], o);

    // 1) find back edges with a DFS so cycles don't break the ranking
    var out = [], hasIn = [], state = [];
    for (i = 0; i < N; i++) { out.push([]); hasIn.push(false); state.push(0); }
    for (j = 0; j < edges.length; j++) { out[edges[j].from].push(j); if (edges[j].from !== edges[j].to) hasIn[edges[j].to] = true; }
    function dfs(v) {
        state[v] = 1;
        for (var k = 0; k < out[v].length; k++) {
            var ed = edges[out[v][k]];
            if (state[ed.to] === 1) ed.back = true;
            else if (state[ed.to] === 0) dfs(ed.to);
        }
        state[v] = 2;
    }
    for (i = 0; i < N; i++) if (!hasIn[i] && state[i] === 0) dfs(i);
    for (i = 0; i < N; i++) if (state[i] === 0) dfs(i);

    // 2) rank = longest path from a source over forward edges
    var rank = [];
    for (i = 0; i < N; i++) rank.push(0);
    for (var pass = 0; pass < N; pass++) {
        var changed = false;
        for (j = 0; j < edges.length; j++) {
            e = edges[j];
            if (e.back || e.from === e.to) continue;
            if (rank[e.to] < rank[e.from] + 1) { rank[e.to] = rank[e.from] + 1; changed = true; }
        }
        if (!changed) break;
    }
    var ranks = [], maxRank = 0;
    for (i = 0; i < N; i++) if (rank[i] > maxRank) maxRank = rank[i];
    for (i = 0; i <= maxRank; i++) ranks.push([]);
    for (i = 0; i < N; i++) { nodes[i].rank = rank[i]; ranks[rank[i]].push(i); }

    // 3) order inside each rank: a few barycenter sweeps to reduce crossings
    var pos = [];
    function setPos() { for (var r = 0; r < ranks.length; r++) for (var q = 0; q < ranks[r].length; q++) pos[ranks[r][q]] = q; }
    setPos();
    function sweep(r, useIn) {
        var bc = [];
        for (var q = 0; q < ranks[r].length; q++) {
            var v = ranks[r][q], sum = 0, cnt = 0;
            for (var k = 0; k < edges.length; k++) {
                var ed = edges[k];
                if (useIn && ed.to === v && rank[ed.from] === r - 1) { sum += pos[ed.from]; cnt++; }
                if (!useIn && ed.from === v && rank[ed.to] === r + 1) { sum += pos[ed.to]; cnt++; }
            }
            bc.push({ v: v, b: cnt ? sum / cnt : q, q: q });
        }
        bc.sort(function (a, b) { return a.b - b.b || a.q - b.q; });
        for (q = 0; q < bc.length; q++) ranks[r][q] = bc[q].v;
        setPos();
    }
    for (var it = 0; it < 4; it++) {
        for (var r1 = 1; r1 < ranks.length; r1++) sweep(r1, true);
        for (var r2 = ranks.length - 2; r2 >= 0; r2--) sweep(r2, false);
    }

    // 4) coordinates. "main" axis runs along the ranks, "cross" axis across them.
    var LR = o.direction === "LR";
    function mainSize(n) { return LR ? n.w : n.h; }
    function crossSize(n) { return LR ? n.h : n.w; }
    var mainAt = 0;
    for (var r = 0; r < ranks.length; r++) {
        var thick = 0, total = 0, q;
        for (q = 0; q < ranks[r].length; q++) {
            var n = nodes[ranks[r][q]];
            thick = Math.max(thick, mainSize(n));
            total += crossSize(n) + (q ? o.nodeGap : 0);
        }
        var c = -total / 2;
        for (q = 0; q < ranks[r].length; q++) {
            var m = nodes[ranks[r][q]];
            var cc = c + crossSize(m) / 2, mc = mainAt + thick / 2;
            m.cx = LR ? mc : cc; m.cy = LR ? cc : mc;
            c += crossSize(m) + o.nodeGap;
        }
        mainAt += thick + o.layerGap;
    }

    // 5) link geometry, clipped to the node outlines
    g.lanes = 0;
    for (j = 0; j < edges.length; j++) DD.routeEdge(g, edges[j], o);

    // 6) bounds of boxes, links and labels; shift everything to start at the margin
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, ls = o.fontSize * 0.75;
    function grow(x0, y0, x1, y1) { minX = Math.min(minX, x0); minY = Math.min(minY, y0); maxX = Math.max(maxX, x1); maxY = Math.max(maxY, y1); }
    for (i = 0; i < N; i++) { var a = nodes[i]; grow(a.cx - a.w / 2, a.cy - a.h / 2, a.cx + a.w / 2, a.cy + a.h / 2); }
    for (j = 0; j < edges.length; j++) {
        e = edges[j];
        if (e.skip) continue;
        for (var q = 0; q < e.pts.length; q++) grow(e.pts[q][0], e.pts[q][1], e.pts[q][0], e.pts[q][1]);
        if (e.label) { var hw = e.label.length * ls * 0.3; grow(e.lx - hw, e.ly - ls, e.lx + hw, e.ly + ls); }
    }
    var sx = o.margin - minX, sy = o.margin - minY;
    for (i = 0; i < N; i++) { nodes[i].cx += sx; nodes[i].cy += sy; }
    for (j = 0; j < edges.length; j++) {
        e = edges[j];
        if (e.skip) continue;
        for (q = 0; q < e.pts.length; q++) { e.pts[q][0] += sx; e.pts[q][1] += sy; }
        e.lx += sx; e.ly += sy;
    }
    g.width = Math.ceil(maxX - minX + 2 * o.margin);
    g.height = Math.ceil(maxY - minY + 2 * o.margin);
    return g;
};

// Distance factor from a node's center along (dx, dy) to its outline.
DD.clipT = function (n, dx, dy) {
    var hw = n.w / 2, hh = n.h / 2, ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < 1e-9 && ay < 1e-9) return 0;
    if (n.shape === "circle") return 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
    if (n.shape === "diamond") return 1 / (ax / hw + ay / hh);
    return Math.min(ax > 1e-9 ? hw / ax : 1e9, ay > 1e-9 ? hh / ay : 1e9);
};

// Does the segment (x1,y1)-(x2,y2) pass through the box of node n (with a small margin)?
DD.segHitsBox = function (x1, y1, x2, y2, n, pad) {
    var x0 = n.cx - n.w / 2 - pad, xa = n.cx + n.w / 2 + pad, y0 = n.cy - n.h / 2 - pad, ya = n.cy + n.h / 2 + pad;
    var t0 = 0, t1 = 1, dx = x2 - x1, dy = y2 - y1, p = [-dx, dx, -dy, dy], q = [x1 - x0, xa - x1, y1 - y0, ya - y1];
    for (var i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-9) { if (q[i] < 0) return false; continue; }
        var t = q[i] / p[i];
        if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
};

// Sets e.pts (a polyline from the outline of one node to the outline of the other) and e.lx/e.ly (label spot).
DD.routeEdge = function (g, e, o) {
    var a = g.nodes[e.from], b = g.nodes[e.to], LR = o.direction === "LR", k;
    if (e.from === e.to) { e.skip = true; return; }
    var dx = b.cx - a.cx, dy = b.cy - a.cy, len = Math.sqrt(dx * dx + dy * dy);
    var ux = dx / len, uy = dy / len, px = -uy, py = ux, off = 0, gap = 4, ls = o.fontSize * 0.75;

    // straight unless it goes backwards or would cut through another box
    var detour = !!e.back;
    if (!detour) {
        for (k = 0; k < g.nodes.length; k++) {
            var n = g.nodes[k];
            if (k === e.from || k === e.to) continue;
            if (DD.segHitsBox(a.cx, a.cy, b.cx, b.cy, n, 4)) { detour = true; break; }
        }
    }

    if (!detour) {
        // a link in each direction between the same two nodes: draw them side by side
        for (k = 0; k < g.edges.length; k++) {
            var f = g.edges[k];
            if (f !== e && f.from === e.to && f.to === e.from && !f.back && !e.back) { off = Math.max(6, o.lineWidth * 3); break; }
        }
        var ta = DD.clipT(a, dx, dy) * len + gap, tb = DD.clipT(b, -dx, -dy) * len + gap;
        if (ta + tb >= len) { e.skip = true; return; } // boxes overlap
        var x1 = a.cx + ux * ta + px * off, y1 = a.cy + uy * ta + py * off;
        var x2 = b.cx - ux * tb + px * off, y2 = b.cy - uy * tb + py * off;
        e.pts = [[x1, y1], [x2, y2]];
        // label on the outer side: the side the link leans towards (right/below when it runs straight)
        var lean = LR ? (y2 - y1) : (x2 - x1), sx, sy;
        if (off) { sx = px; sy = py; }
        else if (Math.abs(lean) < 2) { sx = LR ? 0 : 1; sy = LR ? -1 : 0; }
        else if (LR) { sx = 0; sy = lean > 0 ? 1 : -1; }
        else { sx = lean > 0 ? 1 : -1; sy = 0; }
        var push = off + ls * 0.9 + 4;
        e.lx = (x1 + x2) / 2 + sx * push * (LR ? 1 : 1.6); e.ly = (y1 + y2) / 2 + sy * push;
        return;
    }

    // detour: leave sideways, run along a lane outside every box between the two ranks, come back in sideways.
    // Use the side (right/left in TD, below/above in LR) where nothing sits between the box and the lane.
    var lo = Math.min(a.rank, b.rank), hi = Math.max(a.rank, b.rank), maxS = -1e9, minS = 1e9;
    for (k = 0; k < g.nodes.length; k++) {
        var m = g.nodes[k];
        if (m.rank < lo || m.rank > hi) continue;
        maxS = Math.max(maxS, LR ? m.cy + m.h / 2 : m.cx + m.w / 2);
        minS = Math.min(minS, LR ? m.cy - m.h / 2 : m.cx - m.w / 2);
    }
    g.lanes = (g.lanes || 0) + 1;
    var extra = o.nodeGap * 0.6 + (g.lanes - 1) * Math.max(12, o.lineWidth * 5);
    function route(d) { // d = +1 right/below, -1 left/above
        var lane = d > 0 ? maxS + extra : minS - extra;
        if (LR) return [[a.cx, a.cy + d * (a.h / 2 + gap)], [a.cx, lane], [b.cx, lane], [b.cx, b.cy + d * (b.h / 2 + gap)]];
        return [[a.cx + d * (a.w / 2 + gap), a.cy], [lane, a.cy], [lane, b.cy], [b.cx + d * (b.w / 2 + gap), b.cy]];
    }
    function blocked(pts) {
        for (var q = 0; q < g.nodes.length; q++) {
            if (q === e.from || q === e.to) continue;
            for (var i = 0; i + 1 < pts.length; i++)
                if (DD.segHitsBox(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], g.nodes[q], 2)) return true;
        }
        return false;
    }
    var side = 1;
    e.pts = route(1);
    if (blocked(e.pts)) { var alt = route(-1); if (!blocked(alt)) { e.pts = alt; side = -1; } }
    var lp = e.pts[1][LR ? 1 : 0];
    if (LR) { e.lx = (a.cx + b.cx) / 2; e.ly = lp + side * (ls * 0.9 + 4); }
    else { e.lx = lp + side * (ls * 0.6 + 4 + e.label.length * ls * 0.3); e.ly = (a.cy + b.cy) / 2; }
};

// ---------------------------------------------------------------- geometry -> point lists
// A "subpath" is an array of points { x, y, l: [x, y] (in handle), r: [x, y] (out handle) }.

DD.pt = function (x, y, lx, ly, rx, ry) {
    return { x: x, y: y, l: [lx === undefined ? x : lx, ly === undefined ? y : ly], r: [rx === undefined ? x : rx, ry === undefined ? y : ry] };
};

DD.shapePoints = function (n, o) {
    var x0 = n.cx - n.w / 2, y0 = n.cy - n.h / 2, x1 = n.cx + n.w / 2, y1 = n.cy + n.h / 2, K = 0.5523;
    if (n.shape === "diamond") return [DD.pt(n.cx, y0), DD.pt(x1, n.cy), DD.pt(n.cx, y1), DD.pt(x0, n.cy)];
    if (n.shape === "circle") {
        var hw = n.w / 2, hh = n.h / 2, cx = n.cx, cy = n.cy;
        return [
            DD.pt(cx, y0, cx - K * hw, y0, cx + K * hw, y0),
            DD.pt(x1, cy, x1, cy - K * hh, x1, cy + K * hh),
            DD.pt(cx, y1, cx + K * hw, y1, cx - K * hw, y1),
            DD.pt(x0, cy, x0, cy + K * hh, x0, cy - K * hh)
        ];
    }
    var r = n.shape === "round" ? Math.min(o.radius, n.w / 2, n.h / 2) : 0;
    if (r <= 0.5) return [DD.pt(x0, y0), DD.pt(x1, y0), DD.pt(x1, y1), DD.pt(x0, y1)];
    var k = K * r;
    return [
        DD.pt(x0 + r, y0, x0 + r - k, y0, x0 + r, y0),
        DD.pt(x1 - r, y0, x1 - r, y0, x1 - r + k, y0),
        DD.pt(x1, y0 + r, x1, y0 + r - k, x1, y0 + r),
        DD.pt(x1, y1 - r, x1, y1 - r, x1, y1 - r + k),
        DD.pt(x1 - r, y1, x1 - r + k, y1, x1 - r, y1),
        DD.pt(x0 + r, y1, x0 + r, y1, x0 + r - k, y1),
        DD.pt(x0, y1 - r, x0, y1 - r + k, x0, y1 - r),
        DD.pt(x0, y0 + r, x0, y0 + r, x0, y0 + r - k)
    ];
};

// Arrow along a polyline pts = [[x,y], ...]: one thin quad per segment, a small square at each bend,
// and a triangle per arrow head. Returns a list of subpaths.
DD.arrowPoints = function (pts, kind, lw) {
    var subs = [], w = lw / 2, i;
    var headEnd = kind === "->" || kind === "<->", headStart = kind === "<->";
    pts = pts.slice(0);
    function seg(i0, i1) {
        var dx = pts[i1][0] - pts[i0][0], dy = pts[i1][1] - pts[i0][1], l = Math.sqrt(dx * dx + dy * dy);
        return { l: l, ux: l ? dx / l : 1, uy: l ? dy / l : 0 };
    }
    var hl = Math.max(10, lw * 4), heads = [];
    function makeHead(tipI, fromI) {
        var s = seg(fromI, tipI), h = Math.min(hl, s.l * 0.45), hw = h * 0.45, tx = pts[tipI][0], ty = pts[tipI][1];
        var bx = tx - s.ux * h, by = ty - s.uy * h, px = -s.uy, py = s.ux;
        heads.push([DD.pt(tx, ty), DD.pt(bx + px * hw, by + py * hw), DD.pt(bx - px * hw, by - py * hw)]);
        pts[tipI] = [tx - s.ux * h * 0.9, ty - s.uy * h * 0.9]; // pull the line back under the head
    }
    if (pts.length < 2) return [];
    if (headEnd) makeHead(pts.length - 1, pts.length - 2);
    if (headStart) makeHead(0, 1);
    for (i = 0; i + 1 < pts.length; i++) {
        var s = seg(i, i + 1);
        if (s.l < 0.5) continue;
        var px = -s.uy * w, py = s.ux * w, x1 = pts[i][0], y1 = pts[i][1], x2 = pts[i + 1][0], y2 = pts[i + 1][1];
        subs.push([DD.pt(x1 + px, y1 + py), DD.pt(x2 + px, y2 + py), DD.pt(x2 - px, y2 - py), DD.pt(x1 - px, y1 - py)]);
        if (i > 0) subs.push([DD.pt(x1 - w, y1 - w), DD.pt(x1 + w, y1 - w), DD.pt(x1 + w, y1 + w), DD.pt(x1 - w, y1 + w)]);
    }
    return subs.concat(heads);
};

// ---------------------------------------------------------------- Photoshop drawing

DD.cTID = function (s) { return charIDToTypeID(s); };
DD.sTID = function (s) { return stringIDToTypeID(s); };

DD.hex = function (h) {
    h = String(h).replace(/^#/, "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-fA-F]{6}$/.test(h)) h = "000000";
    return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16), hex: h };
};
DD.solid = function (h) { var c = new SolidColor(); c.rgb.hexValue = DD.hex(h).hex; return c; };
DD.rgbDesc = function (h) {
    var c = DD.hex(h), d = new ActionDescriptor();
    d.putDouble(DD.cTID("Rd  "), c.r); d.putDouble(DD.cTID("Grn "), c.g); d.putDouble(DD.cTID("Bl  "), c.b);
    return d;
};

DD.makePath = function (doc, subs, name) {
    var infos = [];
    for (var s = 0; s < subs.length; s++) {
        var pts = [];
        for (var i = 0; i < subs[s].length; i++) {
            var p = subs[s][i], pi = new PathPointInfo();
            pi.kind = PointKind.CORNERPOINT;
            pi.anchor = [p.x, p.y];
            pi.leftDirection = p.l;
            pi.rightDirection = p.r;
            pts.push(pi);
        }
        var sp = new SubPathInfo();
        sp.closed = true;
        sp.operation = ShapeOperation.SHAPEADD;
        sp.entireSubPath = pts;
        infos.push(sp);
    }
    return doc.pathItems.add(name, infos);
};

// Puts the active layer into `set` if Photoshop created it somewhere else.
DD.intoSet = function (layer, set) {
    try { if (layer.parent !== set) layer.move(set, ElementPlacement.INSIDE); } catch (e) {}
};

DD.addLayerStroke = function (color, size) {
    var desc = new ActionDescriptor(), ref = new ActionReference(), C = DD.cTID;
    ref.putProperty(C("Prpr"), C("Lefx"));
    ref.putEnumerated(C("Lyr "), C("Ordn"), C("Trgt"));
    desc.putReference(C("null"), ref);
    var fx = new ActionDescriptor(), st = new ActionDescriptor();
    fx.putUnitDouble(C("Scl "), C("#Prc"), 100);
    st.putBoolean(C("enab"), true);
    st.putEnumerated(C("Styl"), C("FStl"), C("InsF"));
    st.putEnumerated(C("PntT"), C("FrFl"), C("SClr"));
    st.putEnumerated(C("Md  "), C("BlnM"), C("Nrml"));
    st.putUnitDouble(C("Opct"), C("#Prc"), 100);
    st.putUnitDouble(C("Sz  "), C("#Pxl"), size);
    st.putObject(C("Clr "), C("RGBC"), DD.rgbDesc(color));
    fx.putObject(C("FrFX"), C("FrFX"), st);
    desc.putObject(C("T   "), C("Lefx"), fx);
    executeAction(C("setd"), desc, DialogModes.NO);
};

// Draws subpaths as a vector shape layer (falls back to a filled pixel layer). Returns the layer.
DD.drawShape = function (doc, set, subs, name, fill, stroke, strokeW) {
    var path = DD.makePath(doc, subs, "dd-tmp"), layer = null;
    try {
        doc.activeLayer = set;
        path.select();
        var C = DD.cTID, desc = new ActionDescriptor(), ref = new ActionReference();
        ref.putClass(DD.sTID("contentLayer"));
        desc.putReference(C("null"), ref);
        var using = new ActionDescriptor(), type = new ActionDescriptor();
        type.putObject(C("Clr "), C("RGBC"), DD.rgbDesc(fill));
        using.putObject(C("Type"), DD.sTID("solidColorLayer"), type);
        desc.putObject(C("Usng"), DD.sTID("contentLayer"), using);
        executeAction(C("Mk  "), desc, DialogModes.NO);
        layer = doc.activeLayer;
        DD.intoSet(layer, set);
        layer.name = name;
        if (stroke && strokeW > 0) { try { DD.addLayerStroke(stroke, strokeW); } catch (e1) {} }
    } catch (e) {
        layer = set.artLayers.add();
        layer.name = name;
        doc.activeLayer = layer;
        path.fillPath(DD.solid(fill), ColorBlendMode.NORMAL, 100, true, 0, true, true);
        if (stroke && strokeW > 0) {
            path.makeSelection(0, true, SelectionType.REPLACE);
            doc.selection.stroke(DD.solid(stroke), strokeW, StrokeLocation.INSIDE);
            doc.selection.deselect();
        }
    }
    try { path.remove(); } catch (e2) {}
    return layer;
};

DD.drawText = function (doc, set, text, cx, cy, size, o, color) {
    var layer = set.artLayers.add();
    layer.kind = LayerKind.TEXT;
    var t = layer.textItem, lines = text.split("\n"), lead = size * 1.2;
    t.kind = TextType.POINTTEXT;
    t.contents = lines.join("\r");
    try { t.font = o.font; } catch (e) {}
    t.size = size;
    t.color = DD.solid(color);
    t.justification = Justification.CENTER;
    t.useAutoLeading = false;
    t.leading = lead;
    t.position = [cx, cy - (lines.length - 1) * lead / 2 + size * 0.35];
    layer.name = lines.join(" ");
    return layer;
};

DD.draw = function (g, o) {
    var doc = app.activeDocument;
    var ox = 0, oy = 0;
    if (!o.newDoc) { // center the diagram in the existing canvas
        ox = Math.round((doc.width.as("px") - g.width) / 2);
        oy = Math.round((doc.height.as("px") - g.height) / 2);
        for (var i = 0; i < g.nodes.length; i++) { g.nodes[i].cx += ox; g.nodes[i].cy += oy; }
        for (var j = 0; j < g.edges.length; j++) {
            var e = g.edges[j];
            if (e.skip) continue;
            for (var q = 0; q < e.pts.length; q++) { e.pts[q][0] += ox; e.pts[q][1] += oy; }
            e.lx += ox; e.ly += oy;
        }
    }
    var root = doc.layerSets.add(); root.name = "Diagram";
    var links = root.layerSets.add(); links.name = "Links";
    var boxes = root.layerSets.add(); boxes.name = "Boxes"; // added second = on top of the links
    var k, n;
    for (k = 0; k < g.nodes.length; k++) {
        n = g.nodes[k];
        var grp = boxes.layerSets.add();
        grp.name = n.name.replace(/\n/g, " ");
        DD.drawShape(doc, grp, [DD.shapePoints(n, o)], "shape", n.color || o.fill, o.stroke, o.strokeWidth);
        DD.drawText(doc, grp, n.name, n.cx, n.cy, o.fontSize, o, o.text);
    }
    for (k = 0; k < g.edges.length; k++) {
        var ed = g.edges[k];
        if (ed.skip) continue;
        var nm = g.nodes[ed.from].name + " " + ed.kind + " " + g.nodes[ed.to].name;
        DD.drawShape(doc, links, DD.arrowPoints(ed.pts, ed.kind, o.lineWidth), nm.replace(/\n/g, " "), o.line, null, 0);
        if (ed.label) DD.drawText(doc, links, ed.label, ed.lx, ed.ly, Math.round(o.fontSize * 0.75), o, o.line);
    }
    doc.activeLayer = root;
};

// ---------------------------------------------------------------- settings memory

DD.prefsFile = function () { return new File(Folder.userData + "/DrawDiagram-settings.txt"); };
DD.specFile = function () { return new File(Folder.userData + "/DrawDiagram-last.txt"); };

DD.readFile = function (f) {
    if (!f.exists) return null;
    f.encoding = "UTF-8";
    if (!f.open("r")) return null;
    var s = f.read(); f.close(); return s;
};
DD.writeFile = function (f, s) { f.encoding = "UTF-8"; if (f.open("w")) { f.write(s); f.close(); } };

DD.loadOptions = function () {
    var o = {}, k;
    for (k in DD.defaults) if (DD.has(DD.defaults, k)) o[k] = DD.defaults[k];
    var s = DD.readFile(DD.prefsFile());
    if (s) {
        var lines = s.split("\n");
        for (var i = 0; i < lines.length; i++) {
            var eq = lines[i].indexOf("=");
            if (eq < 1) continue;
            k = lines[i].substr(0, eq); var v = lines[i].substr(eq + 1);
            if (!DD.has(DD.defaults, k) || k === "spec") continue;
            if (typeof DD.defaults[k] === "number") { v = parseFloat(v); if (isNaN(v)) continue; }
            if (typeof DD.defaults[k] === "boolean") v = v === "true";
            o[k] = v;
        }
    }
    var spec = DD.readFile(DD.specFile());
    if (spec) o.spec = spec;
    return o;
};

DD.saveOptions = function (o) {
    var s = "";
    for (var k in o) if (DD.has(o, k) && k !== "spec") s += k + "=" + o[k] + "\n";
    DD.writeFile(DD.prefsFile(), s);
    DD.writeFile(DD.specFile(), o.spec);
};

// ---------------------------------------------------------------- dialog

DD.dialog = function (o) {
    var w = new Window("dialog", "Draw Diagram");
    w.orientation = "row"; w.alignChildren = "top";

    var left = w.add("panel", undefined, "Diagram  (A -> B : label)");
    left.alignChildren = "fill";
    var spec = left.add("edittext", undefined, o.spec, { multiline: true, scrolling: true, wantReturn: true });
    spec.preferredSize = [440, 330];
    left.add("statictext", undefined, "[Box]  (Rounded)  <Diamond>  ((Circle))   colour: [Box]{#ffcc00}", { multiline: false });
    left.add("statictext", undefined, "->  arrow     <->  two-way     --  line     \\n  new line     #  comment");
    var fileRow = left.add("group");
    var bLoad = fileRow.add("button", undefined, "Load...");
    var bSave = fileRow.add("button", undefined, "Save...");
    var bEx = fileRow.add("button", undefined, "Example");

    var right = w.add("group"); right.orientation = "column"; right.alignChildren = "fill";
    var lay = right.add("panel", undefined, "Layout"); lay.alignChildren = "left";
    function row(parent, label, value, chars) {
        var g = parent.add("group");
        var st = g.add("statictext", undefined, label); st.preferredSize = [100, -1];
        var et = g.add("edittext", undefined, String(value)); et.characters = chars || 6;
        return et;
    }
    function drop(parent, label, items, sel) {
        var g = parent.add("group");
        var st = g.add("statictext", undefined, label); st.preferredSize = [100, -1];
        var d = g.add("dropdownlist", undefined, items); d.selection = sel; return d;
    }
    var dirs = ["Top to bottom", "Left to right"], dirKeys = ["TD", "LR"];
    var shapes = ["Rounded box", "Box", "Diamond", "Circle"], shapeKeys = ["round", "rect", "diamond", "circle"];
    function idx(keys, v) { for (var i = 0; i < keys.length; i++) if (keys[i] === v) return i; return 0; }
    var dDir = drop(lay, "Direction", dirs, idx(dirKeys, o.direction));
    var dShape = drop(lay, "Default shape", shapes, idx(shapeKeys, o.defaultShape));
    var eRankGap = row(lay, "Rank gap", o.layerGap);
    var eNodeGap = row(lay, "Node gap", o.nodeGap);
    var eMinW = row(lay, "Min box width", o.minWidth);
    var ePad = row(lay, "Padding", o.padding);
    var eRad = row(lay, "Corner radius", o.radius);

    var sty = right.add("panel", undefined, "Style"); sty.alignChildren = "left";
    var eFont = row(sty, "Font (PS name)", o.font, 12);
    var eSize = row(sty, "Font size px", o.fontSize);
    var eLine = row(sty, "Line width", o.lineWidth);
    var eStrokeW = row(sty, "Border width", o.strokeWidth);
    var eFill = row(sty, "Fill", o.fill, 8);
    var eStroke = row(sty, "Border", o.stroke, 8);
    var eText = row(sty, "Text", o.text, 8);
    var eLineC = row(sty, "Lines", o.line, 8);

    var cNew = right.add("checkbox", undefined, "New document sized to fit");
    cNew.value = o.newDoc || app.documents.length === 0;
    if (app.documents.length === 0) cNew.enabled = false;

    var btns = right.add("group"); btns.alignment = "right";
    btns.add("button", undefined, "Cancel", { name: "cancel" });
    var bOk = btns.add("button", undefined, "Draw", { name: "ok" });

    bEx.onClick = function () { spec.text = DD.defaults.spec; };
    bLoad.onClick = function () {
        var f = File.openDialog("Load diagram text", "Text:*.txt;*.diagram,All files:*.*");
        if (f) { var s = DD.readFile(f); if (s !== null) spec.text = s; }
    };
    bSave.onClick = function () {
        var f = File.saveDialog("Save diagram text", "Text:*.txt");
        if (f) DD.writeFile(f, spec.text);
    };

    function num(et, def) { var v = parseFloat(et.text); return isNaN(v) ? def : v; }
    bOk.onClick = function () {
        o.spec = spec.text;
        o.direction = dirKeys[dDir.selection.index];
        o.defaultShape = shapeKeys[dShape.selection.index];
        o.layerGap = num(eRankGap, o.layerGap); o.nodeGap = num(eNodeGap, o.nodeGap);
        o.minWidth = num(eMinW, o.minWidth); o.padding = num(ePad, o.padding); o.radius = num(eRad, o.radius);
        o.font = DD.trim(eFont.text) || DD.defaults.font; o.fontSize = num(eSize, o.fontSize);
        o.lineWidth = num(eLine, o.lineWidth); o.strokeWidth = num(eStrokeW, o.strokeWidth);
        o.fill = eFill.text; o.stroke = eStroke.text; o.text = eText.text; o.line = eLineC.text;
        o.newDoc = cNew.value;
        w.close(1);
    };
    return w.show() === 1;
};

// ---------------------------------------------------------------- main

DD.run = function () {
    var o = DD.loadOptions();
    if (!DD.dialog(o)) return;
    DD.saveOptions(o);

    var g = DD.layout(DD.parse(o.spec, o), o);
    if (!g.nodes.length) { alert("Nothing to draw - write something like:\nStart -> Next step"); return; }

    var oldRuler = app.preferences.rulerUnits, oldType = app.preferences.typeUnits, oldDialogs = app.displayDialogs;
    app.preferences.rulerUnits = Units.PIXELS;
    app.preferences.typeUnits = TypeUnits.PIXELS;
    app.displayDialogs = DialogModes.NO;
    try {
        if (o.newDoc || app.documents.length === 0) {
            app.documents.add(g.width, g.height, 144, "Diagram", NewDocumentMode.RGB, DocumentFill.WHITE);
        }
        DD.current = { g: g, o: o };
        app.activeDocument.suspendHistory("Draw Diagram", "DD.draw(DD.current.g, DD.current.o)");
    } catch (e) {
        alert("Draw Diagram failed:\n" + e + (e.line ? "\n(line " + e.line + ")" : ""));
    } finally {
        app.preferences.rulerUnits = oldRuler;
        app.preferences.typeUnits = oldType;
        app.displayDialogs = oldDialogs;
    }
};

// A test runner can set $.global.DD_NO_RUN = true and //@include this file to use DD without the dialog.
if (typeof app !== "undefined" && typeof Window !== "undefined" && !(typeof DD_NO_RUN !== "undefined" && DD_NO_RUN)) DD.run();
