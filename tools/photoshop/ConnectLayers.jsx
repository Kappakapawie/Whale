// ConnectLayers.jsx - draw arrows between the layers you have selected in Photoshop.
//
// For diagrams you build by hand: select two or more layers (Ctrl/Cmd-click in the Layers panel), run
// File > Scripts > Browse... > ConnectLayers.jsx. The layers are chained in reading order (left to right, or
// top to bottom when they are stacked more vertically) and each pair gets an arrow from edge to edge.
// Every arrow is an editable vector shape layer. One undo step.
//
// Plain ExtendScript (ES3).

#target photoshop

var CL = {};
CL.C = function (s) { return charIDToTypeID(s); };
CL.S = function (s) { return stringIDToTypeID(s); };

CL.defaults = { kind: "->", width: 3, color: "#2b3a4a", gap: 6, reverse: false };

// ---------------------------------------------------------------- selected layers + bounds

CL.selectedIndexes = function () {
    var out = [], ref = new ActionReference();
    ref.putEnumerated(CL.C("Dcmn"), CL.C("Ordn"), CL.C("Trgt"));
    var d = executeActionGet(ref), hasBg = true;
    try { app.activeDocument.backgroundLayer; } catch (e) { hasBg = false; }
    if (d.hasKey(CL.S("targetLayers"))) {
        var list = d.getList(CL.S("targetLayers"));
        for (var i = 0; i < list.count; i++) out.push(list.getReference(i).getIndex() + (hasBg ? 0 : 1));
    } else {
        var r2 = new ActionReference();
        r2.putEnumerated(CL.C("Lyr "), CL.C("Ordn"), CL.C("Trgt"));
        out.push(executeActionGet(r2).getInteger(CL.C("ItmI")));
    }
    return out;
};

CL.layerInfo = function (index) {
    var ref = new ActionReference();
    ref.putIndex(CL.C("Lyr "), index);
    var d = executeActionGet(ref), b = d.getObjectValue(CL.S("bounds"));
    function v(k) { return b.getUnitDoubleValue(CL.S(k)); }
    return { name: d.getString(CL.C("Nm  ")), x0: v("left"), y0: v("top"), x1: v("right"), y1: v("bottom") };
};

// ---------------------------------------------------------------- geometry

// From the center of box a towards b, the point on a's edge (+gap).
CL.edgePoint = function (a, b, gap) {
    var acx = (a.x0 + a.x1) / 2, acy = (a.y0 + a.y1) / 2, bcx = (b.x0 + b.x1) / 2, bcy = (b.y0 + b.y1) / 2;
    var dx = bcx - acx, dy = bcy - acy, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var hw = (a.x1 - a.x0) / 2, hh = (a.y1 - a.y0) / 2;
    var t = Math.min(Math.abs(dx) > 1e-9 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-9 ? hh / Math.abs(dy) : 1e9);
    return [acx + dx * t + dx / len * gap, acy + dy * t + dy / len * gap];
};

CL.pt = function (x, y) { return { x: x, y: y }; };

CL.arrowSubpaths = function (p1, p2, kind, lw) {
    var dx = p2[0] - p1[0], dy = p2[1] - p1[1], len = Math.sqrt(dx * dx + dy * dy);
    if (len < 2) return [];
    var ux = dx / len, uy = dy / len, px = -uy, py = ux, w = lw / 2;
    var hl = Math.min(Math.max(10, lw * 4), len * 0.4), hw = hl * 0.45;
    var hEnd = kind === "->" || kind === "<->", hStart = kind === "<->";
    var sx = p1[0] + (hStart ? ux * hl * 0.9 : 0), sy = p1[1] + (hStart ? uy * hl * 0.9 : 0);
    var ex = p2[0] - (hEnd ? ux * hl * 0.9 : 0), ey = p2[1] - (hEnd ? uy * hl * 0.9 : 0);
    var subs = [[CL.pt(sx + px * w, sy + py * w), CL.pt(ex + px * w, ey + py * w), CL.pt(ex - px * w, ey - py * w), CL.pt(sx - px * w, sy - py * w)]];
    function head(tx, ty, ox, oy) {
        var bx = tx - ox * hl, by = ty - oy * hl;
        subs.push([CL.pt(tx, ty), CL.pt(bx + px * hw, by + py * hw), CL.pt(bx - px * hw, by - py * hw)]);
    }
    if (hEnd) head(p2[0], p2[1], ux, uy);
    if (hStart) head(p1[0], p1[1], -ux, -uy);
    return subs;
};

// ---------------------------------------------------------------- drawing

