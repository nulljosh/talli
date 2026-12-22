// Puts the runner's screen in a sharp (2x) mode if it has one, so the pictures are readable. Prints what it did.
import CoreGraphics
import Foundation
let d = CGMainDisplayID()
let all = CGDisplayCopyAllDisplayModes(d, [kCGDisplayShowDuplicateLowResolutionModes as String: true] as NSDictionary) as? [CGDisplayMode] ?? []
for m in all { print("mode \(m.width)x\(m.height) pixels \(m.pixelWidth)x\(m.pixelHeight)") }
let sharp = all.filter { $0.pixelWidth == 2 * $0.width && $0.width >= 1100 && $0.height >= 700 }.min { $0.width < $1.width }
if let sharp {
    print("using \(sharp.width)x\(sharp.height) at 2x:", CGDisplaySetDisplayMode(d, sharp, nil) == .success ? "ok" : "refused")
} else { print("no 2x mode") }
