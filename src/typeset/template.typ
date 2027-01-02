// Sets whatever /article.json describes (src/typeset/sheet.ts writes it). The file holds data only:
// no text of an article is ever read as Typst code.

#let sheet = json("/article.json")
#let look = sheet.look
#let pt(n) = n * 1pt

// ------------------------------------------------------------- formulas

#let variants = (
  bold: math.bold, italic: math.italic, upright: math.upright, bb: math.bb, cal: math.cal,
  frak: math.frak, sans: math.sans, mono: math.mono, scr: math.scr,
  boldItalic: b => math.bold(math.italic(b)), boldUpright: b => math.bold(math.upright(b)),
)
#let glyph(s) = if s.clusters().len() == 1 { symbol(s) } else { s }

#let formula(n) = {
  let kind = n.kind
  if kind == "row" { n.items.map(formula).join() } else if kind == "symbol" {
    let body = if n.at("op", default: false) { math.op(n.text) } else { [#glyph(n.text)] }
    let style = n.at("variant", default: none)
    if style == none { body } else { variants.at(style)(body) }
  } else if kind == "space" { h(n.width * 1em) } else if kind == "fraction" {
    let (a, b) = (formula(n.top), formula(n.bottom))
    if n.line { math.frac(a, b) } else { math.mat(delim: none, (a,), (b,)) }
  } else if kind == "root" {
    if "index" in n { math.root(formula(n.index), formula(n.body)) } else { math.sqrt(formula(n.body)) }
  } else if kind == "scripts" {
    let base = formula(n.base)
    let limits = n.at("limits", default: none)
    if limits == true { base = math.limits(base) } else if limits == false { base = math.scripts(base) }
    let args = (:)
    if "sup" in n { args.insert("t", formula(n.sup)) }
    if "sub" in n { args.insert("b", formula(n.sub)) }
    math.attach(base, ..args)
  } else if kind == "stack" {
    let base = formula(n.base)
    let brace = n.at("brace", default: none)
    let over = if "over" in n { formula(n.over) }
    let under = if "under" in n { formula(n.under) }
    if brace == "over" { math.overbrace(base, over) } else if brace == "under" { math.underbrace(base, under) } else {
      math.attach(math.limits(base), ..(if over != none { (t: over) } else { (:) }), ..(if under != none { (b: under) } else { (:) }))
    }
  } else if kind == "fence" {
    math.lr([#if n.open != "" { glyph(n.open) }#formula(n.body)#if n.close != "" { glyph(n.close) }])
  } else if kind == "accent" {
    if n.accent == "overline" { math.overline(formula(n.body)) } else if n.accent == "underline" { math.underline(formula(n.body)) } else {
      math.accent(formula(n.body), n.accent)
    }
  } else if kind == "matrix" {
    let rows = n.rows.map(r => r.map(formula))
    if n.align == "aligned" { rows.map(r => r.join(math.align-point())).join(linebreak()) } else {
      math.mat(delim: none, align: if n.align == "left" { left } else { center }, ..rows)
    }
  }
}

// ----------------------------------------------------------------- text

#let inline(runs, size) = {
  for run in runs {
    if "math" in run { math.equation(formula(run.math), alt: run.alt) } else if "note" in run {
      if "body" in run [#footnote(numbering: _ => run.shown, [#block(width: 100%, inline(run.body, look.noteSize)) #label("note:" + run.note)])] else { super(run.shown) }
    } else {
      // Words that must not be divided stand in boxes, and an empty one is a place where a line may break. Neither shows in the text.
      let body = if "words" in run { run.words.map(((t, whole)) => if t == "" { h(0.001pt) } else if whole { box(t) } else { [#t] }).join() } else { [#run.text.split("\n").map(t => [#t]).join(linebreak())] }
      if run.at("bold", default: false) { body = strong(body) }
      // Beside names in capitals: smaller, and the words as they are written.
      if run.at("small", default: false) { body = text(size: 0.72em, style: "italic", weight: 400, body) }
      if run.at("italic", default: false) { body = emph(body) }
      if run.at("underline", default: false) { body = underline(body) }
      if run.at("strike", default: false) { body = strike(body) }
      if run.at("sup", default: false) { body = super(body) }
      if run.at("sub", default: false) { body = sub(body) }
      if "color" in run { body = text(fill: rgb(run.color), body) }
      if "href" in run { body = link(run.href, body) } else if "to" in run { body = link(label(run.to), body) }
      body
    }
  }
}

/// A paragraph that opens with a letter as high as several lines. The words beside it are found by trying how many fit there.
#let initial(b, extra) = layout(room => {
  let lines-beside = b.dropCap
  let pitch = b.leading * b.size
  let whole = par(inline(b.runs, b.size))
  let first = b.runs.first()
  let letter = first.text.clusters().first()
  // Capitals are about two thirds of an em high.
  let big = text(size: pt(((lines-beside - 1) * pitch + 0.66 * b.size) / 0.66), weight: 700, top-edge: "cap-height", bottom-edge: "baseline", letter)
  let indent = measure(big).width + 0.25em.to-absolute()
  let beside = room.width - indent
  let high(content) = measure(block(width: beside, par(content))).height
  let limit = pt(lines-beside * b.size) + (lines-beside - 1) * extra + 1pt
  // Words with the spaces after them; anything that is not plain text stays in one piece.
  let words = ((first + (text: first.text.slice(letter.len()).trim(at: start))),).filter(r => r.text != "") + b.runs.slice(1)
  let atoms = words.map(r => if "text" in r and "math" not in r { r.text.matches(regex("\\S*\\s*")).map(m => m.text).filter(t => t != "").map(t => r + (text: t)) } else { (r,) }).flatten()
  if high(inline(atoms, b.size)) <= limit { return whole }
  let (low, high-end) = (1, calc.min(atoms.len(), 80 * lines-beside))
  while low < high-end {
    let middle = calc.ceil((low + high-end) / 2)
    if high(inline(atoms.slice(0, middle), b.size)) <= limit { low = middle } else { high-end = middle - 1 }
  }
  block(breakable: false, above: 0pt, below: extra, width: 100%, {
    place(top + left, dy: 0.1em, [#block(big)#label("~initial")])
    let (last, ..before) = atoms.slice(0, low).rev()
    let end = if "text" in last { last + (text: last.text.trim(at: end)) } else { last }
    pad(left: indent, par([#inline(before.rev() + (end,), b.size)#linebreak(justify: b.align == "justify")]))
  })
  par(inline(atoms.slice(low), b.size))
})

/// A paragraph. Every line is `leading` high whatever fonts it mixes, because its box is always 1 em.
#let lines(b, body: auto) = {
  let size = pt(b.size)
  // A title or abstract in another language has fonts, line breaks and hyphenation of its own.
  let other = if "locale" in b { sheet.locales.at(b.locale) }
  set text(lang: other.language, region: other.region) if other != none
  set text(dir: rtl) if b.at("rtl", default: false)
  let extra = (b.leading - 1) * size
  set text(tracking: b.tracking * 1em) if "tracking" in b
  set text(size: size, font: (if other == none { sheet.fonts } else { other.fonts }).at(b.at("font", default: "body")), weight: b.at("weight", default: 400), fill: rgb(b.at("color", default: look.ink)), style: if b.at("italic", default: false) { "italic" } else { "normal" })
  set par(
    leading: extra, spacing: extra, justify: b.at("align", default: "left") == "justify",
    first-line-indent: (amount: pt(b.at("indent", default: 0)), all: true), hanging-indent: pt(b.at("hang", default: 0)),
  )
  set align(if b.at("align", default: "left") == "center" { center } else if b.at("align", default: "left") == "right" { right } else { start })
  let content = if body == auto { inline(b.runs, b.size) } else { body }
  // Only the letters on the page are capitals; the article keeps its own.
  if b.at("capitals", default: false) { content = upper(content) }
  let marker = b.at("marker", default: none)
  let lead = b.at("lead", default: none)
  if lead != none {
    let words = text(size: pt(lead.size), font: sheet.fonts.at(lead.font), weight: lead.weight, style: if lead.at("italic", default: false) { "italic" } else { "normal" }, fill: rgb(lead.color), inline(lead.runs, lead.size))
    content = [#heading(level: lead.level, numbering: none, outlined: true, bookmarked: true, if lead.at("capitals", default: false) { upper(words) } else { words })#label(lead.id)#h(0.6em, weak: true)#content]
  }
  if b.at("dropCap", default: 0) > 1 { content = initial(b, extra) } else if marker != none {
    content = grid(columns: (pt(b.markerWidth), 1fr), align: (b.at("markerAlign", default: "right") == "right", false).map(r => if r { right } else { start }), column-gutter: pt(b.markerGap), marker, par(content))
  } else { content = par(content) }
  block(width: 100%, inset: (left: pt(b.at("inset", default: 0)), right: pt(b.at("insetRight", default: b.at("inset", default: 0)))), above: pt(b.before) + extra, below: pt(b.after) + extra, sticky: b.at("keep", default: false), breakable: b.at("breakable", default: true), content)
}

#let tag(b, content) = if "id" in b [#content#label(b.id)] else { content }

// --------------------------------------------------------------- blocks

/// Shows a part of a picture. The picture is drawn whole, and what lies outside the frame is hidden.
#let cropped(i) = layout(room => {
  let width = if "width" in i { pt(i.width) } else { room.width }
  let whole = width / (1 - i.crop.left - i.crop.right)
  let tall = whole * i.ratio
  box(width: width, height: tall * (1 - i.crop.top - i.crop.bottom), clip: true, place(top + left, dx: -whole * i.crop.left, dy: -tall * i.crop.top, image(i.file, alt: i.alt, width: whole, height: tall)))
})
/// A picture with its letter and its own caption.
#let with-part(i, b, drawn) = if "under" in i { stack(spacing: 3pt, drawn, lines((size: b.captionSize, leading: 1.3, align: "center", before: 0, after: 2) + i.under)) } else { drawn }

#let picture(b) = grid(
  columns: b.columns, gutter: 6pt, align: center + if b.images.any(i => "under" in i) { top } else { horizon },
  ..b.images.map(i => with-part(i, b, if "crop" in i { cropped(i) } else if "file" in i { image(i.file, alt: i.alt, width: if "width" in i { pt(i.width) } else { 100% }, fit: "contain") } else {
    rect(width: 100%, height: 90pt, stroke: (paint: rgb(look.muted), thickness: 0.5pt, dash: "dashed"), align(center + horizon, text(fill: rgb(look.muted), size: 8pt, i.missing)))
  })),
)

#let cells(rows, size, widths) = rows.map(row => row.map(c => table.cell(
  colspan: c.at("colSpan", default: 1), rowspan: c.at("rowSpan", default: 1),
  align: (left: left, center: center, right: right).at(c.at("align", default: "left")) + horizon,
  if "whole" in c {
    let (left-side, right-side) = widths.at(str(c.column))
    box(grid(columns: (left-side, right-side), align: (right, left), inline(c.whole, size), inline(c.rest, size)))
  } else { inline(c.runs, size) },
))).flatten()
/// The widest whole part and the widest rest in every column that is aligned at the decimal point.
#let divided(rows, size) = {
  let widths = (:)
  for c in rows.flatten() {
    if "whole" not in c { continue }
    let key = str(c.column)
    let (a, b) = widths.at(key, default: (0pt, 0pt))
    widths.insert(key, (calc.max(a, measure(inline(c.whole, size)).width), calc.max(b, measure(inline(c.rest, size)).width)))
  }
  widths
}

#let grid-table(b) = {
  set text(size: pt(b.size), hyphenate: true)
  set text(font: sheet.fonts.at(b.font)) if "font" in b
  set par(leading: 0.3em, justify: false, first-line-indent: 0pt)
  let strong-line = pt(look.tables.weight) + rgb(look.ink)
  let fine = pt(calc.min(0.5, look.tables.weight)) + rgb(look.ink)
  let (head, body) = (b.rows.slice(0, b.headerRows), b.rows.slice(b.headerRows))
  let kind = b.at("lines", default: look.tables.lines)
  let drawn(widths) = table(
    columns: b.columns.map(c => c * 1fr), inset: (x: 4pt, y: 3.2pt),
    stroke: if kind == "three" { none } else if kind == "grid" { fine } else { (x, y) => if y > 0 { (top: 0.25pt + rgb(look.muted)) } },
    ..(if look.tables.fill != none { (fill: (x, y) => if y < b.headerRows { rgb(look.tables.fill) }) } else { (:) }),
    ..(if head.len() > 0 { (table.header(table.hline(stroke: strong-line), ..cells(head, b.size, widths), table.hline(stroke: fine)),) } else { (table.hline(stroke: strong-line),) }),
    ..cells(body, b.size, widths),
    table.hline(stroke: strong-line),
  )
  if b.rows.flatten().any(c => "whole" in c) { context drawn(divided(b.rows, b.size)) } else { drawn((:)) }
}

#let caption(b) = if b.caption != none { lines((size: b.captionSize, leading: 1.35, align: b.captionAlign, before: 4, after: 4, keep: b.kind == "table") + b.caption) }

#let credit(b) = if b.at("credit", default: none) != none { lines((size: b.captionSize * 0.94, leading: 1.3, align: b.captionAlign, color: look.muted, before: 2, after: 2) + b.credit) }

#let object(b) = {
  let spans = b.at("span", default: false) and sheet.at("columns", default: 1) > 1
  let content = if b.kind == "figure" { block(width: 100%, breakable: false, { picture(b); caption(b); credit(b) }) } else {
    let whole = { caption(b); grid-table(b); if b.notes != none { lines((size: b.captionSize, leading: 1.3, before: 3, after: 0) + b.notes) }; credit(b) }
    // A table that takes less than half a column moves on as a whole; only longer ones are divided.
    if spans or b.at("float", default: false) { block(width: 100%, breakable: false, whole) } else {
      layout(room => block(width: 100%, breakable: measure(block(width: room.width, whole)).height > room.height / 2, whole))
    }
  }
  let made = figure(tag(b, content), kind: b.kind, supplement: none, numbering: none, outlined: false, ..(if "alt" in b { (alt: b.alt) } else { (:) }))
  if b.at("ownPage", default: false) {
    let height = pt(sheet.page.height - sheet.page.top - sheet.page.bottom) - 2pt
    return place(top, ..(if sheet.at("columns", default: 1) > 1 { (scope: "parent") } else { (:) }), float: true, clearance: 0pt, block(width: 100%, height: height, fill: white, align(center + horizon, made)))
  }
  // The lines between columns stop where something stands across them.
  if spans { place(auto, scope: "parent", float: true, clearance: 14pt, if sheet.at("columnRule", default: false) { block(width: 100%, fill: white, outset: (y: 7pt), made) } else { made }) } else if b.at("float", default: false) { place(auto, float: true, clearance: 12pt, made) } else { block(above: 12pt, below: 12pt, width: 100%, made) }
}

#let equation(b) = {
  let body = math.equation(block: true, formula(b.math), alt: b.alt)
  set text(size: pt(b.size), font: sheet.fonts.body)
  tag(b, block(width: 100%, above: pt(b.gap), below: pt(b.gap), breakable: false,
    if look.equations.align == "center" {
      if b.number == none { align(center, body) } else if look.equations.number == "right" { grid(columns: (1fr, auto, 1fr), align: (left, center, right + horizon), [], body, b.number) } else { grid(columns: (1fr, auto, 1fr), align: (left + horizon, center, right), b.number, body, []) }
    } else {
      let set-left = { show math.equation: set align(left); body }
      if b.number == none { pad(left: 1.5em, set-left) } else if look.equations.number == "right" { grid(columns: (1fr, auto), align: (left, right + horizon), pad(left: 1.5em, set-left), b.number) } else { grid(columns: (3em, 1fr), align: (left + horizon, left), b.number, set-left) }
    }))
}

