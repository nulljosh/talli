// The trailer's words as SF Pro outlines, because the Linux machine that renders it has no SF Pro.
// swift launch/film/type.swift > launch/film/type.json   (words are listed in trailer.mjs as WORDS)
import AppKit
let words: [(String, CGFloat, NSFont.Weight)] = try JSONDecoder().decode([[String]].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
  .map { ($0[0], CGFloat(Double($0[1])!), $0[2] == "bold" ? .bold : $0[2] == "medium" ? .medium : .semibold) }
var out: [String: [String: Any]] = [:]
let f = { (v: CGFloat) in String(format: "%.2f", v) }
for (text, size, weight) in words {
  let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: size, weight: weight)]))
  var d = ""
  for run in CTLineGetGlyphRuns(line) as! [CTRun] {
    let font = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName as String] as! CTFont, n = CTRunGetGlyphCount(run)
    var g = [CGGlyph](repeating: 0, count: n), at = [CGPoint](repeating: .zero, count: n)
    CTRunGetGlyphs(run, CFRange(), &g); CTRunGetPositions(run, CFRange(), &at)
    for i in 0..<n { CTFontCreatePathForGlyph(font, g[i], nil)?.applyWithBlock { e in
      let p = e.pointee.points, k = at[i], xy = { (j: Int) in f(p[j].x + k.x) + " " + f(-(p[j].y + k.y)) }
      switch e.pointee.type {
      case .moveToPoint: d += "M" + xy(0)
      case .addLineToPoint: d += "L" + xy(0)
      case .addQuadCurveToPoint: d += "Q" + xy(0) + " " + xy(1)
      case .addCurveToPoint: d += "C" + xy(0) + " " + xy(1) + " " + xy(2)
      default: d += "Z" } } }
  }
  out[text] = ["d": d, "w": Double(f(CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))))!, "size": Double(size)]
}
print(String(data: try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
