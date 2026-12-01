# Photoshop diagram scripts

Two ExtendScript (`.jsx`) scripts for drawing diagrams in Photoshop. No install, no plugins and no developer mode
needed; they run in any Photoshop from CS6 to the current version.

**Run:** Photoshop → *File → Scripts → Browse…* → pick the `.jsx` file.
**Install permanently:** copy the files into Photoshop's `Presets/Scripts` folder (e.g.
`C:\Program Files\Adobe\Adobe Photoshop 2026\Presets\Scripts` or
`/Applications/Adobe Photoshop 2026/Presets/Scripts`) and restart. They then appear under *File → Scripts*, and you
can give them a keyboard shortcut in *Edit → Keyboard Shortcuts → Application Menus → File → Scripts*.

## DrawDiagram.jsx: text in, diagram out

Type the diagram, one link per line. The script lays it out automatically (in ranks, with fewer crossings, and
loops routed around the side) and draws it.

```
(Start) -> [Load data] -> <Valid?>
<Valid?> -> [Process] : yes
<Valid?> -> [Show error] : no
[Show error] -> [Load data]
[Process] -> ((Done)){#9fe0a0}
```

| Write | Gives |
|---|---|
| `[Box]` `(Rounded)` `<Diamond>` `((Circle))` | node shapes (plain text uses the default shape) |
| `{#ffcc00}` after a node | that node's fill colour |
| `A -> B`, `A <-> B`, `A -- B` | arrow, two-way arrow, plain line |
| `A -> B -> C` | chains |
| `A -> B : label` | text on the (last) link |
| `First line\nSecond line` | a line break inside a node |
| `# ...` | a comment |

The dialog also sets the direction (top to bottom or left to right), gaps, box size, corner radius, font
(its PostScript name, e.g. `ArialMT`, `Helvetica-Bold`, `SegoeUI`), font size, line widths and colours. It can draw
into a new document sized to fit, or centred into the open document. *Load…/Save…* keep diagram texts as `.txt`;
the last diagram and settings are remembered.

The result is fully editable: a **Diagram** group with **Boxes** (one group per node: a vector shape layer with a
stroke layer style, plus a text layer) and **Links** (vector shape layers and label text layers). It is one undo
step.

## ConnectLayers.jsx: arrows between your own layers

For diagrams you lay out by hand. Select two or more layers (Ctrl/Cmd-click in the Layers panel) and run the
script. It chains them in reading order (left to right, or top to bottom if they are stacked) with arrows from edge
to edge. You can choose arrow, two-way or line, the width, the gap and the colour. If you move a box, delete its
arrow and run the script again.