/// How much of the first two columns the front matter takes when it stands over them.
#let corner-height(draw) = {
  let inner = pt(sheet.page.width - sheet.page.left - sheet.page.right)
  let column = (inner - 2 * pt(sheet.page.gutter)) / 3
  measure(block(width: 2 * column + pt(sheet.page.gutter), { for b in sheet.sections.first().corner { draw(b) } })).height + 14pt
}

#let set-block(b) = {
  let kind = b.kind
  if kind == "text" { tag(b, lines(b)) } else if kind == "heading" {
    [#heading(level: b.level, numbering: none, outlined: true, bookmarked: true, lines(b))#label(b.id)]
  } else if kind == "title" { tag(b, title(lines(b))) } else if kind == "rule" {
    block(width: 100%, inset: (x: pt(b.at("inset", default: 0))), above: pt(b.before), below: pt(b.after), sticky: b.at("keep", default: false), line(length: 100%, stroke: pt(b.thickness) + rgb(b.color)))
  } else if kind == "logo" {
    let drawn = image(b.file, height: pt(b.height), width: pt(b.width), alt: b.alt)
    let side = b.at("align", default: "left")
    tag(b, block(above: 0pt, below: 6pt, ..(if side != "left" { (width: 100%) } else { (:) }), if side == "center" { align(center, drawn) } else if side == "right" { align(right, drawn) } else { drawn }))
  } else if kind == "badge" {
    let words = box(fill: rgb(b.fill), inset: (x: 6pt, y: 3.5pt), text(size: pt(b.size), weight: b.weight, font: sheet.fonts.heading, fill: rgb(b.color), inline(b.runs, b.size)))
    tag(b, block(width: 100%, above: pt(b.before), below: pt(b.after), sticky: true, if b.align == "center" { align(center, words) } else { words }))
  } else if kind == "panel" {
    block(width: 100%, fill: rgb(b.fill), inset: (x: pt(b.insetX), y: pt(b.insetY)), above: pt(b.before), below: pt(b.after), { for inner in b.blocks { set-block(inner) } })
  } else if kind == "row" {
    block(width: 100%, above: pt(b.at("before", default: 0)), below: 0pt, grid(
      // Negative widths are points; positive ones share the rest.
      columns: b.columns.map(c => if c < 0 { pt(-c) } else { c * 1fr }), column-gutter: pt(b.gap), align: if b.valign == "bottom" { bottom } else { top },
      ..b.cells.enumerate().map(((i, blocks)) => grid.cell(..(if "line" in b and i > 0 { (stroke: (left: 0.5pt + rgb(b.line)), inset: (left: pt(b.gap))) } else { (:) }), { for inner in blocks { set-block(inner) } })),
    ))
  } else if kind == "wide" {
    let content = { for inner in b.blocks { set-block(inner) } }
    block(width: 100%, above: 0pt, below: pt(b.after), if b.outer and calc.odd(sheet.page.first) { pad(right: -pt(b.by), content) } else { pad(left: -pt(b.by), content) })
  } else if kind == "pair" {
    // Just high enough for both halves, so they end at about the same height.
    block(width: 100%, above: 8pt, below: 8pt, layout(room => {
      set text(costs: (widow: 0%, orphan: 0%))
      let content = { for inner in b.blocks { set-block(inner) } }
      let whole = measure(block(width: (room.width - pt(b.gap)) / 2, content)).height
      block(width: 100%, height: whole / 2 + pt(1.6 * b.pitch), columns(2, gutter: pt(b.gap), content))
    }))
  } else if kind == "corner" {
    // Keeps the head of the second column free for front matter that reaches over two.
    context place(top, float: true, clearance: 0pt, [#block(width: 100%, height: corner-height(set-block))#label("~corner")])
  } else if kind == "rail" {
    // Takes no room in the text, so nothing in it can move a line there.
    let content = block(width: pt(b.width), { set text(hyphenate: false); for inner in b.blocks { set-block(inner) } })
    if b.outer and calc.odd(sheet.page.first) { place(left, dx: 100% + pt(b.reach - b.width), dy: pt(b.before), content) } else { place(left, dx: -pt(b.reach), dy: pt(b.before), content) }
  } else if kind == "contents" {
    set text(size: pt(b.size), font: sheet.fonts.heading, fill: rgb(b.color), hyphenate: false)
    set par(leading: 0.35em, justify: false, first-line-indent: 0pt)
    [#block(width: 100%, above: 2pt, below: 6pt, stack(..b.entries.map(e => block(width: 100%, inset: (y: 2.5pt), stroke: (top: 0.4pt + rgb(b.line)), link(label(e.to), grid(columns: (1fr, auto), column-gutter: 6pt, inline(e.runs, b.size), context str(counter(page).at(label(e.to)).first())))))))#label("~contents")]
  } else if kind == "equation" { equation(b) } else if kind == "break" {
    if b.to == "page" { pagebreak(weak: true) } else { colbreak(weak: true) }
  } else { object(b) }
}

// ---------------------------------------------------------------- pages

/// The printed page number. PDF readers show the same one, because it is the engine's own.
#let number() = counter(page).get().first()
#let style = sheet.running
#let printed-number() = {
  let n = str(number())
  if style.pages == "dashes" { "\u{2013} " + n + " \u{2013}" } else if style.pages == "total" { n + " / " + str(counter(page).final().first()) } else { n }
}
#let running(f) = if f == none { none } else if f.at("page", default: false) { printed-number() } else { f.text }
/// With a column in the left margin, heads and feet reach over it.
#let furniture(name, content) = {
  let whole = [#block(width: 100%, content)#label(name)]
  if style.reach == 0 { whole } else if sheet.page.facing and calc.odd(number()) { pad(right: -pt(style.reach), whole) } else { pad(left: -pt(style.reach), whole) }
}
#let small(b) = text(size: pt(style.size), font: sheet.fonts.detail, fill: rgb(style.color), b)
#let hairline = line(length: 100%, stroke: 0.4pt + rgb(style.color))

/// As much of a text as fits, ending at a word and with an ellipsis. Heads and feet are one line high.
#let shortened(f, room) = {
  let whole = running(f)
  if f == none or type(whole) != str or measure(small(whole)).width <= room { return whole }
  let all = whole.clusters()
  let keep = calc.max(1, calc.min(all.len(), calc.floor(all.len() * (room / measure(small(whole)).width)) + 4))
  while keep > 1 and measure(small(all.slice(0, keep).join() + "\u{2026}")).width > room { keep -= 1 }
  let words = all.slice(0, keep).join().split(" ")
  // Chinese has no spaces to end at.
  if words.len() > 1 and all.at(keep, default: " ") != " " and words.last().clusters().len() < 16 { words = words.slice(0, -1) }
  words.join(" ").trim(regex("[\\s,;:\u{2013}\u{2014}-]+"), at: end) + "\u{2026}"
}
#let share(l, c, r) = {
  let whole = pt(sheet.page.width - sheet.page.left - sheet.page.right + style.reach)
  let wide(f) = if f == none { 0pt } else { measure(small(running(f))).width }
  if c == none {
    let half = whole / 2 - 9pt
    (shortened(l, calc.max(half, whole - wide(r) - 18pt)), none, shortened(r, calc.max(half, whole - wide(l) - 18pt)))
  } else {
    let middle = calc.min(wide(c), calc.max(whole / 2, whole - 2 * calc.max(wide(l), wide(r)) - 24pt))
    let side = (whole - middle) / 2 - 12pt
    (shortened(l, side), shortened(c, middle), shortened(r, side))
  }
}

