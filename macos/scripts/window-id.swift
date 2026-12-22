import CoreGraphics
let pid = Int(CommandLine.arguments[1])!
let l = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
for w in l where (w["kCGWindowOwnerPID"] as? Int) == pid && (w["kCGWindowLayer"] as? Int) == 0 {
    // the real window, not the small helper windows AppKit keeps
    guard let b = w["kCGWindowBounds"] as? [String: Double], b["Width", default: 0] > 200, b["Height", default: 0] > 200 else { continue }
    print(w["kCGWindowNumber"]!)
}
