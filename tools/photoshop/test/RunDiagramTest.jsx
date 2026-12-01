// Non-interactive test: draws a few diagrams with DrawDiagram.jsx into new documents, saves each as PNG
// next to this file (test/out/*.png) and writes test/out/log.txt. Run from Photoshop or via
// PowerShell COM / AppleScript "do javascript". Closes the documents it created.
#target photoshop
$.global.DD_NO_RUN = true;
//@include "../DrawDiagram.jsx"

(function () {
    var here = File($.fileName).parent, outDir = new Folder(here + "/out");
    if (!outDir.exists) outDir.create();
    var log = [];
    var cases = [
        { name: "flow-td", direction: "TD", spec: DD.defaults.spec },
        { name: "flow-lr", direction: "LR", spec: "Idea -> Sketch -> Prototype\nPrototype -> Test\nTest -> Sketch : fails\nTest -> ((Ship)){#9fe0a0} : works\nPrototype <-> Docs\nTest -- Notes" },
        { name: "multiline", direction: "TD", spec: "[Two\\nlines] -> <Ok?>\n<Ok?> -> (Yes) : y\n<Ok?> -> (No) : n" }
    ];
    var oldRuler = app.preferences.rulerUnits, oldType = app.preferences.typeUnits, oldDialogs = app.displayDialogs;
    app.preferences.rulerUnits = Units.PIXELS;
    app.preferences.typeUnits = TypeUnits.PIXELS;
    app.displayDialogs = DialogModes.NO;
    for (var i = 0; i < cases.length; i++) {
        var c = cases[i], o = {};
        for (var k in DD.defaults) o[k] = DD.defaults[k];
        o.direction = c.direction; o.spec = c.spec; o.newDoc = true;
        var doc = null;
        try {
            var g = DD.layout(DD.parse(o.spec, o), o);
            doc = app.documents.add(g.width, g.height, 144, "test-" + c.name, NewDocumentMode.RGB, DocumentFill.WHITE);
            DD.current = { g: g, o: o };
            doc.suspendHistory("Draw Diagram", "DD.draw(DD.current.g, DD.current.o)");
            // count what was made
            var root = doc.layerSets.getByName("Diagram");
            var boxes = root.layerSets.getByName("Boxes"), links = root.layerSets.getByName("Links");
            var shapeKinds = [];
            for (var b = 0; b < boxes.layerSets.length; b++) {
                var grp = boxes.layerSets[b];
                for (var L = 0; L < grp.artLayers.length; L++) shapeKinds.push(String(grp.artLayers[L].kind).replace("LayerKind.", ""));
            }
            var png = new PNGSaveOptions();
            doc.saveAs(new File(outDir + "/" + c.name + ".png"), png, true, Extension.LOWERCASE);
            log.push("OK   " + c.name + "  " + g.width + "x" + g.height + "  boxes=" + boxes.layerSets.length +
                     " links=" + links.artLayers.length + "  box layer kinds: " + shapeKinds.join(","));
        } catch (e) {
            log.push("FAIL " + c.name + "  " + e + (e.line ? " (line " + e.line + ")" : ""));
        }
        if (doc) try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (e2) {}
    }
    app.preferences.rulerUnits = oldRuler; app.preferences.typeUnits = oldType; app.displayDialogs = oldDialogs;
    var f = new File(outDir + "/log.txt"); f.encoding = "UTF-8"; f.open("w"); f.write(log.join("\n") + "\n"); f.close();
    return log.join("\n");
})();