/// The line that belongs on this page, and whether its sides change places.
#let band-here(first, usual, even) = {
  if here().page() == 1 { (first, first != none and not first.own) } else if style.even != none and calc.even(number()) { (even, false) } else { (usual, true) }
}
#let sides(band, follows) = if follows and sheet.page.facing and calc.even(number()) { (band.right, band.left) } else { (band.left, band.right) }

#let head = context {
  let (h, follows) = band-here(style.firstHeader, style.header, if style.even != none { style.even.header })
  if h != none {
    let (l, r) = sides(h, follows)
    if l != none or r != none or h.center != none {
      furniture("~header", small({
        let (left-side, middle, right-side) = share(l, h.center, r)
        if h.center == none { grid(columns: (1fr, auto), column-gutter: 18pt, block(height: 1em, clip: true, left-side), right-side) } else { grid(columns: (1fr, auto, 1fr), align: (left, center, right), column-gutter: 12pt, left-side, middle, right-side) }
        if h.rule { v(-4pt); hairline }
      }))
    }
  }
}
#let foot = context {
  let (f, follows) = band-here(style.firstFooter, style.footer, if style.even != none { style.even.footer })
  if f != none {
    let (l, r) = sides(f, follows)
    furniture("~footer", small({
      if f.rule { hairline; v(-4pt) }
      // A line with a long text on one side gives it the room the others do not need.
      if f.center == none and f.at("own", default: false) { grid(columns: (1fr, auto), column-gutter: 18pt, align: (left, right), running(l), running(r)) } else {
        let (left-side, middle, right-side) = share(l, f.center, r)
        if f.center == none { grid(columns: (1fr, auto), align: (left, right), left-side, right-side) } else { grid(columns: (1fr, auto, 1fr), align: (left, center, right), left-side, middle, right-side) }
      }
    }))
  }
}