CL.rgb = function (h) {
    h = String(h).replace(/^#/, "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-fA-F]{6}$/.test(h)) h = "000000";
    var d = new ActionDescriptor();
    d.putDouble(CL.C("Rd  "), parseInt(h.substr(0, 2), 16));
    d.putDouble(CL.C("Grn "), parseInt(h.substr(2, 2), 16));
    d.putDouble(CL.C("Bl  "), parseInt(h.substr(4, 2), 16));
    return { desc: d, hex: h };
};

CL.shapeLayer = function (doc, subs, name, color) {
    var infos = [];
    for (var s = 0; s < subs.length; s++) {
        var pts = [];
        for (var i = 0; i < subs[s].length; i++) {
            var p = new PathPointInfo();
            p.kind = PointKind.CORNERPOINT;
            p.anchor = p.leftDirection = p.rightDirection = [subs[s][i].x, subs[s][i].y];
            pts.push(p);
        }
        var sp = new SubPathInfo();
        sp.closed = true; sp.operation = ShapeOperation.SHAPEADD; sp.entireSubPath = pts;
        infos.push(sp);
    }
    var path = doc.pathItems.add("cl-tmp", infos), c = CL.rgb(color);
    try {
        path.select();
        var desc = new ActionDescriptor(), ref = new ActionReference();
        ref.putClass(CL.S("contentLayer"));
        desc.putReference(CL.C("null"), ref);
        var using = new ActionDescriptor(), type = new ActionDescriptor();
        type.putObject(CL.C("Clr "), CL.C("RGBC"), c.desc);
        using.putObject(CL.C("Type"), CL.S("solidColorLayer"), type);
        desc.putObject(CL.C("Usng"), CL.S("contentLayer"), using);
        executeAction(CL.C("Mk  "), desc, DialogModes.NO);
    } catch (e) {
        var layer = doc.artLayers.add();
        var col = new SolidColor(); col.rgb.hexValue = c.hex;
        path.fillPath(col, ColorBlendMode.NORMAL, 100, true, 0, true, true);
    }
    doc.activeLayer.name = name;
    try { path.remove(); } catch (e2) {}
};

CL.connect = function (o) {
    var doc = app.activeDocument, idx = CL.selectedIndexes(), boxes = [], i;
    for (i = 0; i < idx.length; i++) {
        var b = CL.layerInfo(idx[i]);
        if (b.x1 - b.x0 > 0 && b.y1 - b.y0 > 0) boxes.push(b);
    }
    if (boxes.length < 2) { alert("Select at least two (non-empty) layers to connect."); return; }
    // reading order along the axis where the layers are spread out most
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (i = 0; i < boxes.length; i++) {
        var cx = (boxes[i].x0 + boxes[i].x1) / 2, cy = (boxes[i].y0 + boxes[i].y1) / 2;
        minX = Math.min(minX, cx); maxX = Math.max(maxX, cx); minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);
    }
    var horiz = maxX - minX >= maxY - minY;
    boxes.sort(function (a, b) {
        return horiz ? (a.x0 + a.x1) - (b.x0 + b.x1) : (a.y0 + a.y1) - (b.y0 + b.y1);
    });
    if (o.reverse) boxes.reverse();
    for (i = 0; i + 1 < boxes.length; i++) {
        var a = boxes[i], z = boxes[i + 1];
        var subs = CL.arrowSubpaths(CL.edgePoint(a, z, o.gap), CL.edgePoint(z, a, o.gap), o.kind, o.width);
        if (subs.length) CL.shapeLayer(doc, subs, a.name + " " + o.kind + " " + z.name, o.color);
    }
};

// ---------------------------------------------------------------- dialog + main

CL.dialog = function (o) {
    var w = new Window("dialog", "Connect Layers");
    w.alignChildren = "left";
    var g1 = w.add("group"); g1.add("statictext", undefined, "Style");
    var kinds = ["Arrow  ->", "Two-way  <->", "Line  --"], keys = ["->", "<->", "--"];
    var dd = g1.add("dropdownlist", undefined, kinds); dd.selection = 0;
    var g2 = w.add("group"); g2.add("statictext", undefined, "Line width");
    var ew = g2.add("edittext", undefined, String(o.width)); ew.characters = 5;
    g2.add("statictext", undefined, "Gap");
    var eg = g2.add("edittext", undefined, String(o.gap)); eg.characters = 5;
    var g3 = w.add("group"); g3.add("statictext", undefined, "Colour");
    var ec = g3.add("edittext", undefined, o.color); ec.characters = 9;
    var cr = w.add("checkbox", undefined, "Reverse direction (right to left / bottom to top)");
    var b = w.add("group"); b.alignment = "right";
    b.add("button", undefined, "Cancel", { name: "cancel" });
    var ok = b.add("button", undefined, "Connect", { name: "ok" });
    ok.onClick = function () {
        o.kind = keys[dd.selection.index];
        var v = parseFloat(ew.text); if (!isNaN(v) && v > 0) o.width = v;
        v = parseFloat(eg.text); if (!isNaN(v)) o.gap = v;
        o.color = ec.text; o.reverse = cr.value;
        w.close(1);
    };
    return w.show() === 1;
};

CL.run = function () {
    if (!app.documents.length) { alert("Open a document and select the layers to connect first."); return; }
    var o = {};
    for (var k in CL.defaults) o[k] = CL.defaults[k];
    if (!CL.dialog(o)) return;
    var oldRuler = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;
    try {
        CL.opts = o;
        app.activeDocument.suspendHistory("Connect Layers", "CL.connect(CL.opts)");
    } catch (e) {
        alert("Connect Layers failed:\n" + e + (e.line ? "\n(line " + e.line + ")" : ""));
    } finally {
        app.preferences.rulerUnits = oldRuler;
    }
};

if (typeof app !== "undefined" && typeof Window !== "undefined") CL.run();