/// Elements at fixed places lie under the text and take no room.
#let fixed = context for e in sheet.fixed {
  let (page, odd) = (here().page(), calc.odd(number()))
  if e.pages == "all" or (e.pages == "first" and page == 1) or (e.pages == "later" and page > 1) or (e.pages == "odd" and odd) or (e.pages == "even" and not odd) {
    let (w, h) = (pt(e.width), pt(e.height))
    let content = if e.kind == "rule" or e.kind == "box" { rect(width: w, height: h, fill: rgb(e.color), stroke: none) } else if "file" in e { image(e.file, width: w, height: h, fit: "contain", alt: e.alt) } else {
      let words = text(size: pt(e.size), font: sheet.fonts.detail, fill: rgb(e.color), running(e.content))
      let side = (left: left, center: center, right: right).at(e.align)
      if e.turned { rotate(-90deg, reflow: true, block(width: h, height: w, clip: true, align(side, words))) } else { block(width: w, height: h, clip: true, align(side, words)) }
    }
    place(top + left, dx: pt(e.x), dy: pt(e.y), [#block(width: w, height: h, content)#label("~fixed-" + e.id)])
  }
}

/// Fine lines between the columns, from below the front matter to the foot of the page.
#let column-lines = context {
  let inner = pt(sheet.page.width - sheet.page.left - sheet.page.right)
  let gutter = pt(sheet.page.gutter)
  let column = (inner - gutter * (sheet.columns - 1)) / sheet.columns
  let side = if sheet.page.facing and calc.even(number()) { pt(sheet.page.right) } else { pt(sheet.page.left) }
  let first = here().page() == 1
  let end = pt(sheet.page.height - sheet.page.bottom)
  for i in range(1, sheet.columns) {
    let start = if first and query(label("~front-end")).any(m => m.value >= i) { locate(label("~front-end")).position().y + 6pt } else { pt(sheet.page.top + if first { sheet.page.firstShift } else { 0 }) }
    place(top + left, dx: side + i * column + (i - 0.5) * gutter, dy: start, line(angle: 90deg, length: end - start, stroke: 0.4pt + rgb(look.muted)))
  }
}

#set document(title: sheet.info.title, author: sheet.info.authors, keywords: sheet.info.keywords, description: sheet.info.description, date: auto)
#set page(
  width: pt(sheet.page.width), height: pt(sheet.page.height),
  margin: if sheet.page.facing { (top: pt(sheet.page.top), bottom: pt(sheet.page.bottom), inside: pt(sheet.page.left), outside: pt(sheet.page.right)) } else { (top: pt(sheet.page.top), bottom: pt(sheet.page.bottom), left: pt(sheet.page.left), right: pt(sheet.page.right)) },
  binding: if sheet.page.facing and calc.even(sheet.page.first) { right } else { auto },
  numbering: "1", header: head, footer: foot, header-ascent: pt(style.headerGap), footer-descent: pt(style.footerGap),
  ..(if sheet.fixed.len() > 0 or sheet.columnRule { (background: { fixed; if sheet.columnRule { column-lines } }) } else { (:) }),
  foreground: if sheet.watermark != none [#block(rotate(-52deg, text(size: pt(sheet.page.width / 6), weight: 700, font: sheet.fonts.heading, fill: luma(60%, 26%), sheet.watermark)))#label("~watermark")],
)
#set columns(gutter: pt(sheet.page.gutter))
#set text(font: sheet.fonts.body, lang: sheet.info.language, region: sheet.info.region, top-edge: 0.76em, bottom-edge: -0.24em, hyphenate: look.hyphenate, kerning: look.kerning, tracking: look.tracking * 1em, spacing: 100% + look.wordSpacing * 1em, costs: (hyphenation: 100%, runt: 100%, widow: look.keepLines * 100%, orphan: look.keepLines * 100%), overhang: look.overhang)
#set super(size: 0.66em, baseline: -0.36em)
#set sub(size: 0.66em, baseline: 0.16em)
#set footnote.entry(separator: if look.noteRule == "none" { none } else { line(length: if look.noteRule == "full" { 100% } else { 30% }, stroke: 0.4pt + rgb(look.muted)) }, gap: 3pt, clearance: 8pt)
#show footnote.entry: it => {
  set text(size: pt(look.noteSize))
  // Labelled, or the mark would count as part of a paragraph that goes on overleaf.
  grid(columns: (1.3em, 1fr), [#super((it.note.numbering)(1))#label("~mark")], it.note.body)
}
#show footnote.entry: set par(leading: 0.3em, first-line-indent: 0pt, justify: look.justify)
#show heading: it => { set text(hyphenate: false); it.body }
#show title: it => { set text(hyphenate: false); it.body }
#show math.equation: set text(font: sheet.fonts.math)
#show figure: set block(breakable: true)

#for (i, section) in sheet.sections.enumerate() {
  set page(columns: section.columns)
  if i == 0 { counter(page).update(sheet.page.first) }
  let shift = if i == 0 and sheet.page.firstShift != 0 { v(pt(sheet.page.firstShift), weak: false) }
  let corner = section.at("corner", default: none)
  // Where the lines between columns begin on the first page, and how many of them wait for that.
  let front-end(lines) = if i == 0 and sheet.columnRule [#metadata(lines)#label("~front-end")]
  if i == 0 and sheet.firstFoot.len() > 0 { place(bottom, scope: sheet.footIn, float: true, clearance: 12pt, block(width: 100%, { for b in sheet.firstFoot { set-block(b) } })) }
  if section.top.len() > 0 { place(top, scope: "parent", float: true, clearance: pt(section.clearance), block(width: 100%, { shift; for b in section.top { set-block(b) }; front-end(section.columns - 1) })) }
  if corner != none {
    shift
    layout(room => block(width: 100%, height: corner-height(set-block), below: 0pt, place(top + left, block(width: 2 * room.width + pt(sheet.page.gutter), { for b in corner { set-block(b) } }))))
    front-end(1)
  }
  if section.top.len() == 0 and corner == none { shift }
  for b in section.blocks { set-block(b) }
  if section.at("balance", default: 0) > 0 { place(bottom, scope: "parent", float: true, clearance: 0pt, block(height: pt(section.balance))) }
}
